# Lullaby Shift v2 / GRAPHICS item 2: distance LODs for the game's own creatures.
# Input: .glb files from `node scripts/export-models.mjs out/models` (the game's procedural Fish and Hale, exported as-is).
# Output: <name>_lod1.glb and <name>_lod2.glb, plus an optional check still with LOD 0 / 1 / 2 side by side.
#
#   scripts/blender.sh art-src/creature_lods/build.py out/models out/lods [render_dir]
#   (or, with Blender as a Python module:  python art-src/creature_lods/build.py out/models out/lods [render_dir])
#
# Decimate (collapse) keeps UVs, vertex colours and skin weights, so Hale stays rigged. Silhouette first: ratios are
# chosen so the face/lips/eyes still read at the distance each LOD is used (see LODS).
import bpy, sys, os, math, glob

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
IN, OUT = argv[0], argv[1]
RDIR = argv[2] if len(argv) > 2 else None
LODS = {1: 0.45, 2: 0.12}          # ratio of triangles kept. LOD1 from ~10 m, LOD2 from ~25 m or under water/haze
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def tris(objs):
    n = 0
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles(); n += len(me.loop_triangles)
            o.evaluated_get(dg).to_mesh_clear()
    return n


def load(path):
    reset()
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects]


def decimate(objs, ratio):
    for o in objs:
        if o.type != 'MESH':
            continue
        m = o.modifiers.new('lod', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = ratio; m.use_collapse_triangulate = True
        # keep the armature modifier last so the decimated mesh is what gets skinned
        arm = [x for x in o.modifiers if x.type == 'ARMATURE']
        bpy.context.view_layer.objects.active = o
        if arm:
            bpy.ops.object.modifier_move_to_index(modifier='lod', index=0)
        bpy.ops.object.modifier_apply(modifier='lod')


def export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_skins=True, export_animations=False,
                              export_cameras=False, export_lights=False, export_apply=False, export_yup=True,
                              export_reset_pose_bones=False)   # keep the game's pose state (e.g. Hale's cap bone scaled to 0 from Night 3)


report = []
for src in sorted(glob.glob(os.path.join(IN, '*.glb'))):
    name = os.path.splitext(os.path.basename(src))[0]
    objs = load(src); t0 = tris(objs)
    row = {'name': name, 'lod0': t0}
    for lod, ratio in LODS.items():
        objs = load(src); decimate(objs, ratio)
        row[f'lod{lod}'] = tris(objs)
        export(os.path.join(OUT, f'{name}_lod{lod}.glb'))
    report.append(row)
    print(f"{name}: LOD0 {row['lod0']} / LOD1 {row['lod1']} / LOD2 {row['lod2']} triangles")

# ---- check still: LOD 0 / 1 / 2 side by side, lit to the cinema skill's house rules (key, rim, fill, thin haze)
if RDIR:
    os.makedirs(RDIR, exist_ok=True)
    for src in sorted(glob.glob(os.path.join(IN, '*.glb'))):
        name = os.path.splitext(os.path.basename(src))[0]
        if name not in ('fish', 'hale3'):
            continue
        reset(); scn = bpy.context.scene
        groups = []
        for i, p in enumerate([src, os.path.join(OUT, f'{name}_lod1.glb'), os.path.join(OUT, f'{name}_lod2.glb')]):
            before = set(bpy.context.scene.objects)
            bpy.ops.import_scene.gltf(filepath=p)
            new = [o for o in bpy.context.scene.objects if o not in before]
            roots = [o for o in new if o.parent is None]
            groups.append(roots)
        # measure one model and space the three along X (the Fish turned side-on so its length reads)
        import mathutils
        if name.startswith('fish'):
            for roots in groups:
                for r in roots:
                    r.rotation_mode = 'XYZ'; r.rotation_euler.z += math.pi / 2
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ mathutils.Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH' for c in o.bound_box]
        step = (max(p[0] for p in pts) - min(p[0] for p in pts)) * 1.08
        for i, roots in enumerate(groups):
            for r in roots:
                r.location.x += (i - 1) * step
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ mathutils.Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH' for c in o.bound_box]
        lo = mathutils.Vector([min(p[k] for p in pts) for k in range(3)]); hi = mathutils.Vector([max(p[k] for p in pts) for k in range(3)])
        ctr = (lo + hi) / 2; ext = (hi - lo)
        # backdrop: a dark lit sweep, never pure black (house rule)
        bpy.ops.mesh.primitive_plane_add(size=ext.length * 6, location=(ctr.x, ctr.y, lo.z))
        floor = bpy.context.object
        fm = bpy.data.materials.new('floor'); fm.use_nodes = True
        fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.045, 0.04, 1)
        fm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.35
        floor.data.materials.append(fm)
        w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.012, 0.02, 0.018, 1); scn.world = w
        def light(n, kind, loc, energy, col, size=1.0):
            L = bpy.data.lights.new(n, kind); L.energy = energy; L.color = col
            if kind == 'AREA': L.size = size
            o = bpy.data.objects.new(n, L); scn.collection.objects.link(o); o.location = loc
            d = ctr - o.location; o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        R = ext.length
        light('key', 'AREA', ctr + mathutils.Vector((-0.6 * R, -0.9 * R, 0.8 * R)), 900 * R, (1.0, 0.92, 0.82), R * 0.4)
        light('rim', 'AREA', ctr + mathutils.Vector((0.4 * R, 0.9 * R, 0.5 * R)), 1600 * R, (0.6, 0.85, 1.0), R * 0.2)
        light('fill', 'AREA', ctr + mathutils.Vector((0.9 * R, -0.6 * R, 0.2 * R)), 120 * R, (0.7, 0.8, 0.9), R * 0.6)
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
        cam.data.lens = 50
        # fit the camera to the row: whichever of width or height needs the longer distance, plus a margin
        fov = 2 * math.atan(36 / 2 / cam.data.lens)            # horizontal, 36 mm sensor
        aspect = 1600 / 600
        dist = max(ext.x / 2 / math.tan(fov / 2), ext.z / 2 / math.tan(fov / 2) * aspect) * 1.12 + ext.y / 2
        cam.location = ctr + mathutils.Vector((0, -dist, ext.z * 0.08))
        cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.use_denoising = True
        scn.render.resolution_x, scn.render.resolution_y = 1600, 600
        scn.view_settings.view_transform = 'AgX'
        scn.render.filepath = os.path.join(RDIR, f'{name}_lods.png')
        bpy.ops.render.render(write_still=True)
        print('still', scn.render.filepath)
