# Import a Mixamo GLB (Soldier, hosted in the three.js examples) into
# Blender, print the rig inventory, render front/back/face proof stills
# and save MixamoSoldier.blend. Run headless:
#   blender --background --factory-startup --python import_mixamo.py
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
_args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = os.path.join(HERE, 'mixamo', _args[0] if _args else 'Soldier.glb')
OUT_BLEND = os.path.join(HERE, _args[1] if len(_args) > 1 else 'MixamoSoldier.blend')
PREFIX = _args[2] if len(_args) > 2 else 'mixamo'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=SRC)

dg = bpy.context.evaluated_depsgraph_get()
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for ob in bpy.data.objects:
    if ob.type != 'MESH':
        continue
    ev = ob.evaluated_get(dg)
    for corner in ev.bound_box:
        w = ev.matrix_world @ Vector(corner)
        mins = Vector((min(mins.x, w.x), min(mins.y, w.y), min(mins.z, w.z)))
        maxs = Vector((max(maxs.x, w.x), max(maxs.y, w.y), max(maxs.z, w.z)))
center = (mins + maxs) / 2
size = maxs - mins
print('BBOX center', tuple(round(v, 3) for v in center), 'size', tuple(round(v, 3) for v in size))

for ob in bpy.data.objects:
    if ob.type == 'ARMATURE':
        names = [b.name for b in ob.data.bones]
        print('ARMATURE', ob.name, 'bones', len(names))
        print('BONE NAMES:', ', '.join(names))
    if ob.type == 'MESH':
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        print('MESH', ob.name, 'verts', len(ob.data.vertices), 'tris~', tris,
              'mats', [m.name if m else None for m in ob.data.materials])
print('ACTIONS:', [a.name for a in bpy.data.actions])
print('IMAGES:', [i.name for i in bpy.data.images])

# studio lighting: world ambient + key sun
world = bpy.data.worlds.new('Studio')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs[0].default_value = (0.82, 0.83, 0.85, 1.0)
bg.inputs[1].default_value = 0.5
sun_data = bpy.data.lights.new('Sun', 'SUN')
sun_data.energy = 2.6
sun_data.angle = 0.6
sun = bpy.data.objects.new('Sun', sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(48), 0, math.radians(-32))
for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
    try:
        scene.render.engine = eng
        break
    except Exception:
        pass

def render(name, loc, look_at, lens=42, res=(900, 1150)):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam = bpy.data.objects.new(name, cam_data)
    scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(look_at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(HERE, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)

dist = size.z * 1.9
render(PREFIX + '-front', (center.x, mins.y - dist * 0.55, center.z), tuple(center))
render(PREFIX + '-back', (center.x, maxs.y + dist * 0.55, center.z), tuple(center))
head_z = maxs.z - size.z * 0.09
render(PREFIX + '-face', (center.x + 0.10, mins.y - 0.35, head_z + 0.02),
       (center.x, center.y, head_z - 0.04), lens=55, res=(800, 800))

scene.camera = None
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print('saved', OUT_BLEND)
