# Scales Blender MCP — Blender add-on
# Lets Claude (through the scales-blender-mcp server) build, check and render
# shots inside this Blender. Listens on 127.0.0.1 only.
#
# Install: Edit > Preferences > Add-ons > (v) menu > Install from Disk > this file.
# Use:     3D View > press N > "Scales MCP" tab > Start.

bl_info = {
    "name": "Scales Blender MCP",
    "author": "fuckscales",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "3D View > Sidebar (N) > Scales MCP",
    "description": "Lets Claude build, check and render shots in this Blender via the Scales Blender MCP server",
    "category": "Interface",
}

import ast
import contextlib
import glob
import io
import json
import math
import os
import queue
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import warnings

import bpy
import mathutils

ADDON_VERSION = "1.0.0"
DEFAULT_PORT = 9888
RENDER_BUDGET_HOURS = 3.0

_server = None        # running ServerThread
_requests = queue.Queue()
_jobs = {}            # job id -> dict
_ns = {}              # persistent namespace for run_python
_status = {"text": "Stopped", "calls": 0, "last": ""}


# ─────────────────────────────────────────────────────────────
#  Socket server (background thread) → main-thread queue
# ─────────────────────────────────────────────────────────────

class _Request:
    def __init__(self, cmd, params):
        self.cmd = cmd
        self.params = params
        self.event = threading.Event()
        self.result = None


class ServerThread(threading.Thread):
    def __init__(self, host="127.0.0.1", port=DEFAULT_PORT):
        super().__init__(daemon=True)
        self.host, self.port = host, port
        self.running = False
        self.sock = None
        self.error = None

    def run(self):
        try:
            self.sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            self.sock.bind((self.host, self.port))
            self.sock.listen(8)
            self.sock.settimeout(0.5)
        except OSError as e:
            self.error = str(e)
            return
        self.running = True
        while self.running:
            try:
                conn, _ = self.sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            threading.Thread(target=self._client, args=(conn,), daemon=True).start()
        try:
            self.sock.close()
        except OSError:
            pass

    def _client(self, conn):
        buf = b""
        try:
            while self.running:
                data = conn.recv(1 << 16)
                if not data:
                    break
                buf += data
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    if not line.strip():
                        continue
                    try:
                        msg = json.loads(line)
                    except ValueError:
                        conn.sendall(b'{"ok": false, "error": "bad json"}\n')
                        continue
                    req = _Request(msg.get("cmd"), msg.get("params") or {})
                    _requests.put(req)
                    while not req.event.wait(0.5):
                        if not self.running:
                            req.result = {"ok": False, "error": "Blender MCP server stopped"}
                            break
                    out = dict(req.result or {"ok": False, "error": "no result"})
                    out["id"] = msg.get("id")
                    conn.sendall((json.dumps(out, default=_json_default) + "\n").encode())
        except OSError:
            pass
        finally:
            try:
                conn.close()
            except OSError:
                pass

    def stop(self):
        self.running = False


def _json_default(o):
    if isinstance(o, (mathutils.Vector, mathutils.Euler, mathutils.Color, mathutils.Quaternion)):
        return [round(v, 4) for v in o]
    if isinstance(o, mathutils.Matrix):
        return [[round(v, 4) for v in row] for row in o]
    return str(o)


def process_queue(max_items=4):
    """Run queued commands on Blender's main thread. Called by a timer."""
    for _ in range(max_items):
        try:
            req = _requests.get_nowait()
        except queue.Empty:
            return
        fn = COMMANDS.get(req.cmd)
        t0 = time.time()
        try:
            if fn is None:
                raise ValueError("unknown command %r. Known: %s" % (req.cmd, ", ".join(sorted(COMMANDS))))
            req.result = {"ok": True, "result": fn(**req.params)}
        except Exception as e:  # noqa: BLE001 — report everything back to Claude
            req.result = {"ok": False, "error": "%s: %s" % (type(e).__name__, e)}
            if not isinstance(e, (KeyError, FileNotFoundError, ValueError, RuntimeError)):
                req.result["trace"] = traceback.format_exc()[-4000:]
        _status["calls"] += 1
        _status["last"] = "%s (%.1fs)" % (req.cmd, time.time() - t0)
        req.event.set()
        _redraw()


def _timer():
    if _server is None or not _server.running:
        return None
    process_queue()
    return 0.05


def _redraw():
    try:
        for w in bpy.context.window_manager.windows:
            for a in w.screen.areas:
                if a.type == "VIEW_3D":
                    a.tag_redraw()
    except Exception:
        pass


def start_server(port=None):
    global _server
    if _server is not None and _server.running:
        return True, "Already running on port %d" % _server.port
    port = int(port or _prefs_port())
    _server = ServerThread(port=port)
    _server.start()
    for _ in range(40):
        if _server.running or _server.error:
            break
        time.sleep(0.05)
    if _server.error:
        msg = "Could not start on port %d: %s" % (port, _server.error)
        _server = None
        _status["text"] = msg
        return False, msg
    if not bpy.app.timers.is_registered(_timer):
        bpy.app.timers.register(_timer, first_interval=0.05, persistent=True)
    _status["text"] = "Listening on 127.0.0.1:%d" % port
    return True, _status["text"]


def stop_server():
    global _server
    if _server is not None:
        _server.stop()
        _server = None
    if bpy.app.timers.is_registered(_timer):
        bpy.app.timers.unregister(_timer)
    _status["text"] = "Stopped"


# ─────────────────────────────────────────────────────────────
#  Helpers
# ─────────────────────────────────────────────────────────────

def _scene():
    return bpy.context.scene


def _r(v, n=3):
    return [round(x, n) for x in v]


def _project_dir():
    if bpy.data.filepath:
        return os.path.dirname(bpy.data.filepath)
    return None


def _downloads():
    home = os.path.expanduser("~")
    d = os.path.join(home, "Downloads")
    return d if os.path.isdir(d) else home


def _safe_name(s):
    s = re.sub(r"[^A-Za-z0-9 _.-]+", "", str(s)).strip().replace(" ", "-")
    return s or "shot"


def _engine_id(name):
    items = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    name = (name or "CYCLES").upper()
    if name in ("EEVEE", "BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        for cand in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
            if cand in items:
                return cand
    if name in ("WORKBENCH", "BLENDER_WORKBENCH"):
        return "BLENDER_WORKBENCH"
    if name in items:
        return name
    return "CYCLES"


def _fcurves(action):
    """F-curves of an action, for both the legacy and the layered (4.4+/5.x) action API."""
    if action is None:
        return []
    try:
        fc = list(action.fcurves)
        if fc:
            return fc
    except Exception:
        pass
    out = []
    for layer in getattr(action, "layers", []):
        for strip in getattr(layer, "strips", []):
            for bag in getattr(strip, "channelbags", []):
                out.extend(bag.fcurves)
    return out


def _key_range(ob):
    ad = getattr(ob, "animation_data", None)
    if not ad or not ad.action:
        return None
    frames = [k.co[0] for fc in _fcurves(ad.action) for k in fc.keyframe_points]
    if not frames:
        return None
    return [int(min(frames)), int(max(frames)), len(frames)]


def _world_bbox(ob):
    pts = [ob.matrix_world @ mathutils.Vector(c) for c in ob.bound_box]
    mn = [min(p[i] for p in pts) for i in range(3)]
    mx = [max(p[i] for p in pts) for i in range(3)]
    return _r(mn), _r(mx)


def _make_preview(path, max_px=1280):
    """Downscaled JPEG next to a render so it can be shown in chat."""
    try:
        img = bpy.data.images.load(path, check_existing=False)
        w, h = img.size
        f = float(max_px) / max(w, h) if max(w, h) else 1.0
        if f < 1.0:
            img.scale(max(1, int(w * f)), max(1, int(h * f)))
        prev = os.path.splitext(path)[0] + "_preview.jpg"
        img.filepath_raw = prev
        img.file_format = "JPEG"
        img.save()
        bpy.data.images.remove(img)
        return prev if os.path.exists(prev) else None
    except Exception:
        return None


def _use_gpu():
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
    except Exception:
        return "CPU"
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except Exception:
            continue
        try:
            prefs.get_devices()
        except Exception:
            pass
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            _scene().cycles.device = "GPU"
            return "%s (%s)" % (kind, ", ".join(d.name for d in gpus))
    try:
        prefs.compute_device_type = "NONE"
    except Exception:
        pass
    _scene().cycles.device = "CPU"
    return "CPU"


# ─────────────────────────────────────────────────────────────
#  Commands
# ─────────────────────────────────────────────────────────────

def cmd_ping():
    s = _scene()
    return {
        "addon": ADDON_VERSION,
        "blender": bpy.app.version_string,
        "file": bpy.data.filepath or None,
        "scene": s.name,
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "platform": sys.platform,
    }


def cmd_scene_info(limit=150):
    s = _scene()
    objs = []
    for ob in list(s.objects)[: int(limit)]:
        objs.append({
            "name": ob.name,
            "type": ob.type,
            "loc": _r(ob.matrix_world.translation),
            "dims": _r(ob.dimensions),
            "hidden_render": ob.hide_render,
            "parent": ob.parent.name if ob.parent else None,
            "keys": _key_range(ob),
        })
    return {
        "file": bpy.data.filepath or None,
        "blender": bpy.app.version_string,
        "engine": s.render.engine,
        "resolution": [s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage],
        "fps": s.render.fps,
        "frames": [s.frame_start, s.frame_end],
        "seconds": round((s.frame_end - s.frame_start + 1) / float(s.render.fps), 2),
        "current_frame": s.frame_current,
        "camera": s.camera.name if s.camera else None,
        "view_transform": s.view_settings.view_transform,
        "film_transparent": s.render.film_transparent,
        "samples": getattr(s.cycles, "samples", None) if s.render.engine == "CYCLES" else None,
        "output": s.render.filepath,
        "object_count": len(s.objects),
        "objects": objs,
        "collections": [c.name for c in bpy.data.collections],
        "world": s.world.name if s.world else None,
    }


def cmd_object_info(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        close = [o.name for o in bpy.data.objects if name.lower() in o.name.lower()][:10]
        raise KeyError("no object %r. Similar: %s" % (name, close))
    mn, mx = _world_bbox(ob)
    info = {
        "name": ob.name, "type": ob.type,
        "location": _r(ob.location), "rotation_deg": [round(math.degrees(a), 2) for a in ob.rotation_euler],
        "scale": _r(ob.scale), "dimensions": _r(ob.dimensions),
        "world_bbox_min": mn, "world_bbox_max": mx,
        "parent": ob.parent.name if ob.parent else None,
        "children": [c.name for c in ob.children],
        "materials": [sl.material.name if sl.material else None for sl in ob.material_slots],
        "modifiers": [[m.name, m.type] for m in ob.modifiers],
        "constraints": [[c.name, c.type] for c in ob.constraints],
        "keys": _key_range(ob),
        "hide_render": ob.hide_render,
    }
    d = ob.data
    if ob.type == "FONT":
        info["text"] = d.body
        info["font"] = d.font.filepath if d.font else None
        info["size"] = d.size
    elif ob.type == "LIGHT":
        info["light"] = {"type": d.type, "energy": d.energy, "color": _r(d.color)}
    elif ob.type == "CAMERA":
        info["camera"] = {"lens": d.lens, "dof": d.dof.use_dof,
                          "focus_object": d.dof.focus_object.name if d.dof.focus_object else None,
                          "fstop": d.dof.aperture_fstop}
    elif ob.type == "ARMATURE":
        info["bones"] = len(d.bones)
    elif ob.type == "MESH":
        info["mesh"] = {"verts": len(d.vertices), "faces": len(d.polygons)}
    return info


def _last_expr_split(code):
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return code, None
    if tree.body and isinstance(tree.body[-1], ast.Expr):
        last = tree.body.pop()
        return ast.Module(body=tree.body, type_ignores=[]), ast.Expression(body=last.value)
    return tree, None


def cmd_run_python(code, reset=False):
    if reset:
        _ns.clear()
    if not _ns:
        _ns.update({"bpy": bpy, "mathutils": mathutils, "math": math, "os": os,
                    "Vector": mathutils.Vector, "Euler": mathutils.Euler, "Color": mathutils.Color,
                    "Matrix": mathutils.Matrix, "C": bpy.context, "D": bpy.data,
                    "__name__": "__scales__"})
    _ns["C"] = bpy.context
    buf = io.StringIO()
    err = None
    value = None
    body, last = _last_expr_split(code)
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
        try:
            if isinstance(body, str):
                exec(compile(body, "<claude>", "exec"), _ns)
            else:
                exec(compile(body, "<claude>", "exec"), _ns)
                if last is not None:
                    v = eval(compile(last, "<claude>", "eval"), _ns)
                    if v is not None:
                        value = repr(v)[:4000]
        except Exception:
            err = traceback.format_exc()[-4000:]
    out = buf.getvalue()
    if len(out) > 20000:
        out = "…(cut)…\n" + out[-20000:]
    return {"output": out, "value": value, "error": err}


def cmd_setup_shot(width=3840, height=2160, fps=30, seconds=None, frame_start=1, frame_end=None,
                   engine="CYCLES", samples=128, vertical=False, gpu=True, view_transform=None,
                   transparent=False, motion_blur=False):
    s = _scene()
    if vertical and width > height:
        width, height = height, width
    s.render.resolution_x, s.render.resolution_y = int(width), int(height)
    s.render.resolution_percentage = 100
    s.render.fps = int(fps)
    s.render.fps_base = 1.0
    s.frame_start = int(frame_start)
    if seconds:
        s.frame_end = int(frame_start) + int(round(float(seconds) * int(fps))) - 1
    elif frame_end:
        s.frame_end = int(frame_end)
    s.render.engine = _engine_id(engine)
    device = None
    if s.render.engine == "CYCLES":
        s.cycles.samples = int(samples)
        s.cycles.use_adaptive_sampling = True
        s.cycles.use_denoising = True
        device = _use_gpu() if gpu else "CPU"
    if view_transform:
        s.view_settings.view_transform = view_transform
    s.render.film_transparent = bool(transparent)
    s.render.use_motion_blur = bool(motion_blur)
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    if not s.render.filepath or s.render.filepath.startswith("/tmp"):
        s.render.filepath = "//frames/frame_####"
    return {"resolution": [s.render.resolution_x, s.render.resolution_y], "fps": s.render.fps,
            "frames": [s.frame_start, s.frame_end],
            "seconds": round((s.frame_end - s.frame_start + 1) / float(s.render.fps), 2),
            "engine": s.render.engine, "device": device, "view_transform": s.view_settings.view_transform,
            "transparent": s.render.film_transparent, "output": s.render.filepath}


def cmd_create_project(name, folder=None):
    root = os.path.expanduser(folder) if folder else _downloads()
    name = _safe_name(name)
    d = os.path.join(root, name)
    for sub in ("", "stills", "frames"):
        os.makedirs(os.path.join(d, sub), exist_ok=True)
    blend = os.path.join(d, name + ".blend")
    _scene().render.filepath = "//frames/frame_####"
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    return {"folder": d, "blend": blend, "stills": os.path.join(d, "stills"),
            "frames": os.path.join(d, "frames"), "video": os.path.join(d, name + "_4K.mp4")}


def cmd_save(path=None):
    if path:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.expanduser(path))
    elif bpy.data.filepath:
        bpy.ops.wm.save_mainfile()
    else:
        raise RuntimeError("This scene was never saved. Call create_project first.")
    return {"blend": bpy.data.filepath}


def cmd_import_model(path):
    path = os.path.expanduser(path)
    if not os.path.exists(path):
        raise FileNotFoundError(path)
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    s = _scene()
    if ext == ".blend":
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            dst.objects = list(src.objects)
        coll = bpy.data.collections.new(os.path.splitext(os.path.basename(path))[0])
        s.collection.children.link(coll)
        for ob in dst.objects:
            if ob is not None and not ob.users_collection:
                coll.objects.link(ob)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext in (".usd", ".usda", ".usdc", ".usdz"):
        bpy.ops.wm.usd_import(filepath=path)
    elif ext == ".stl":
        bpy.ops.wm.stl_import(filepath=path)
    elif ext == ".ply":
        bpy.ops.wm.ply_import(filepath=path)
    else:
        raise ValueError("unsupported file type %s" % ext)
    new = [o for o in bpy.data.objects if o not in before]
    missing = []
    for img in bpy.data.images:
        if img.source == "FILE" and img.filepath and not img.packed_file:
            p = bpy.path.abspath(img.filepath)
            if not os.path.exists(p):
                missing.append(img.name)
    return {
        "imported": [[o.name, o.type] for o in new][:200],
        "count": len(new),
        "armatures": [o.name for o in new if o.type == "ARMATURE"],
        "missing_textures": missing[:50],
        "note": "No armature: the model moves as one piece (tilt, rotate, drift)." if not any(o.type == "ARMATURE" for o in new) else "Rigged: pose it out of the default pose first.",
    }


def cmd_render_still(frame=None, quality="final", samples=None, scale=None, path=None, preview_px=1280):
    s = _scene()
    frame = int(frame) if frame is not None else s.frame_current
    draft = str(quality).lower() == "draft"
    old = {"frame": s.frame_current, "path": s.render.filepath, "pct": s.render.resolution_percentage,
           "fmt": s.render.image_settings.file_format}
    old_samples = s.cycles.samples if s.render.engine == "CYCLES" else None
    pct = int(scale) if scale else (50 if draft else 100)
    if path:
        out = os.path.expanduser(path)
    else:
        base = os.path.join(_project_dir(), "stills") if _project_dir() else tempfile.gettempdir()
        os.makedirs(base, exist_ok=True)
        out = os.path.join(base, "%s_f%04d_%s.png" % ("draft" if draft else "still", frame, time.strftime("%H%M%S")))
    try:
        s.frame_set(frame)
        s.render.filepath = out
        s.render.resolution_percentage = pct
        s.render.image_settings.file_format = "PNG"
        if s.render.engine == "CYCLES":
            if samples:
                s.cycles.samples = int(samples)
            elif draft:
                s.cycles.samples = min(old_samples or 32, 32)
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        dt = time.time() - t0
    finally:
        s.render.filepath = old["path"]
        s.render.resolution_percentage = old["pct"]
        s.render.image_settings.file_format = old["fmt"]
        if old_samples is not None:
            s.cycles.samples = old_samples
        s.frame_set(old["frame"])
    n = s.frame_end - s.frame_start + 1
    res = {"path": out, "preview": _make_preview(out, preview_px), "frame": frame,
           "seconds": round(dt, 1), "quality": "draft" if draft else "final",
           "size": [int(s.render.resolution_x * pct / 100), int(s.render.resolution_y * pct / 100)]}
    if not draft and pct == 100 and not samples:
        total_h = dt * n / 3600.0
        res["estimate_full_render"] = {"frames": n, "hours": round(total_h, 2),
                                       "per_frame_budget_s": round(RENDER_BUDGET_HOURS * 3600 / n, 1),
                                       "within_budget": total_h <= RENDER_BUDGET_HOURS}
    return res


def cmd_check_in_frame(objects=None, frames=None, margin=0.03):
    s = _scene()
    cam = s.camera
    if cam is None:
        raise RuntimeError("scene has no camera")
    from bpy_extras.object_utils import world_to_camera_view
    if objects:
        obs = [bpy.data.objects[n] for n in objects if n in bpy.data.objects]
    else:
        obs = [o for o in s.objects if o.type == "FONT" or "label" in o.name.lower()
               or "card" in o.name.lower() or o.get("in_frame")]
    obs = [o for o in obs if not o.hide_render]
    if frames is None:
        frames = [s.frame_start, (s.frame_start + s.frame_end) // 2, s.frame_end]
    keep = s.frame_current
    problems = []
    try:
        for f in frames:
            s.frame_set(int(f))
            for ob in obs:
                for c in ob.bound_box:
                    x, y, z = world_to_camera_view(s, cam, ob.matrix_world @ mathutils.Vector(c))
                    if not (margin < x < 1 - margin and margin < y < 1 - margin and z > 0):
                        problems.append({"object": ob.name, "frame": int(f), "x": round(x, 3), "y": round(y, 3),
                                         "behind_camera": z <= 0})
                        break
    finally:
        s.frame_set(keep)
    return {"checked": [o.name for o in obs], "frames": [int(f) for f in frames],
            "problems": problems, "ok": not problems}


def cmd_add_haze(density=0.015, size=None, color=(1, 1, 1), anisotropy=0.3, name="Haze"):
    s = _scene()
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    if size is None:
        mx = 10.0
        for o in s.objects:
            if o.type in ("MESH", "CAMERA", "LIGHT"):
                mx = max(mx, *[abs(v) for v in o.matrix_world.translation])
        size = mx * 2.5
    mesh = bpy.data.meshes.new(name)
    import bmesh
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=float(size))
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    s.collection.objects.link(ob)
    mat = bpy.data.materials.new(name + "_Volume")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    outn = nt.nodes.new("ShaderNodeOutputMaterial")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = float(density)
    vol.inputs["Anisotropy"].default_value = float(anisotropy)
    vol.inputs["Color"].default_value = (*color, 1.0)
    nt.links.new(vol.outputs[0], outn.inputs["Volume"])
    ob.data.materials.append(mat)
    ob.display_type = "WIRE"
    return {"object": ob.name, "size": round(size, 2), "density": density,
            "tip": "Raise density until spot-light cones just read; too much greys the frame and slows renders."}


def cmd_finish_look(bloom=0.3, vignette=0.25, threshold=0.9):
    s = bpy.context.scene
    v5 = hasattr(s, "compositing_node_group")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", DeprecationWarning)
        if v5:
            ng = s.compositing_node_group
            if ng is None:
                ng = bpy.data.node_groups.new("Scales Finish", "CompositorNodeTree")
                s.compositing_node_group = ng
            if not [i for i in ng.interface.items_tree if getattr(i, "in_out", "") == "OUTPUT"]:
                ng.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        else:
            s.use_nodes = True
            ng = s.node_tree
    nodes, links = ng.nodes, ng.links
    nodes.clear()
    rl = nodes.new("CompositorNodeRLayers"); rl.location = (-600, 0)
    out = nodes.new("NodeGroupOutput" if v5 else "CompositorNodeComposite"); out.location = (600, 0)
    cur = rl.outputs["Image"]
    if bloom and bloom > 0:
        g = nodes.new("CompositorNodeGlare"); g.location = (-300, 0)
        if "Type" in g.inputs:            # 5.x: settings are sockets
            g.inputs["Type"].default_value = "Bloom"
            g.inputs["Quality"].default_value = "High"
            g.inputs["Threshold"].default_value = threshold
            g.inputs["Strength"].default_value = bloom
            if "Size" in g.inputs:
                try: g.inputs["Size"].default_value = 0.6
                except Exception: pass
        else:                              # 4.x: settings are properties
            try: g.glare_type = "BLOOM"
            except Exception: g.glare_type = "FOG_GLOW"
            g.quality = "HIGH"; g.threshold = threshold
            g.mix = -1 + min(1.0, bloom)    # -1 = image only, 0 = even mix
            g.size = 8
        links.new(cur, g.inputs["Image"]); cur = g.outputs["Image"]
    if vignette and vignette > 0:
        em = nodes.new("CompositorNodeEllipseMask"); em.location = (-300, -300)
        bl = nodes.new("CompositorNodeBlur"); bl.location = (-100, -300)
        if "Size" in em.inputs and hasattr(em.inputs["Size"], "default_value"):
            em.inputs["Size"].default_value = (0.92, 0.88)
            bl.inputs["Size"].default_value = (300, 300)
            try: bl.inputs["Type"].default_value = "Gaussian"
            except Exception: pass
        else:
            em.width, em.height = 0.92, 0.88
            bl.filter_type = "GAUSS"; bl.use_relative = True; bl.factor_x = bl.factor_y = 18
        links.new(em.outputs[0], bl.inputs["Image"])
        if v5:
            mx = nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; mx.blend_type = "MULTIPLY"
            mx.inputs["Factor"].default_value = vignette
            a = [i for i in mx.inputs if i.name == "A" and i.type == "RGBA"][0]
            b = [i for i in mx.inputs if i.name == "B" and i.type == "RGBA"][0]
            o = [x for x in mx.outputs if x.type == "RGBA"][0]
        else:
            mx = nodes.new("CompositorNodeMixRGB"); mx.blend_type = "MULTIPLY"
            mx.inputs[0].default_value = vignette
            a, b, o = mx.inputs[1], mx.inputs[2], mx.outputs[0]
        mx.location = (300, 0)
        links.new(cur, a); links.new(bl.outputs[0], b); cur = o
    links.new(cur, out.inputs[0])
    s.render.use_compositing = True
    return {"bloom": bloom, "vignette": vignette, "blender": bpy.app.version_string,
            "api": "5.x node group" if v5 else "4.x scene node tree"}


def _blender_bin():
    """Blender executable for background jobs (override with SCALES_BLENDER_BIN)."""
    b = os.environ.get("SCALES_BLENDER_BIN") or bpy.app.binary_path
    if not b or not os.path.exists(b):
        raise RuntimeError("Cannot find the Blender executable to run a background job. "
                           "Set SCALES_BLENDER_BIN to the path of blender.")
    return b


def _frames_dir():
    s = _scene()
    p = bpy.path.abspath(s.render.filepath or "//frames/frame_####")
    return os.path.dirname(p), os.path.basename(p)


def _count_frames(job):
    d = job["frames_dir"]
    if not os.path.isdir(d):
        return 0
    prefix = re.sub(r"#+.*$", "", job["frames_prefix"])
    done = 0
    for f in os.listdir(d):
        m = re.match(re.escape(prefix) + r"(\d+)\.(png|exr|jpg|jpeg|tif|tiff)$", f, re.I)
        if m and job["start"] <= int(m.group(1)) <= job["end"]:
            done += 1
    return done


def cmd_render_animation(start=None, end=None, keep_awake=True):
    s = _scene()
    if not bpy.data.filepath:
        raise RuntimeError("Save the scene first (create_project).")
    for j in _jobs.values():
        if j["kind"] == "render" and j["proc"].poll() is None:
            raise RuntimeError("A render is already running (%s). Check render_status or stop_render." % j["id"])
    bpy.ops.wm.save_mainfile()
    start = int(start if start is not None else s.frame_start)
    end = int(end if end is not None else s.frame_end)
    frames_dir, prefix = _frames_dir()
    os.makedirs(frames_dir, exist_ok=True)
    cmd = [_blender_bin(), "-b", bpy.data.filepath, "-o", os.path.join(frames_dir, prefix),
           "-s", str(start), "-e", str(end), "-a"]
    if keep_awake and sys.platform == "darwin" and shutil.which("caffeinate"):
        cmd = ["caffeinate", "-i"] + cmd
    log = os.path.join(_project_dir(), "render.log")
    fh = open(log, "w")
    kwargs = {}
    if sys.platform == "win32":
        kwargs["creationflags"] = getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
    proc = subprocess.Popen(cmd, stdout=fh, stderr=subprocess.STDOUT, **kwargs)
    jid = "render-%d" % int(time.time())
    _jobs[jid] = {"id": jid, "kind": "render", "proc": proc, "log": log, "fh": fh, "started": time.time(),
                  "start": start, "end": end, "frames_dir": frames_dir, "frames_prefix": prefix}
    note = "Rendering in a separate Blender process; this Blender stays usable."
    if sys.platform != "darwin":
        note += " Ask the user to turn off sleep until it finishes."
    return {"job": jid, "frames": end - start + 1, "frames_dir": frames_dir, "log": log, "note": note}


def _tail(path, n=12):
    try:
        with open(path, "r", errors="replace") as f:
            return [l.rstrip() for l in f.readlines()[-n:]]
    except OSError:
        return []


def cmd_render_status(job=None):
    if not _jobs:
        return {"running": False, "note": "no jobs started in this Blender session"}
    j = _jobs[job] if job else list(_jobs.values())[-1]
    running = j["proc"].poll() is None
    out = {"job": j["id"], "kind": j["kind"], "running": running,
           "exit_code": None if running else j["proc"].returncode,
           "elapsed_min": round((time.time() - j["started"]) / 60, 1), "log_tail": _tail(j["log"])}
    if j["kind"] == "render":
        total = j["end"] - j["start"] + 1
        done = _count_frames(j)
        out.update({"done": done, "total": total, "frames_dir": j["frames_dir"]})
        if done:
            per = (time.time() - j["started"]) / done
            out["sec_per_frame"] = round(per, 1)
            out["eta_min"] = round(per * (total - done) / 60, 1) if running else 0
    else:
        out["output"] = j.get("output")
        out["output_exists"] = bool(j.get("output") and os.path.exists(j["output"]))
    if not running and j.get("fh"):
        try:
            j["fh"].close()
        except Exception:
            pass
    errs = [l for l in _tail(j["log"], 200) if re.search(r"\b(Error|error:|Traceback|CUDA error|out of memory)\b", l)]
    if errs:
        out["errors"] = errs[-5:]
    return out


def cmd_stop_render(job=None):
    stopped = []
    for j in ([_jobs[job]] if job else _jobs.values()):
        if j["proc"].poll() is None:
            j["proc"].terminate()
            stopped.append(j["id"])
    return {"stopped": stopped}


_VSE_ENCODE = r'''
import bpy, os, sys
args = sys.argv[sys.argv.index("--") + 1:]
frames_dir, prefix, start, end, fps, out = args[0], args[1], int(args[2]), int(args[3]), int(args[4]), args[5]
files = sorted(f for f in os.listdir(frames_dir) if f.startswith(prefix) and f.lower().endswith((".png", ".jpg", ".exr")))
s = bpy.context.scene
ed = s.sequence_editor_create()
coll = ed.strips if hasattr(ed, "strips") else ed.sequences
st = coll.new_image("seq", os.path.join(frames_dir, files[0]), 1, 1)
for f in files[1:]:
    st.elements.append(f)
img = bpy.data.images.load(os.path.join(frames_dir, files[0]))
s.render.resolution_x, s.render.resolution_y = img.size
s.render.resolution_percentage = 100
s.render.fps = fps
s.frame_start, s.frame_end = 1, len(files)
ims = s.render.image_settings
if hasattr(ims, "media_type"):
    ims.media_type = "VIDEO"
ims.file_format = "FFMPEG"
s.render.ffmpeg.format = "MPEG4"
s.render.ffmpeg.codec = "H264"
s.render.ffmpeg.constant_rate_factor = "PERC_LOSSLESS"
s.render.filepath = out
bpy.ops.render.render(animation=True)
'''


def cmd_encode_video(output=None, fps=None, crf=14, frames_dir=None):
    s = _scene()
    fd, prefix = _frames_dir()
    frames_dir = os.path.expanduser(frames_dir) if frames_dir else fd
    fps = int(fps or s.render.fps)
    stem = re.sub(r"#+.*$", "", prefix)
    files = sorted(f for f in os.listdir(frames_dir) if f.startswith(stem) and f.lower().endswith(".png"))
    if not files:
        raise RuntimeError("no frames found in %s" % frames_dir)
    m = re.search(r"(\d+)\.png$", files[0])
    first = int(m.group(1)) if m else 1
    digits = len(m.group(1)) if m else 4
    if not output:
        name = os.path.splitext(os.path.basename(bpy.data.filepath))[0] if bpy.data.filepath else "shot"
        tag = "4K" if max(s.render.resolution_x, s.render.resolution_y) >= 3840 else "%dp" % min(s.render.resolution_x, s.render.resolution_y)
        output = os.path.join(_project_dir() or frames_dir, "%s_%s.mp4" % (name, tag))
    output = os.path.expanduser(output)
    log = os.path.join(os.path.dirname(output), "encode.log")
    fh = open(log, "w")
    ff = shutil.which("ffmpeg")
    if ff:
        cmd = [ff, "-y", "-framerate", str(fps), "-start_number", str(first),
               "-i", os.path.join(frames_dir, "%s%%0%dd.png" % (stem, digits)),
               "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", str(int(crf)), "-preset", "slow",
               "-movflags", "+faststart", output]
        how = "ffmpeg"
    else:
        script = os.path.join(tempfile.gettempdir(), "scales_encode.py")
        with open(script, "w") as f:
            f.write(_VSE_ENCODE)
        cmd = [_blender_bin(), "-b", "--factory-startup", "--python", script, "--",
               frames_dir, stem, str(first), str(first + len(files) - 1), str(fps), output]
        how = "blender video sequencer (no ffmpeg found)"
    proc = subprocess.Popen(cmd, stdout=fh, stderr=subprocess.STDOUT)
    jid = "encode-%d" % int(time.time())
    _jobs[jid] = {"id": jid, "kind": "encode", "proc": proc, "log": log, "fh": fh,
                  "started": time.time(), "output": output}
    return {"job": jid, "frames": len(files), "output": output, "using": how,
            "note": "Check render_status until it stops running, then confirm the MP4 opens."}


def cmd_list_fonts(query=None, limit=120):
    dirs = []
    if sys.platform == "win32":
        dirs += [os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts"),
                 os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "Windows", "Fonts")]
    elif sys.platform == "darwin":
        dirs += ["/System/Library/Fonts", "/Library/Fonts", os.path.expanduser("~/Library/Fonts")]
    else:
        dirs += ["/usr/share/fonts", "/usr/local/share/fonts", os.path.expanduser("~/.local/share/fonts"),
                 os.path.expanduser("~/.fonts")]
    found = []
    for d in dirs:
        for p in glob.glob(os.path.join(d, "**", "*"), recursive=True):
            if p.lower().endswith((".ttf", ".otf")):
                n = os.path.basename(p)
                if not query or query.lower() in n.lower():
                    found.append([n, p])
    found.sort()
    return {"count": len(found), "fonts": found[: int(limit)]}


def cmd_viewport_snapshot(max_px=1280, path=None):
    if bpy.app.background:
        raise RuntimeError("no UI in background mode; use render_still with quality='draft'")
    win = area = None
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type == "VIEW_3D":
                win, area = w, a
                break
        if area:
            break
    if area is None:
        raise RuntimeError("no 3D viewport open")
    out = os.path.expanduser(path) if path else os.path.join(tempfile.gettempdir(), "scales_viewport_%d.png" % int(time.time()))
    with bpy.context.temp_override(window=win, area=area):
        bpy.ops.screen.screenshot_area(filepath=out)
    return {"path": out, "preview": _make_preview(out, max_px)}


COMMANDS = {
    "ping": cmd_ping,
    "scene_info": cmd_scene_info,
    "object_info": cmd_object_info,
    "run_python": cmd_run_python,
    "setup_shot": cmd_setup_shot,
    "create_project": cmd_create_project,
    "save": cmd_save,
    "import_model": cmd_import_model,
    "render_still": cmd_render_still,
    "check_in_frame": cmd_check_in_frame,
    "add_haze": cmd_add_haze,
    "finish_look": cmd_finish_look,
    "render_animation": cmd_render_animation,
    "render_status": cmd_render_status,
    "stop_render": cmd_stop_render,
    "encode_video": cmd_encode_video,
    "list_fonts": cmd_list_fonts,
    "viewport_snapshot": cmd_viewport_snapshot,
}


# ─────────────────────────────────────────────────────────────
#  UI
# ─────────────────────────────────────────────────────────────

def _prefs():
    try:
        return bpy.context.preferences.addons[__name__].preferences
    except Exception:
        return None


def _prefs_port():
    p = _prefs()
    return p.port if p else DEFAULT_PORT


class SCALESMCP_Prefs(bpy.types.AddonPreferences):
    bl_idname = __name__
    port: bpy.props.IntProperty(name="Port", default=DEFAULT_PORT, min=1024, max=65535)
    autostart: bpy.props.BoolProperty(name="Start automatically when Blender opens", default=True)

    def draw(self, context):
        self.layout.prop(self, "port")
        self.layout.prop(self, "autostart")


class SCALESMCP_OT_start(bpy.types.Operator):
    bl_idname = "scalesmcp.start"
    bl_label = "Start"
    bl_description = "Let Claude connect to this Blender"

    def execute(self, context):
        ok, msg = start_server()
        self.report({"INFO"} if ok else {"ERROR"}, msg)
        return {"FINISHED"} if ok else {"CANCELLED"}


class SCALESMCP_OT_stop(bpy.types.Operator):
    bl_idname = "scalesmcp.stop"
    bl_label = "Stop"

    def execute(self, context):
        stop_server()
        return {"FINISHED"}


class SCALESMCP_PT_panel(bpy.types.Panel):
    bl_label = "Scales MCP"
    bl_idname = "SCALESMCP_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Scales MCP"

    def draw(self, context):
        col = self.layout.column(align=True)
        on = _server is not None and _server.running
        col.label(text=_status["text"], icon="CHECKMARK" if on else "RADIOBUT_OFF")
        if on:
            col.operator("scalesmcp.stop", icon="PAUSE")
            col.label(text="Calls: %d" % _status["calls"])
            if _status["last"]:
                col.label(text="Last: " + _status["last"])
        else:
            p = _prefs()
            if p:
                col.prop(p, "port")
            col.operator("scalesmcp.start", icon="PLAY")
        for j in list(_jobs.values())[-2:]:
            run = j["proc"].poll() is None
            col.label(text="%s: %s" % (j["id"], "running" if run else "done"), icon="RENDER_ANIMATION")


_classes = (SCALESMCP_Prefs, SCALESMCP_OT_start, SCALESMCP_OT_stop, SCALESMCP_PT_panel)


def _autostart():
    p = _prefs()
    if p and p.autostart and not bpy.app.background:
        start_server()
    return None


def register():
    for c in _classes:
        bpy.utils.register_class(c)
    bpy.app.timers.register(_autostart, first_interval=1.0)


def unregister():
    stop_server()
    for c in reversed(_classes):
        bpy.utils.unregister_class(c)


if __name__ == "__main__":
    register()
