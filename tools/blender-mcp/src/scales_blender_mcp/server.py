"""Scales Blender MCP — MCP server.

Bridges Claude to the "Scales Blender MCP" add-on running inside Blender
(127.0.0.1:9888 by default). Start the add-on in Blender first:
3D View > N panel > Scales MCP > Start.

Env: SCALES_BLENDER_HOST (default 127.0.0.1), SCALES_BLENDER_PORT (default 9888)
"""

from __future__ import annotations

import itertools
import json
import os
import socket
from typing import Any

try:  # mcp >= 2
    from mcp.server.mcpserver import Image, MCPServer as _Server
    from mcp.server.mcpserver.exceptions import ToolError
except ImportError:  # mcp 1.x
    from mcp.server.fastmcp import FastMCP as _Server, Image  # type: ignore
    from mcp.server.fastmcp.exceptions import ToolError  # type: ignore

__version__ = "1.0.0"

HOST = os.environ.get("SCALES_BLENDER_HOST", "127.0.0.1")
PORT = int(os.environ.get("SCALES_BLENDER_PORT", "9888"))
_ids = itertools.count(1)

NOT_CONNECTED = (
    "Can't reach Blender on {host}:{port}. Ask the user to open Blender, press N in the 3D view, "
    "open the 'Scales MCP' tab and click Start (install scales_blender_mcp.py as an add-on first). "
    "If they changed the port, set SCALES_BLENDER_PORT to match."
)


class BlenderError(ToolError):
    pass


def call(cmd: str, timeout: float | None = 120, **params: Any) -> Any:
    """Send one command to the Blender add-on and return its result."""
    params = {k: v for k, v in params.items() if v is not None}
    try:
        sock = socket.create_connection((HOST, PORT), timeout=5)
    except OSError as e:
        raise BlenderError(NOT_CONNECTED.format(host=HOST, port=PORT)) from None
    try:
        sock.settimeout(timeout)
        msg = {"id": next(_ids), "cmd": cmd, "params": params}
        sock.sendall((json.dumps(msg) + "\n").encode())
        buf = b""
        while b"\n" not in buf:
            chunk = sock.recv(1 << 16)
            if not chunk:
                raise BlenderError("Blender closed the connection (did the add-on stop?)")
            buf += chunk
    except socket.timeout as e:
        raise BlenderError(
            f"Blender didn't answer within {timeout:.0f}s. It may still be working (a long still render "
            "blocks it). Wait, then call blender_status."
        ) from e
    finally:
        sock.close()
    resp = json.loads(buf.split(b"\n", 1)[0])
    if not resp.get("ok"):
        err = resp.get("error", "unknown error")
        trace = resp.get("trace")
        raise BlenderError(err + (f"\n{trace}" if trace else ""))
    return resp.get("result")


def _j(x: Any) -> str:
    return json.dumps(x, indent=1, default=str)


def _with_image(result: dict, text: str) -> list:
    out: list = [text]
    prev = result.get("preview")
    if prev and os.path.exists(prev):
        out.append(Image(path=prev))
    return out


INSTRUCTIONS = """\
Controls the user's Blender through the Scales Blender MCP add-on.
Working method: agree a picture first, build to it, prove it with one still, then render.
1. blender_status, then create_project(name) so every file lands in Downloads/<name>/.
2. setup_shot (defaults 3840x2160, 30 fps, Cycles; vertical=True for 9:16).
3. Build in small run_python calls: layout, materials, lights, camera move, element animation, finish.
4. check_in_frame after the camera is animated; render_still(quality='draft') while iterating,
   then render_still() at final quality on the hero frame for approval (it also estimates the full render).
5. Only after the user approves the still: render_animation, poll render_status, then encode_video.
Never render a whole animation inside run_python; it blocks Blender.
"""

mcp = _Server("Scales Blender MCP", instructions=INSTRUCTIONS)


@mcp.tool()
def blender_status() -> str:
    """Check that Blender is connected. Returns Blender version, open file, whether ffmpeg exists."""
    return _j(call("ping", timeout=10))


@mcp.tool()
def scene_info(limit: int = 150) -> str:
    """Summary of the open scene: render settings, frame range, camera and every object
    (type, location, size, keyframe range)."""
    return _j(call("scene_info", limit=limit))


@mcp.tool()
def object_info(name: str) -> str:
    """Details of one object: transform, world bounding box, materials, modifiers, constraints,
    keyframes, plus text body / light / camera / mesh specifics."""
    return _j(call("object_info", name=name))


@mcp.tool()
def run_python(code: str, reset: bool = False, timeout_s: int = 300) -> str:
    """Run Python inside Blender (bpy). Variables persist between calls (reset=True clears them).
    print() output and the value of a final bare expression are returned. Keep calls small:
    one step of the build per call. Never render an animation here; use render_animation."""
    r = call("run_python", timeout=timeout_s, code=code, reset=reset)
    parts = []
    if r.get("output"):
        parts.append(r["output"].rstrip())
    if r.get("value") is not None:
        parts.append("→ " + r["value"])
    if r.get("error"):
        parts.append("ERROR:\n" + r["error"])
    return "\n".join(parts) or "ok (no output)"


@mcp.tool()
def setup_shot(
    seconds: float | None = None,
    width: int = 3840,
    height: int = 2160,
    fps: int = 30,
    vertical: bool = False,
    engine: str = "CYCLES",
    samples: int = 128,
    gpu: bool = True,
    view_transform: str | None = None,
    transparent: bool = False,
) -> str:
    """Apply render settings: resolution, fps, length in seconds, engine (CYCLES / EEVEE / WORKBENCH),
    samples with adaptive sampling + denoise, GPU if present, PNG frames to //frames/.
    vertical=True swaps to 2160x3840. transparent=True for overlays (RGBA)."""
    return _j(call("setup_shot", seconds=seconds, width=width, height=height, fps=fps, vertical=vertical,
                   engine=engine, samples=samples, gpu=gpu, view_transform=view_transform,
                   transparent=transparent))


@mcp.tool()
def create_project(name: str, folder: str | None = None) -> str:
    """Create <folder or ~/Downloads>/<name>/ with stills/ and frames/, and save the .blend there.
    Call this before building so nothing lands in the wrong place."""
    return _j(call("create_project", name=name, folder=folder))


@mcp.tool()
def save_blend(path: str | None = None) -> str:
    """Save the .blend (optionally to a new path)."""
    return _j(call("save", path=path))


@mcp.tool()
def import_model(path: str) -> str:
    """Import the user's model (.blend appends objects; .fbx .glb .gltf .obj .usd .stl .ply).
    Reports new objects, whether there is a rig, and any missing textures."""
    return _j(call("import_model", timeout=300, path=path))


@mcp.tool()
def render_still(
    frame: int | None = None,
    quality: str = "final",
    samples: int | None = None,
    scale: int | None = None,
    path: str | None = None,
) -> list:
    """Render one frame and show it. quality='draft' = half size, low samples (fast checks while building).
    quality='final' = full resolution at the shot's samples: use on the hero frame for user approval;
    it also times the frame and estimates the full render against the 3-hour budget.
    Saved to the project's stills/ folder."""
    r = call("render_still", timeout=3600, frame=frame, quality=quality, samples=samples, scale=scale, path=path)
    return _with_image(r, _j({k: v for k, v in r.items() if k != "preview"}))


@mcp.tool()
def viewport_snapshot() -> list:
    """Screenshot of the 3D viewport (instant, no render). Good for checking layout quickly."""
    r = call("viewport_snapshot", timeout=30)
    return _with_image(r, _j({"path": r.get("path")}))


@mcp.tool()
def check_in_frame(objects: list[str] | None = None, frames: list[int] | None = None, margin: float = 0.03) -> str:
    """Check that text, labels and cards stay fully inside the frame (with a safe margin) at the
    first, middle and last frame (or the frames given). Default objects: all text objects plus
    anything named *label* / *card* or with an 'in_frame' custom property."""
    return _j(call("check_in_frame", objects=objects, frames=frames, margin=margin))


@mcp.tool()
def add_haze(density: float = 0.015, size: float | None = None) -> str:
    """Add (or replace) a volume cube around the set so light beams read and the subject sits in air.
    Start low (0.01-0.03) and raise until spot cones just show."""
    return _j(call("add_haze", density=density, size=size))


@mcp.tool()
def finish_look(bloom: float = 0.3, vignette: float = 0.25, threshold: float = 0.9) -> str:
    """Set the compositor finish: soft bloom on bright elements (Glare/Bloom) and a gentle vignette.
    Works on Blender 4.2+ and 5.x. bloom 0 or vignette 0 turns that part off. Replaces existing compositor nodes."""
    return _j(call("finish_look", bloom=bloom, vignette=vignette, threshold=threshold))


@mcp.tool()
def render_animation(start: int | None = None, end: int | None = None) -> str:
    """Save and render the frame range in a separate background Blender process (Blender stays usable).
    Only after the user approved the final still. Then poll render_status."""
    return _j(call("render_animation", start=start, end=end))


@mcp.tool()
def render_status(job: str | None = None) -> str:
    """Progress of the latest render or encode job: frames done, seconds per frame, ETA, log tail, errors."""
    return _j(call("render_status", job=job))


@mcp.tool()
def stop_render(job: str | None = None) -> str:
    """Stop running render/encode jobs (all, or the one named)."""
    return _j(call("stop_render", job=job))


@mcp.tool()
def encode_video(fps: int | None = None, crf: int = 14, output: str | None = None) -> str:
    """Encode the rendered frames to an H.264 MP4 next to the .blend (ffmpeg if installed,
    otherwise Blender's own video sequencer). Runs in the background; poll render_status."""
    return _j(call("encode_video", fps=fps, crf=crf, output=output))


@mcp.tool()
def list_fonts(query: str | None = None) -> str:
    """Font files installed on the user's machine (filter with query, e.g. 'mono', 'serif', 'hand')."""
    return _j(call("list_fonts", query=query))


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
