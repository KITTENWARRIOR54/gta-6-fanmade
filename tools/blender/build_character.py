# Ember Shores — realistic base character, built procedurally in Blender.
# Run: blender --background --factory-startup --python build_character.py
# Builds: lofted anatomical clay body (like a sculptor's base mesh), full
# armature with face/jaw/lid/eye bones and complete finger chains, shape
# keys (Breath, MouthOpen), a 4 s idle animation (breath, blink, jaw talk,
# finger curl, head sway). Saves EmberCharacter.blend + .glb and renders
# verification stills. Character faces -Y, Z-up, ~1.78 m tall.
import bpy, math, os
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else r'C:\Users\Administrator\Desktop\Breakwater-main\Breakwater-main\tools\blender'
OUT_BLEND = os.path.join(HERE, 'EmberCharacter.blend')
OUT_GLB = os.path.join(HERE, 'EmberCharacter.glb')

# ---------------------------------------------------------------- scene setup
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, 120
scene.render.fps = 30
collection = bpy.data.collections.new('Character')
scene.collection.children.link(collection)

def material(name, rgb, roughness=0.85):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1.0)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    return m

CLAY   = material('Clay',   (0.56, 0.56, 0.57), 0.82)
SKIN   = material('Skin',   (0.62, 0.36, 0.22), 0.62)
SKIN.diffuse_color = (0.85, 0.62, 0.47, 1.0)
HAIR   = material('Hair',   (0.012, 0.010, 0.010), 0.72)
BLACKF = material('BlackFabric', (0.012, 0.012, 0.014), 0.92)
SHOE   = material('ShoeWhite', (0.85, 0.85, 0.83), 0.55)
BONE_M = material('Bone', (0.62, 0.57, 0.47), 0.62)

def make_shirt_material():
    """Black tee with a red rose + grey wings graphic, drawn pixel-wise.
    Front of the torso tube sits at u=0.25, chest at v~0.7."""
    import numpy as np
    W = H = 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    img = np.zeros((H, W, 4), np.float32)
    img[..., 3] = 1.0
    img[..., :3] = [0.030, 0.030, 0.035]
    rng = np.random.default_rng(7)
    img[..., :3] += rng.normal(0, 0.007, (H, W, 1)).astype(np.float32)
    def ellipse(cx, cy, rx, ry, color, alpha=1.0):
        d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
        a = (np.clip(1 - d, 0, 1) ** 0.5 * alpha).astype(np.float32)
        for c in range(3):
            img[..., c] = img[..., c] * (1 - a) + color[c] * a
    # grey-white wings sweeping out from the rose
    ellipse(64, 350, 74, 30, (0.38, 0.38, 0.40), 0.9)
    ellipse(192, 350, 74, 30, (0.38, 0.38, 0.40), 0.9)
    ellipse(50, 328, 54, 17, (0.55, 0.55, 0.57), 0.7)
    ellipse(206, 328, 54, 17, (0.55, 0.55, 0.57), 0.7)
    # dark leaves under the rose
    ellipse(103, 316, 27, 12, (0.04, 0.08, 0.035), 0.9)
    ellipse(153, 316, 27, 12, (0.04, 0.08, 0.035), 0.9)
    # rose: ring of petals, core, highlights and shadow swirl
    for ang in range(0, 360, 45):
        a = math.radians(ang)
        ellipse(128 + 34 * math.cos(a), 362 + 34 * math.sin(a), 26, 20, (0.55, 0.03, 0.05), 0.95)
    ellipse(128, 362, 38, 32, (0.68, 0.05, 0.07), 0.95)
    ellipse(118, 372, 18, 13, (0.85, 0.13, 0.15), 0.9)
    ellipse(133, 355, 12, 9, (0.28, 0.015, 0.03), 0.9)
    ellipse(128, 362, 8, 7, (0.20, 0.01, 0.025), 0.9)
    # splatter print around the graphic
    for _ in range(240):
        cx, cy = int(rng.integers(0, W)), int(rng.integers(270, 450))
        r = int(rng.integers(1, 3))
        img[max(0, cy - r):cy + r, max(0, cx - r):cx + r, :3] = [0.20, 0.20, 0.22]
    np.clip(img, 0, 1, out=img)
    im = bpy.data.images.new('ShirtGraphic', W, H, alpha=True)
    im.pixels.foreach_set(img.ravel().tolist())
    im.pack()
    m = bpy.data.materials.new('ShirtGraphic')
    m.diffuse_color = (0.03, 0.03, 0.035, 1.0)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.85
    tex = m.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = im
    tex.interpolation = 'Linear'
    m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m

SHIRT = make_shirt_material()

# ---------------------------------------------------------------- PBR textures
# Procedurally generated PBR sets (numpy): skin colour/roughness/bump with
# pore speckle, woven fabric bump, hair strand bump. Tileable-scale noise
# via summed bilinear-upsampled grids so every part shares one look.
def _upsample(arr, size):
    import numpy as _np
    h, w = arr.shape
    ys = _np.linspace(0, h - 1, size); xs = _np.linspace(0, w - 1, size)
    y0 = _np.floor(ys).astype(int); x0 = _np.floor(xs).astype(int)
    y1 = _np.minimum(y0 + 1, h - 1); x1 = _np.minimum(x0 + 1, w - 1)
    fy = (ys - y0)[:, None].astype(_np.float32); fx = (xs - x0)[None, :].astype(_np.float32)
    return (arr[_np.ix_(y0, x0)] * (1 - fx) + arr[_np.ix_(y0, x1)] * fx) * (1 - fy) + \
           (arr[_np.ix_(y1, x0)] * (1 - fx) + arr[_np.ix_(y1, x1)] * fx) * fy

def _fbm(size, seed, octaves=(4, 8, 16, 32, 64)):
    import numpy as _np
    rng = _np.random.default_rng(seed)
    out = _np.zeros((size, size), _np.float32); amp = 1.0; tot = 0.0
    for n in octaves:
        out += amp * _upsample(rng.random((n, n)).astype(_np.float32), size)
        tot += amp; amp *= 0.55
    return out / tot

def _make_image(name, arr, colorspace='sRGB'):
    import numpy as _np
    h, w = arr.shape[:2]
    if arr.ndim == 2:
        rgba = _np.dstack([arr, arr, arr, _np.ones_like(arr)])
    else:
        rgba = _np.dstack([arr, _np.ones((h, w), _np.float32)])
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.colorspace_settings.name = colorspace   # BEFORE writing pixels:
    # assigning colorspace after foreach_set wipes the image in 5.3
    img.pixels.foreach_set(_np.clip(rgba, 0, 1).ravel().tolist())
    img.pack()
    return img

def _skin_maps():
    import numpy as _np
    S = 1024
    n1 = _fbm(S, 11); n2 = _fbm(S, 23)
    tone = _np.array([0.76, 0.55, 0.41], _np.float32)
    base = tone[None, None, :] * (0.88 + 0.22 * n1)[..., None]
    flush = _np.clip((n2 - 0.62) / 0.3, 0, 1)          # faint red blotching
    base[..., 0] += 0.055 * flush; base[..., 1] -= 0.012 * flush
    rough = 0.48 + 0.26 * n2
    rng = _np.random.default_rng(5)
    pores = _upsample(rng.random((128, 128)).astype(_np.float32), S)
    bump = 0.5 + 0.38 * (_fbm(S, 31, (64, 128, 256)) - 0.5) - 0.35 * (pores > 0.93)
    return (_make_image('SkinBase', base, 'sRGB'),
            _make_image('SkinRough', rough, 'Non-Color'),
            _make_image('SkinBump', bump, 'Non-Color'))

def _weave_bump():
    import numpy as _np
    S = 256
    yy, xx = _np.mgrid[0:S, 0:S].astype(_np.float32)
    w = 0.5 + 0.5 * _np.sin(xx * math.pi / 4) * _np.sin(yy * math.pi / 4)
    return _make_image('FabricBump', 0.25 + 0.55 * w + 0.12 * _fbm(S, 41, (32, 64)), 'Non-Color')

def _hair_bump():
    return _make_image('HairBump', 0.35 + 0.45 * _fbm(512, 53, (128, 256)), 'Non-Color')

def _link_tex(mat, img, socket, x=-400, y=0, mapping_scale=None, bump_strength=None):
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.location = (x, y)
    src = tex.outputs['Color']
    if mapping_scale is not None:
        co = nt.nodes.new('ShaderNodeTexCoord'); co.location = (x - 420, y)
        mp = nt.nodes.new('ShaderNodeMapping'); mp.location = (x - 210, y)
        mp.inputs['Scale'].default_value = mapping_scale
        nt.links.new(co.outputs['UV'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], tex.inputs['Vector'])
    if socket == 'Bump':
        bump = nt.nodes.new('ShaderNodeBump')
        bump.location = (x + 220, y)
        bump.inputs['Strength'].default_value = bump_strength if bump_strength is not None else 0.3
        bump.inputs['Distance'].default_value = 0.015
        nt.links.new(src, bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    else:
        nt.links.new(src, bsdf.inputs[socket])
    return tex

def _set_input(bsdf, name, value):
    if name in bsdf.inputs:
        try: bsdf.inputs[name].default_value = value
        except Exception: pass

_skin_base, _skin_rough, _skin_bump = _skin_maps()
_weave = _weave_bump()
_hairb = _hair_bump()
for _mat, _rough_sock in ((SKIN, True),):
    _b = _mat.node_tree.nodes['Principled BSDF']
    _link_tex(_mat, _skin_base, 'Base Color', y=220)
    _link_tex(_mat, _skin_rough, 'Roughness', y=60)
    _link_tex(_mat, _skin_bump, 'Bump', y=-120, bump_strength=0.18)
    _set_input(_b, 'Subsurface Weight', 0.35)
    _set_input(_b, 'Subsurface Radius', (0.08, 0.03, 0.015))
    _set_input(_b, 'Specular IOR Level', 0.45)
_link_tex(BLACKF, _weave, 'Bump', y=-100, mapping_scale=(18, 18, 18), bump_strength=0.4)
_set_input(BLACKF.node_tree.nodes['Principled BSDF'], 'Sheen Weight', 0.35)
_set_input(BLACKF.node_tree.nodes['Principled BSDF'], 'Sheen Roughness', 0.6)
_link_tex(SHIRT, _weave, 'Bump', y=-260, mapping_scale=(20, 20, 20), bump_strength=0.3)
_set_input(SHIRT.node_tree.nodes['Principled BSDF'], 'Sheen Weight', 0.3)
_link_tex(HAIR, _hairb, 'Bump', y=-100, mapping_scale=(4, 4, 4), bump_strength=0.45)
_link_tex(SHOE, _skin_rough, 'Roughness', y=-80)
_link_tex(SHOE, _weave, 'Bump', y=-220, mapping_scale=(10, 10, 10), bump_strength=0.15)
WHITE  = material('EyeWhite', (0.93, 0.92, 0.89), 0.25)
IRIS   = material('Iris',   (0.16, 0.08, 0.03), 0.35)
PUPIL  = material('Pupil',  (0.02, 0.02, 0.02), 0.3)
LIP    = material('Lip',    (0.42, 0.17, 0.14), 0.55)
TEETH  = material('Teeth',  (0.88, 0.85, 0.78), 0.35)
MOUTH  = material('Mouth',  (0.07, 0.015, 0.015), 0.9)
TONGUE = material('Tongue', (0.45, 0.18, 0.18), 0.6)

# ---------------------------------------------------------------- mesh builder
class Builder:
    def __init__(self):
        self.verts, self.faces, self.uvs = [], [], []
    def add(self, other, mirror=False):
        off = len(self.verts)
        for v in other.verts:
            self.verts.append((-v.x, v.y, v.z) if mirror else v.copy())
        for (u, vv) in other.uvs:
            self.uvs.append(((1 - u) if mirror else u, vv))
        for f in other.faces:
            idx = [off + i for i in f]
            self.faces.append(tuple(reversed(idx)) if mirror else tuple(idx))
    def filter_faces(self, keep):
        self.faces = [f for f in self.faces
                      if keep(sum((self.verts[i] for i in f), Vector((0, 0, 0))) / len(f))]
    def tube(self, points, radii, sides=20, hint=Vector((0, 1, 0)), cap=True):
        """Loft elliptical rings along a polyline. radii: [(width,depth),...]
        width runs along cross(dir,hint), depth along the other frame axis."""
        base = len(self.verts)
        pts = [Vector(p) for p in points]
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])
            if d.length < 1e-6: d = Vector((0, 0, 1))
            d.normalize()
            h = hint
            if abs(d.dot(h)) > 0.9: h = Vector((1, 0, 0))
            n1 = d.cross(h); n1.normalize()
            n2 = d.cross(n1); n2.normalize()
            rw, rd = radii[min(i, len(radii) - 1)]
            for k in range(sides):
                a = 2 * math.pi * k / sides
                self.verts.append(p + n1 * (math.cos(a) * rw) + n2 * (math.sin(a) * rd))
                self.uvs.append((k / sides, i / max(1, len(pts) - 1)))
        for j in range(len(pts) - 1):
            for k in range(sides):
                a0 = base + j * sides + k
                a1 = base + j * sides + (k + 1) % sides
                b0 = base + (j + 1) * sides + k
                b1 = base + (j + 1) * sides + (k + 1) % sides
                self.faces.append((a0, b0, b1, a1))
        if cap:
            for j, flip in ((0, True), (len(pts) - 1, False)):
                c = len(self.verts)
                self.verts.append(pts[j].copy())
                self.uvs.append((0.5, j / max(1, len(pts) - 1)))
                ring = base + j * sides
                for k in range(sides):
                    a, b = ring + k, ring + (k + 1) % sides
                    self.faces.append((c, b, a) if flip else (c, a, b))
        return self
    def sphere(self, center, radii, lat=10, lon=16):
        c = Vector(center); rx, ry, rz = radii
        base = len(self.verts)
        self.verts.append(c + Vector((0, 0, rz)))
        self.uvs.append((0.5, 1.0))
        top = base
        rings = []
        for i in range(1, lat):
            phi = math.pi * i / lat
            ring = []
            for k in range(lon):
                th = 2 * math.pi * k / lon
                ring.append(len(self.verts))
                self.verts.append(c + Vector((rx * math.sin(phi) * math.cos(th),
                                              ry * math.sin(phi) * math.sin(th),
                                              rz * math.cos(phi))))
                self.uvs.append((k / lon, 1 - i / lat))
            rings.append(ring)
        bot = len(self.verts)
        self.verts.append(c + Vector((0, 0, -rz)))
        self.uvs.append((0.5, 0.0))
        for k in range(lon):
            self.faces.append((top, rings[0][(k + 1) % lon], rings[0][k]))
        for j in range(len(rings) - 1):
            for k in range(lon):
                a, b = rings[j][k], rings[j][(k + 1) % lon]
                cc, d = rings[j + 1][k], rings[j + 1][(k + 1) % lon]
                self.faces.append((a, cc, d, b))
        for k in range(lon):
            self.faces.append((bot, rings[-1][k], rings[-1][(k + 1) % lon]))
        return self
    def build(self, name, mat, smooth=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        me.update()
        if len(self.uvs) == len(self.verts):
            uvl = me.uv_layers.new(name='UVMap')
            for loop in me.loops:
                uvl.data[loop.index].uv = self.uvs[loop.vertex_index]
        if smooth:
            for p in me.polygons: p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        collection.objects.link(ob)
        if mat: me.materials.append(mat)
        return ob

def gauss(v, cx, cz, wx, wz):
    return math.exp(-(((v.x - cx) / wx) ** 2 + ((v.z - cz) / wz) ** 2))

def clamp01(x): return max(0.0, min(1.0, x))

# ---------------------------------------------------------------- bones data
# name -> (head, tail, parent). Built first so skinning can reference them.
BONES = {}
def bone(name, head, tail, parent=None):
    BONES[name] = (Vector(head), Vector(tail), parent)

# spinal cord chain: pelvis -> sacrum -> lumbar (L3/L1) -> thoracic
# (spine/T8/chest) -> cervical (C5/neck) -> head. The historic names
# spine/chest/neck are kept so existing skinning/animation still apply;
# keyframe the vertebrae with phase lag for realistic spine motion.
bone('pelvis', (0, 0, 0.96), (0, 0, 1.04))
bone('sacrum', (0, 0, 1.04), (0, 0, 1.10), 'pelvis')
bone('L3',     (0, 0, 1.10), (0, 0, 1.16), 'sacrum')
bone('L1',     (0, 0, 1.16), (0, 0, 1.22), 'L3')
bone('spine',  (0, 0, 1.22), (0, 0, 1.34), 'L1')
bone('T8',     (0, 0, 1.34), (0, 0, 1.42), 'spine')
bone('chest',  (0, 0, 1.42), (0, 0, 1.50), 'T8')
bone('C5',     (0, -0.002, 1.50), (0, -0.004, 1.55), 'chest')
bone('neck',   (0, -0.004, 1.55), (0, -0.005, 1.60), 'C5')
bone('head',   (0, -0.005, 1.60), (0, -0.01, 1.76), 'neck')
bone('jaw',    (0, -0.015, 1.600), (0, -0.075, 1.545), 'head')
for side, s in (('L', -1), ('R', 1)):
    bone(f'eye{side}',  (s * 0.037, -0.088, 1.672), (s * 0.037, -0.108, 1.672), 'head')
    bone(f'lid{side}',  (s * 0.037, -0.094, 1.687), (s * 0.037, -0.106, 1.671), 'head')
    bone(f'clavicle{side}', (0, -0.085, 1.478), (s * 0.165, -0.055, 1.462), 'chest')
    bone(f'upperarm{side}', (s * 0.205, 0, 1.462), (s * 0.295, -0.008, 1.165), 'chest')
    bone(f'forearm{side}',  (s * 0.295, -0.008, 1.165), (s * 0.335, -0.020, 0.895), f'upperarm{side}')
    bone(f'hand{side}',     (s * 0.335, -0.020, 0.895), (s * 0.345, -0.024, 0.760), f'forearm{side}')
    bone(f'thigh{side}', (s * 0.098, 0, 0.955), (s * 0.108, -0.004, 0.525), 'pelvis')
    bone(f'shin{side}',  (s * 0.108, -0.004, 0.525), (s * 0.112, 0.002, 0.100), f'thigh{side}')
    bone(f'foot{side}',  (s * 0.112, 0.002, 0.100), (s * 0.114, -0.160, 0.055), f'shin{side}')
    bone(f'toe{side}',   (s * 0.114, -0.160, 0.055), (s * 0.114, -0.225, 0.045), f'foot{side}')

# finger chains: knuckle rows along the palm (y spread), curling to -Y tips
FINGERS = []
for side, s in (('L', -1), ('R', 1)):
    wx, wy = s * 0.343, -0.022
    specs = [(-0.034, 0.068, 'index'), (-0.011, 0.078, 'middle'),
             (0.012, 0.071, 'ring'), (0.033, 0.055, 'pinky')]
    for dy, ln, fname in specs:
        pts = [(wx, wy + dy, 0.752), (wx, wy + dy - 0.004, 0.752 - ln * 0.38),
               (wx, wy + dy - 0.011, 0.752 - ln * 0.72), (wx, wy + dy - 0.020, 0.752 - ln)]
        FINGERS.append((f'{fname}{side}', pts))
        prev = f'hand{side}'
        for j in range(3):
            nm = f'{fname}{side}.{j+1}'
            bone(nm, pts[j], pts[j + 1], prev)
            prev = nm
    tpts = [(s * 0.352, wy - 0.038, 0.828), (s * 0.358, wy - 0.052, 0.782),
            (s * 0.360, wy - 0.058, 0.738)]
    FINGERS.append((f'thumb{side}', tpts))
    bone(f'thumb{side}.1', tpts[0], tpts[1], f'hand{side}')
    bone(f'thumb{side}.2', tpts[1], tpts[2], f'thumb{side}.1')

# ---------------------------------------------------------------- body meshes
def interp_sections(pts, radii, per=3):
    """Subdivide loft sections so gaussian features land on rings."""
    op, orr = [], []
    for i in range(len(pts) - 1):
        for j in range(per):
            t = j / per
            op.append(tuple(pts[i][k] + (pts[i + 1][k] - pts[i][k]) * t for k in range(3)))
            orr.append(tuple(radii[i][k] + (radii[i + 1][k] - radii[i][k]) * t for k in range(2)))
    op.append(pts[-1]); orr.append(radii[-1])
    return op, orr

body = Builder()
# torso: pelvis (tapered briefs bottom) -> waist -> chest -> shoulders -> neck
torso_pts = [(0, 0.007, 0.675), (0, 0.006, 0.715), (0, 0.005, 0.795), (0, 0.004, 0.86), (0, 0.002, 0.96), (0, 0.0, 1.05),
             (0, -0.002, 1.16), (0, -0.004, 1.27), (0, -0.006, 1.38), (0, -0.006, 1.465),
             (0, -0.004, 1.53), (0, -0.004, 1.56), (0, -0.003, 1.585)]
torso_r = [(0.082, 0.060), (0.086, 0.066), (0.122, 0.090), (0.150, 0.108), (0.162, 0.112), (0.148, 0.104),
           (0.152, 0.106), (0.168, 0.110), (0.178, 0.114), (0.186, 0.106),
           (0.118, 0.082), (0.085, 0.062), (0.056, 0.052)]
torso_pts, torso_r = interp_sections(torso_pts, torso_r, 6)
body.tube(torso_pts, torso_r, sides=40)
# head: chin -> crown, centre slightly forward
head_pts = [(0, -0.006, 1.545), (0, -0.008, 1.575), (0, -0.009, 1.605), (0, -0.010, 1.635),
            (0, -0.010, 1.665), (0, -0.009, 1.695), (0, -0.007, 1.725), (0, -0.005, 1.755),
            (0, -0.004, 1.782)]
head_r = [(0.038, 0.036), (0.062, 0.060), (0.078, 0.080), (0.086, 0.092),
          (0.091, 0.097), (0.093, 0.099), (0.090, 0.096), (0.072, 0.080), (0.010, 0.010)]
head_pts, head_r = interp_sections(head_pts, head_r, 6)
body.tube(head_pts, head_r, sides=40)
# ears: flattened spheres merged in, mostly embedded
for s in (-1, 1):
    body.sphere((s * 0.089, -0.004, 1.662), (0.010, 0.020, 0.034), lat=8, lon=12)
    _helix = [(s * 0.098, -0.004 + 0.021 * math.cos(a), 1.662 + 0.030 * math.sin(a))
              for a in (-1.2 + i * (3.6 / 8) for i in range(9))]
    body.tube(_helix, [(0.0032, 0.0032)] * len(_helix), sides=6, cap=False)   # ear helix rim
# --- connective blend volumes: one fused body, no detached parts ---
# shoulder/hip/neck blend masses so limbs grow out of the torso, plus
# clavicle and sternocleidomastoid ridges merged into the same mesh.
for _s in (-1, 1):
    body.sphere((_s * 0.140, -0.005, 1.355), (0.040, 0.052, 0.070), lat=10, lon=14)   # armpit fill
    body.sphere((_s * 0.075, 0.025, 1.475), (0.085, 0.055, 0.060), lat=10, lon=14)    # trapezius
    body.tube([(0, -0.098, 1.478), (_s * 0.085, -0.085, 1.472), (_s * 0.165, -0.055, 1.462)],
              [(0.007, 0.007)] * 3, sides=8)                                          # clavicle
    body.tube([(_s * 0.038, 0.012, 1.615), (_s * 0.030, -0.020, 1.555), (_s * 0.018, -0.062, 1.495)],
              [(0.0085, 0.0085)] * 3, sides=8)                                        # sternocleidomastoid
body.sphere((0, -0.012, 1.565), (0.060, 0.058, 0.075), lat=10, lon=14)                 # jaw-neck blend

# facial + torso displacement (gaussians, front is -Y)
for v in body.verts:
    if v.z > 1.42:  # head
        front = clamp01(-v.y / 0.055)
        if front > 0:
            d = (gauss(v, 0, 1.712, 0.013, 0.022) * 0.004      # brow ridge centre
                 + gauss(v, 0, 1.648, 0.0105, 0.014) * 0.026   # nose tip
                 + gauss(v, 0, 1.685, 0.012, 0.020) * 0.012    # nose bridge
                 + gauss(v, 0, 1.600, 0.019, 0.006) * 0.0045   # upper lip
                 + gauss(v, 0, 1.552, 0.016, 0.010) * 0.004    # chin
                 - gauss(v, 0.037, 1.672, 0.017, 0.010) * 0.0055
                 - gauss(v, -0.037, 1.672, 0.017, 0.010) * 0.0055  # eye sockets
                 + gauss(v, 0.046, 1.625, 0.020, 0.016) * 0.0035
                 + gauss(v, -0.046, 1.625, 0.020, 0.016) * 0.0035  # cheeks
                 + gauss(v, 0.011, 1.628, 0.007, 0.008) * 0.006
                 + gauss(v, -0.011, 1.628, 0.007, 0.008) * 0.006   # nostril wings
                 - gauss(v, 0.028, 1.620, 0.006, 0.020) * 0.0035
                 - gauss(v, -0.028, 1.620, 0.006, 0.020) * 0.0035  # nasolabial folds
                 + gauss(v, 0, 1.618, 0.004, 0.008) * 0.002         # philtrum
                 + gauss(v, 0, 1.583, 0.016, 0.006) * 0.004         # lower lip
                 - gauss(v, 0, 1.568, 0.014, 0.004) * 0.003         # chin crease
                 + gauss(v, 0.037, 1.692, 0.016, 0.010) * 0.0035
                 + gauss(v, -0.037, 1.692, 0.016, 0.010) * 0.0035   # brow ridges
                 + gauss(v, 0, 1.575, 0.010, 0.012) * 0.004)        # Adam's apple
            v.y -= d * front
    else:  # torso shaping
        front = clamp01(-v.y / 0.06)
        back = clamp01(v.y / 0.06)
        if front > 0:
            d = (gauss(v, 0.072, 1.385, 0.055, 0.045) * 0.0040
                 + gauss(v, -0.072, 1.385, 0.055, 0.045) * 0.0040   # pectorals (under shirt)
                 + gauss(v, 0.046, 1.225, 0.028, 0.050) * 0.0032
                 + gauss(v, -0.046, 1.225, 0.028, 0.050) * 0.0032   # abdominals
                 - gauss(v, 0, 1.360, 0.012, 0.060) * 0.0025)      # sternum groove
            v.y -= d * front
        if back > 0:
            d = (gauss(v, 0.058, 1.015, 0.052, 0.045) * 0.009
                 + gauss(v, -0.058, 1.015, 0.052, 0.045) * 0.009    # glutes
                 + gauss(v, 0.100, 1.280, 0.055, 0.085) * 0.005
                 + gauss(v, -0.100, 1.280, 0.055, 0.085) * 0.005)   # latissimus wings
            v.y += d * back

def side_from(body_builder, name, fn):
    """Build right side (+X) via fn(builder), mirror for left via caller."""
    pass

def closest_on_polyline(p, pts):
    best, bd = None, 1e18
    for i in range(len(pts) - 1):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        ab = b - a
        t = clamp01((p - a).dot(ab) / ab.length_squared) if ab.length_squared > 0 else 0.0
        q = a + ab * t
        d = (p - q).length
        if d < bd: bd, best = d, q
    return best

def muscle_bulges(b, axis_pts, specs):
    """Push verts radially out where a muscle direction faces the spec dir."""
    for i in range(len(b.verts)):
        v = b.verts[i]
        axis = closest_on_polyline(v, axis_pts)
        radial = v - axis
        if radial.length < 1e-4: continue
        radial.normalize()
        disp = Vector((0, 0, 0))
        for cz, dv, amp, wz in specs:
            w = math.exp(-(((v.z - cz) / wz) ** 2)) * max(0.0, radial.dot(dv)) ** 2 * amp
            disp += radial * w
        b.verts[i] = v + disp

def build_arm(s):
    b = Builder()
    sh = Vector((s * 0.205, 0, 1.462)); el = Vector((s * 0.295, -0.008, 1.165)); wr = Vector((s * 0.335, -0.020, 0.895))
    inset = Vector((s * 0.165, 0, 1.472))
    pts = [inset, sh, sh.lerp(el, 0.18), sh.lerp(el, 0.40), sh.lerp(el, 0.65), el,
           el.lerp(wr, 0.22), el.lerp(wr, 0.55), wr]
    radii = [(0.048, 0.048), (0.054, 0.052), (0.061, 0.059), (0.052, 0.050), (0.043, 0.042),
             (0.034, 0.033), (0.043, 0.042), (0.033, 0.032), (0.023, 0.022)]
    b.tube(pts, radii, sides=28)
    b.sphere(tuple(el), (0.0345, 0.0345, 0.036), lat=10, lon=14)   # elbow blend
    b.sphere(tuple(wr), (0.021, 0.030, 0.026), lat=8, lon=12)   # wrist blend
    muscle_bulges(b, [sh, el, wr], [
        (1.44, Vector((s, 0, 0.35)).normalized(), 0.0012, 0.05),   # deltoid head (under sleeve)
        (1.33, Vector((0, -1, 0)), 0.0015, 0.07),                  # biceps belly (under sleeve)
        (1.34, Vector((0, 1, 0)), 0.005, 0.07),                    # triceps mass
        (1.08, Vector((0, -1, 0)), 0.004, 0.055),                  # forearm flexors
    ])
    return b

def build_leg(s):
    b = Builder()
    hip = Vector((s * 0.098, 0, 0.955)); kn = Vector((s * 0.108, -0.004, 0.525)); an = Vector((s * 0.112, 0.002, 0.100))
    pts = [hip, hip.lerp(kn, 0.18), hip.lerp(kn, 0.42), hip.lerp(kn, 0.70), kn,
           kn.lerp(an, 0.28), kn.lerp(an, 0.62), kn.lerp(an, 0.85), an]
    radii = [(0.086, 0.088), (0.089, 0.090), (0.078, 0.080), (0.060, 0.062), (0.047, 0.048),
             (0.054, 0.055), (0.044, 0.045), (0.035, 0.036), (0.031, 0.032)]
    b.tube(pts, radii, sides=28)
    b.sphere(tuple(kn), (0.048, 0.050, 0.052), lat=10, lon=14)   # knee blend
    b.sphere(tuple(an), (0.034, 0.036, 0.040), lat=8, lon=12)   # ankle blend
    muscle_bulges(b, [hip, kn, an], [
        (0.79, Vector((0, -1, 0)), 0.004, 0.09),                        # quadriceps front (under shorts)
        (0.82, Vector((s * 0.8, -0.3, 0)).normalized(), 0.005, 0.09),   # vastus lateralis sweep
        (0.40, Vector((0, 1, 0)), 0.008, 0.07),                        # calf mass (back)
        (0.42, Vector((s * 0.5, 1, 0)).normalized(), 0.005, 0.05),     # gastrocnemius head
    ])
    return b

def build_foot(s):
    b = Builder()
    ax = s * 0.112
    b.tube([(ax, 0.035, 0.108), (ax, -0.02, 0.066), (ax, -0.10, 0.048), (ax, -0.175, 0.038)],
           [(0.034, 0.036), (0.032, 0.044), (0.026, 0.042), (0.018, 0.038)], sides=16,
           hint=Vector((1, 0, 0)))
    b.sphere((ax, 0.008, 0.102), (0.037, 0.040, 0.044), lat=8, lon=12)   # ankle blend
    b.tube([(ax, 0.008, 0.142), (ax, 0.004, 0.108)],
           [(0.041, 0.043), (0.038, 0.040)], sides=16)                    # shoe collar
    return b

def build_hand(s):
    b = Builder()
    wx, wy = s * 0.343, -0.022
    b.sphere((wx, wy, 0.898), (0.020, 0.031, 0.026), lat=8, lon=12)   # wrist blend
    b.tube([(wx, wy, 0.885), (wx, wy, 0.905), (wx + s * 0.004, wy, 0.830), (wx + s * 0.006, wy, 0.760)],
           [(0.018, 0.027), (0.019, 0.040), (0.018, 0.044), (0.017, 0.042)], sides=20)
    for fname, pts in FINGERS:
        if not fname.endswith('R' if s > 0 else 'L'): continue
        if 'thumb' in fname:
            radii = [(0.013, 0.013), (0.0115, 0.0115), (0.009, 0.009)]
            b.sphere(tuple(pts[0]), (0.017, 0.017, 0.017), lat=8, lon=12)  # thenar mound
        else:
            radii = [(0.0115, 0.0115), (0.0105, 0.0105), (0.0095, 0.0095), (0.007, 0.007)]
            b.sphere(tuple(pts[0]), (0.0115, 0.0115, 0.0115), lat=6, lon=10)  # knuckle
        b.tube(pts, radii, sides=14)
    return b

objects = {}
# fuse arms, hands and legs into the one connected body mesh
for s in (1, -1):
    body.add(build_arm(s))
    body.add(build_hand(s))
    body.add(build_leg(s))
objects['Body'] = body.build('Body', SKIN)
for s, tag in ((1, 'R'), (-1, 'L')):
    objects[f'Foot{tag}'] = build_foot(s).build(f'Foot{tag}', SHOE)
    sole = Builder()
    ax = s * 0.112
    sole.tube([(ax, 0.035, 0.016), (ax, -0.04, 0.013), (ax, -0.130, 0.011)],
              [(0.014, 0.040), (0.009, 0.043), (0.007, 0.039)], sides=16, hint=Vector((1, 0, 0)))
    objects[f'Sole{tag}'] = sole.build(f'Sole{tag}', BLACKF)

# outfit matching the reference photo: graphic tee, short sleeves, black
# shorts (covers the pelvis taper), hair cap, white sneakers (feet above)
shirt_b = Builder()
sel = [(p, r) for p, r in zip(torso_pts, torso_r) if 0.97 <= p[2] <= 1.555]
shirt_b.tube([p for p, _ in sel], [(r[0] + 0.013, r[1] + 0.013) for _, r in sel], sides=40)
for _i in range(len(shirt_b.verts)):   # soft vertical folds gathering at the hem
    _v = shirt_b.verts[_i]
    if _v.z < 1.10:
        _ang = math.atan2(_v.y, _v.x)
        _w = 0.0028 * (1.10 - _v.z) / 0.13 * math.sin(_ang * 16 + _v.z * 40)
        _r = math.hypot(_v.x, _v.y) or 1e-5
        shirt_b.verts[_i] = Vector((_v.x + _v.x / _r * _w, _v.y + _v.y / _r * _w, _v.z))
objects['Shirt'] = shirt_b.build('Shirt', SHIRT)
for s, tag in ((1, 'R'), (-1, 'L')):
    sb = Builder()
    sh = Vector((s * 0.205, 0, 1.462)); el = Vector((s * 0.295, -0.008, 1.165))
    inset = Vector((s * 0.165, 0, 1.472))
    sb.tube([inset, sh, sh.lerp(el, 0.18), sh.lerp(el, 0.40), sh.lerp(el, 0.48)],
            [(0.060, 0.060), (0.066, 0.064), (0.073, 0.071), (0.064, 0.062), (0.061, 0.059)], sides=24)
    objects[f'Sleeve{tag}'] = sb.build(f'Sleeve{tag}', BLACKF)
shorts_b = Builder()
sel2 = [(p, r) for p, r in zip(torso_pts, torso_r) if p[2] <= 1.005]
shorts_b.tube([p for p, _ in sel2], [(r[0] + 0.009, r[1] + 0.009) for _, r in sel2], sides=40)
objects['Shorts'] = shorts_b.build('Shorts', BLACKF)
for s, tag in ((1, 'R'), (-1, 'L')):
    lb = Builder()
    hip = Vector((s * 0.098, 0, 0.955)); kn = Vector((s * 0.108, -0.004, 0.525))
    lb.tube([hip, hip.lerp(kn, 0.35), hip.lerp(kn, 0.55)],
            [(0.101, 0.103), (0.097, 0.099), (0.087, 0.089)], sides=28)
    objects[f'ShortLeg{tag}'] = lb.build(f'ShortLeg{tag}', BLACKF)
hair_b = Builder()
hsel = [(p, r) for p, r in zip(head_pts, head_r) if p[2] >= 1.635]
hair_b.tube([p for p, _ in hsel], [(r[0] + 0.009, r[1] + 0.009) for _, r in hsel], sides=40)
hair_b.filter_faces(lambda c: c.z > 1.695 or c.y > -0.020)
objects['Hair'] = hair_b.build('Hair', HAIR)

# eyes, lids, lips, teeth, tongue, cavity (separate small meshes)
for s, tag in ((1, 'R'), (-1, 'L')):
    e = Builder(); e.sphere((s * 0.037, -0.0895, 1.672), (0.0105, 0.0095, 0.0095), lat=10, lon=14)
    objects[f'Eye{tag}'] = e.build(f'Eye{tag}', WHITE)
    i = Builder(); i.sphere((s * 0.037, -0.1015, 1.672), (0.0058, 0.0035, 0.0058), lat=8, lon=12)
    objects[f'Iris{tag}'] = i.build(f'Iris{tag}', IRIS)
    p = Builder(); p.sphere((s * 0.037, -0.1045, 1.672), (0.0028, 0.0016, 0.0028), lat=6, lon=10)
    objects[f'Pupil{tag}'] = p.build(f'Pupil{tag}', PUPIL)
    lid = Builder(); lid.sphere((s * 0.037, -0.103, 1.672), (0.0155, 0.004, 0.0105), lat=8, lon=12)
    objects[f'Lid{tag}'] = lid.build(f'Eyelid{tag}', SKIN)
lip = Builder(); lip.sphere((0, -0.0935, 1.600), (0.016, 0.0032, 0.0045), lat=8, lon=14)
objects['UpperLip'] = lip.build('UpperLip', LIP)
lip2 = Builder(); lip2.sphere((0, -0.0895, 1.578), (0.0155, 0.0032, 0.0045), lat=8, lon=14)
objects['LowerLip'] = lip2.build('LowerLip', LIP)
th = Builder(); th.sphere((0, -0.088, 1.596), (0.012, 0.0028, 0.0035), lat=6, lon=12)
objects['UpperTeeth'] = th.build('UpperTeeth', TEETH)
th2 = Builder(); th2.sphere((0, -0.085, 1.583), (0.011, 0.0026, 0.0032), lat=6, lon=12)
objects['LowerTeeth'] = th2.build('LowerTeeth', TEETH)
tg = Builder(); tg.sphere((0, -0.082, 1.580), (0.011, 0.005, 0.004), lat=8, lon=12)
objects['Tongue'] = tg.build('Tongue', TONGUE)
cv = Builder(); cv.sphere((0, -0.0915, 1.590), (0.015, 0.0045, 0.007), lat=8, lon=12)
objects['MouthCavity'] = cv.build('MouthCavity', MOUTH)
for s, tag in ((1, 'R'), (-1, 'L')):
    nd = Builder(); nd.sphere((s * 0.009, -0.104, 1.630), (0.0035, 0.002, 0.002), lat=6, lon=10)
    objects[f'Nostril{tag}'] = nd.build(f'Nostril{tag}', MOUTH)

# ---------------------------------------------------------------- skeleton
# Anatomical bone geometry inside the body, skinned to the same armature
# so it follows every animation: skull + jaw, vertebra column with
# spinous processes, ribcage + sternum, scapulae, clavicles, humeri,
# radius+ulna pairs, carpals, metacarpals, finger phalanges, pelvis
# ring, femora, patellae, tibia+fibula pairs, tarsals, metatarsals and
# toe phalanges — the full human bone set, joint by joint.
skel = Builder()
def longbone(a, b, rm, re):
    a, b = Vector(a), Vector(b)
    skel.tube([a, a.lerp(b, 0.5), b], [(re, re), (rm, rm), (re, re)], sides=10)
    skel.sphere(tuple(a), (re * 1.25,) * 3, lat=6, lon=10)
    skel.sphere(tuple(b), (re * 1.25,) * 3, lat=6, lon=10)

# skull: cranium inside the head skin + mandible arc
skel.sphere((0, -0.004, 1.685), (0.078, 0.088, 0.096), lat=10, lon=16)
skel.tube([(-0.055, -0.020, 1.600), (-0.045, -0.048, 1.562), (0, -0.056, 1.552),
           (0.045, -0.048, 1.562), (0.055, -0.020, 1.600)],
          [(0.0075, 0.0075)] * 5, sides=8)
# vertebrae: bodies + spinous processes along the spine chain
for _z in (1.07, 1.13, 1.19, 1.28, 1.38, 1.46, 1.525, 1.575):
    skel.sphere((0, 0.005, _z), (0.027, 0.023, 0.015), lat=6, lon=10)
    skel.tube([(0, 0.020, _z), (0, 0.052, _z - 0.018)], [(0.006, 0.006)] * 2, sides=6)
# sternum + 7 rib pairs sweeping from spine to sternum
skel.sphere((0, -0.098, 1.345), (0.016, 0.007, 0.105), lat=8, lon=12)
for _i, _z0 in enumerate((1.48, 1.435, 1.39, 1.345, 1.30, 1.255, 1.21)):
    _rx = (0.125, 0.150, 0.165, 0.170, 0.165, 0.150, 0.130)[_i]
    _ry = 0.105 - 0.004 * abs(_i - 3)
    for _s in (-1, 1):
        _pts = []
        for _k in range(7):
            _a = math.radians(75 - _k * 25)
            _pts.append((_s * _rx * math.cos(_a), 0.005 + _ry * math.sin(_a), _z0 - 0.02 * _k / 6))
        skel.tube(_pts, [(0.0055, 0.0055)] * 7, sides=6, cap=False)
# scapulae + pelvis ring
for _s in (-1, 1):
    skel.sphere((_s * 0.088, 0.082, 1.42), (0.052, 0.010, 0.072), lat=8, lon=12)
    longbone((0, -0.085, 1.478), (_s * 0.165, -0.055, 1.462), 0.0055, 0.0075)   # clavicle
_ring = [(0.132 * math.cos(a), 0.095 * math.sin(a), 0.970) for a in [i * math.pi / 6 for i in range(12)]]
skel.tube(_ring + [_ring[0]], [(0.013, 0.013)] * 13, sides=8, cap=False)
for _s, _tag in ((1, 'R'), (-1, 'L')):
    _hd, _tl = BONES[f'upperarm{_tag}'][0], BONES[f'upperarm{_tag}'][1]
    longbone(_hd, _tl, 0.011, 0.017)                                            # humerus
    _fh, _ft = BONES[f'forearm{_tag}'][0], BONES[f'forearm{_tag}'][1]
    _axis = (_ft - _fh).normalized()
    _perp = _axis.cross(Vector((0, 1, 0)))
    if _perp.length < 0.1: _perp = _axis.cross(Vector((1, 0, 0)))
    _perp.normalize()
    for _off in (-0.009, 0.009):                                                # radius + ulna pair
        longbone(_fh + _perp * _off, _ft + _perp * _off, 0.006, 0.0095)
    _wh = BONES[f'hand{_tag}'][0]
    for _dx in (-0.012, 0.0, 0.012):                                            # carpals
        skel.sphere((_wh.x + _dx, _wh.y, _wh.z - 0.025), (0.0065,) * 3, lat=6, lon=8)
    longbone(_wh + Vector((0, -0.005, -0.03)), (_wh.x, _wh.y, 0.755), 0.007, 0.0095)  # metacarpals
    longbone(BONES[f'thigh{_tag}'][0], BONES[f'thigh{_tag}'][1], 0.013, 0.021)  # femur
    _kn = BONES[f'thigh{_tag}'][1]
    skel.sphere((_kn.x, _kn.y - 0.036, _kn.z), (0.020, 0.005, 0.024), lat=6, lon=10)  # patella
    longbone(BONES[f'shin{_tag}'][0], BONES[f'shin{_tag}'][1], 0.0115, 0.018)   # tibia
    longbone((_kn.x + _s * 0.020, _kn.y + 0.005, _kn.z - 0.010),
             (BONES[f'shin{_tag}'][1].x + _s * 0.014, 0.002, BONES[f'shin{_tag}'][1].z + 0.020),
             0.0045, 0.007)                                                     # fibula
    _ax = _s * 0.112
    for _dy, _dz in ((0.0, 0.085), (-0.012, 0.068), (0.010, 0.062)):            # tarsals
        skel.sphere((_ax + _dy * 0.4, _dy, _dz), (0.013, 0.015, 0.013), lat=6, lon=8)
    skel.tube([(_ax, 0.0, 0.070), (_ax, -0.10, 0.045), (_ax, -0.17, 0.035)],
              [(0.0065, 0.0065)] * 3, sides=8)                                  # metatarsals
    for _dx in (-0.024, -0.008, 0.008, 0.024):                                  # toe phalanges (inside shoe)
        longbone((_ax + _dx, -0.150, 0.036), (_ax + _dx * 1.1, -0.172, 0.032), 0.004, 0.005)
for _fname, _pts in FINGERS:                                                    # finger phalanges
    _r = (0.0055, 0.0075) if 'thumb' in _fname else (0.0042, 0.0060)
    for _j in range(len(_pts) - 1):
        longbone(_pts[_j], _pts[_j + 1], _r[0], _r[1])
objects['Skeleton'] = skel.build('Skeleton', BONE_M)

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new('Rig')
arm_ob = bpy.data.objects.new('Rig', arm_data)
collection.objects.link(arm_ob)
bpy.context.view_layer.objects.active = arm_ob
arm_ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name, (hd, tl, parent) in BONES.items():
    eb = arm_data.edit_bones.new(name)
    eb.head, eb.tail = hd, tl
    if parent and parent in BONES:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = (hd - arm_data.edit_bones[parent].tail).length < 0.02
bpy.ops.object.mode_set(mode='OBJECT')
arm_ob.show_in_front = True

def dist_to_segment(p, a, b):
    ab = b - a
    t = 0.0 if ab.length_squared < 1e-9 else max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length

def skin(obj, bone_names, radius=0.085, subdiv=0):
    groups = {n: obj.vertex_groups.new(name=n) for n in bone_names}
    for vi, v in enumerate(obj.data.vertices):
        p = v.co
        scored = []
        for n in bone_names:
            hd, tl, _ = BONES[n]
            d = dist_to_segment(p, hd, tl)
            w = max(0.0, 1.0 - d / radius) ** 2
            if w > 0: scored.append((w, n))
        if not scored:
            hd, tl, _ = BONES[min(bone_names, key=lambda n: dist_to_segment(p, BONES[n][0], BONES[n][1]))]
            scored = [(1.0, min(bone_names, key=lambda n: dist_to_segment(p, BONES[n][0], BONES[n][1])))]
        scored.sort(reverse=True)
        scored = scored[:3]
        tot = sum(w for w, _ in scored) or 1.0
        for w, n in scored:
            groups[n].add([vi], w / tot, 'REPLACE')
    if subdiv:
        sm = obj.modifiers.new('Subdivision', 'SUBSURF')
        sm.subdivision_type = 'CATMULL_CLARK'
        sm.levels = subdiv
        sm.render_levels = subdiv
    mod = obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_ob
    obj.parent = arm_ob
    return obj

finger_bones = [n for n in BONES if any(n.startswith(f) for f, _ in FINGERS)]
skin(objects['Body'], [n for n in BONES if not n.startswith('eye') and not n.startswith('lid')], 0.15, subdiv=2)
skin(objects['Skeleton'], [n for n in BONES if not n.startswith('eye') and not n.startswith('lid')], 0.08, subdiv=1)
for tag in ('R', 'L'):
    skin(objects[f'Foot{tag}'], [f'foot{tag}', f'toe{tag}', f'shin{tag}'], 0.10, subdiv=1)
    skin(objects[f'Sole{tag}'], [f'foot{tag}', f'toe{tag}'], 0.08, subdiv=1)
    skin(objects[f'Eye{tag}'], [f'eye{tag}'], 0.05)
    skin(objects[f'Iris{tag}'], [f'eye{tag}'], 0.05)
    skin(objects[f'Pupil{tag}'], [f'eye{tag}'], 0.05)
    # lids are skinned to their lid bones; rest pose is closed over the
    # eyeball and the blink animation rotates the bones open/closed.
    skin(objects[f'Lid{tag}'], [f'lid{tag}'], 0.05)
skin(objects['UpperLip'], ['head'], 0.05)
skin(objects['UpperTeeth'], ['head'], 0.05)
skin(objects['LowerLip'], ['jaw', 'head'], 0.06)
skin(objects['LowerTeeth'], ['jaw', 'head'], 0.06)
skin(objects['Tongue'], ['jaw', 'head'], 0.06)
skin(objects['MouthCavity'], ['jaw', 'head'], 0.06)
skin(objects['NostrilR'], ['head'], 0.04)
skin(objects['NostrilL'], ['head'], 0.04)
skin(objects['Shirt'], ['pelvis', 'sacrum', 'L3', 'L1', 'spine', 'T8', 'chest', 'C5', 'neck'], 0.16, subdiv=2)
skin(objects['Shorts'], ['pelvis', 'spine', 'thighR', 'thighL'], 0.16, subdiv=2)
skin(objects['Hair'], ['head', 'neck'], 0.07, subdiv=2)
for tag in ('R', 'L'):
    skin(objects[f'Sleeve{tag}'], [f'upperarm{tag}', f'clavicle{tag}', 'chest'], 0.10, subdiv=1)
    skin(objects[f'ShortLeg{tag}'], [f'thigh{tag}', 'pelvis'], 0.13, subdiv=1)

# ---------------------------------------------------------------- shape keys
body_ob = objects['Body']
basis = body_ob.shape_key_add(name='Basis')
breath = body_ob.shape_key_add(name='Breath')
for i, v in enumerate(body_ob.data.vertices):
    p = v.co
    if 1.10 < p.z < 1.52:
        belly = math.exp(-(((p.z - 1.36) / 0.16) ** 2))
        kb = breath.data[i]
        kb.co.x = p.x * (1.0 + 0.045 * belly)
        kb.co.y = p.y * (1.0 + 0.07 * belly) if abs(p.y) > 0.01 else p.y
mouth_kb = body_ob.shape_key_add(name='MouthOpen')
for i, v in enumerate(body_ob.data.vertices):
    p = v.co
    if p.z < 1.615 and p.y < -0.02 and abs(p.x) < 0.060:
        f = clamp01((1.615 - p.z) / 0.09)
        kb = mouth_kb.data[i]
        kb.co.z = p.z - 0.011 * f
        kb.co.y = p.y - 0.002 * f

# ---------------------------------------------------------------- animation
pb = arm_ob.pose.bones
def key_rot(name, frame, euler):
    b = pb[name]
    b.rotation_mode = 'XYZ'
    b.rotation_euler = euler
    b.keyframe_insert(data_path='rotation_euler', frame=frame)

# breathing shape key oscillation (4 s loop, ~15 breaths/min)
for f in range(1, 121, 5):
    breath.value = 0.5 + 0.5 * math.sin((f - 1) / 119 * math.pi * 8 - math.pi / 2)
    if f == 1: breath.value = 0.0
    breath.keyframe_insert(data_path='value', frame=f)
breath.value = 0.0
breath.keyframe_insert(data_path='value', frame=120)
# mouth open shape key follows jaw talk bursts
for f, v in ((1, 0.0), (25, 0.55), (35, 0.15), (55, 0.7), (70, 0.2), (95, 0.5), (120, 0.0)):
    mouth_kb.value = v
    mouth_kb.keyframe_insert(data_path='value', frame=f)
mouth_kb.value = 0.0
# jaw bone talk motion
for f, v in ((1, 0.0), (25, 0.20), (35, 0.05), (55, 0.24), (70, 0.07), (95, 0.18), (120, 0.0)):
    key_rot('jaw', f, (v, 0, 0))
# eyelid blinks via lid bone rotation: rest pose (0) is built closed over
# the eyeball; +1.09 rad on the bone X axis tucks it open under the brow.
for tag in ('L', 'R'):
    for f, opened in ((1, 1), (26, 1), (28, 0), (30, 1), (62, 1), (64, 0),
                      (66, 1), (98, 1), (100, 0), (102, 1), (105, 0), (107, 1), (120, 1)):
        key_rot(f'lid{tag}', f, (opened * 1.09, 0, 0))
# finger curls: idle flex wave
for name, _pts in FINGERS:
    base = name.split('.')[0]
    for j in (1, 2, 3):
        nm = f'{base}.{j}'
        if nm not in pb: continue
        for f, v in ((1, 0.05), (40, 0.30), (80, 0.10), (120, 0.05)):
            key_rot(nm, f, (v, 0, 0))
# head gentle sway + chest breath counter-rotation
for f, v in ((1, 0.0), (30, 0.05), (60, -0.04), (90, 0.03), (120, 0.0)):
    key_rot('head', f, (0, 0, v))
    key_rot('chest', f, (-v * 0.15, 0, 0))
# travelling spine wave down the vertebra chain: keyframe sacrum..neck
# with phase lag per vertebra for realistic bending later on.
for i, nm in enumerate(['sacrum', 'L3', 'L1', 'spine', 'T8', 'chest', 'C5', 'neck']):
    for f in range(1, 121, 15):
        key_rot(nm, f, (0.020 * math.sin((f - 1) / 119 * math.pi * 4 - i * 0.55), 0, 0))

# ---------------------------------------------------------------- cameras + render
def render(name, loc, look_at, lens=42):
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam = bpy.data.objects.new(name, cam_data)
    collection.objects.link(cam)
    cam.location = loc
    direction = Vector(look_at) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    for _eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            scene.render.engine = _eng
            break
        except Exception:
            pass
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 900, 1150
    scene.render.filepath = os.path.join(HERE, name + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)

# studio lighting for lit (EEVEE) renders: soft world ambient + key sun
_world = bpy.data.worlds.new('Studio')
scene.world = _world
_world.use_nodes = True
_bg = _world.node_tree.nodes['Background']
_bg.inputs[0].default_value = (0.82, 0.83, 0.85, 1.0)
_bg.inputs[1].default_value = 0.35
_sun_data = bpy.data.lights.new('Sun', 'SUN')
_sun_data.energy = 2.6
_sun_data.angle = 0.6
_sun = bpy.data.objects.new('Sun', _sun_data)
collection.objects.link(_sun)
_sun.rotation_euler = (math.radians(48), 0, math.radians(-32))
_fill_data = bpy.data.lights.new('Fill', 'AREA')
_fill_data.energy = 120
_fill_data.shape = 'DISK'
_fill_data.size = 3.0
_fill = bpy.data.objects.new('Fill', _fill_data)
collection.objects.link(_fill)
_fill.location = (-2.6, -3.0, 2.2)
_fill.rotation_euler = (Vector((0, 0, 1.0)) - _fill.location).to_track_quat('-Z', 'Y').to_euler()

scene.frame_set(8)
render('char-front', (0, -3.4, 1.15), (0, 0, 1.02))
render('char-threequarter', (1.9, -2.5, 1.45), (0, 0, 1.05))
# face close-up
cam_data = bpy.data.cameras.new('char-face')
cam_data.lens = 55
cam = bpy.data.objects.new('char-face', cam_data)
collection.objects.link(cam)
cam.location = (0.22, -0.62, 1.70)
cam.rotation_euler = (Vector((0, -0.03, 1.66)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam
scene.render.resolution_x, scene.render.resolution_y = 800, 800
scene.render.filepath = os.path.join(HERE, 'char-face.png')
bpy.ops.render.render(write_still=True)
print('rendered', scene.render.filepath)
# talk moment: jaw open frame 55 close-up
scene.frame_set(55)
cam.location = (0.16, -0.55, 1.66)
cam.rotation_euler = (Vector((0, -0.05, 1.62)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.render.filepath = os.path.join(HERE, 'char-talk.png')
bpy.ops.render.render(write_still=True)
print('rendered', scene.render.filepath)
# blink frame (lids keyframed closed at frame 28) + full-body talk frame 55
scene.frame_set(28)
scene.camera = bpy.data.objects['char-face']
scene.render.filepath = os.path.join(HERE, 'char-blink.png')
bpy.ops.render.render(write_still=True)
print('rendered', scene.render.filepath)
scene.frame_set(55)
scene.camera = bpy.data.objects['char-front']
scene.render.resolution_x, scene.render.resolution_y = 900, 1150
scene.render.filepath = os.path.join(HERE, 'char-talk-full.png')
bpy.ops.render.render(write_still=True)
print('rendered', scene.render.filepath)

# arm/shoulder connection close-up at rest frame
scene.frame_set(8)
render('char-arm', (0.95, -0.55, 1.30), (0.26, 0, 1.16), lens=50)

# skeleton X-ray render: everything else hidden, bone layer only
scene.frame_set(8)
for _ob in list(collection.objects):
    _ob.hide_render = _ob.name != 'Skeleton'
render('char-skeleton', (0, -3.4, 1.15), (0, 0, 1.02))
for _ob in list(collection.objects):
    _ob.hide_render = False

# ---------------------------------------------------------------- save + export
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print('saved', OUT_BLEND)
try:
    bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB',
                              export_animations=True, export_apply=False)
    print('exported', OUT_GLB)
except Exception as e:
    print('GLB EXPORT FAILED:', e)
_dg = bpy.context.evaluated_depsgraph_get()
_tris = sum(len(o.evaluated_get(_dg).data.polygons) * 2 for o in bpy.data.objects if o.type == 'MESH')
print('RENDER TRIANGLES approx:', _tris)
print('BUILD DONE verts:', sum(len(o.data.vertices) for o in objects.values() if o.type == 'MESH'),
      'bones:', len(arm_data.bones))
