import * as T from 'three'
import type { Game } from '../sim/game'
import { PI } from '../core/math'
import { gasPlans, homePlans, gunPlans, dominosPlan, depotPlan } from '../world/pois'
import type { GasPlan, HousePlan, StorefrontPlan } from '../world/pois'
import { Batch, canvasTexture } from './mesh'
import type { Materials } from './materials'

/** Static architecture for the street-economy POIs: four fuel stations with
 * shops, canopies, pumps and price totems; eight houses with porches, roofs
 * and front doors; two gun stores and the Domino's / sanitation depot job
 * storefronts. Every piece is positioned from the plans resolved on reserved
 * lots by world/pois.ts, so the geometry sits on the same ground, solids and
 * door prompts the simulation uses. */
function signPlane(text: string, sub: string, w: number, h: number, bg = '#20242c', fg = '#ffb35c', subFg = '#dfe8f0') {
  const tex = canvasTexture(640, Math.max(96, Math.round(640 * h / w)), (c, cw, ch) => {
    c.fillStyle = bg; c.fillRect(0, 0, cw, ch)
    c.strokeStyle = 'rgba(255,255,255,.16)'; c.lineWidth = Math.max(3, ch * .03)
    c.strokeRect(c.lineWidth, c.lineWidth, cw - c.lineWidth * 2, ch - c.lineWidth * 2)
    c.textAlign = 'center'
    c.fillStyle = fg; c.font = `900 ${Math.round(ch * (sub ? .41 : .5))}px Arial`
    c.fillText(text, cw / 2, ch * (sub ? .46 : .64), cw * .9)
    if (sub) {
      c.fillStyle = subFg; c.font = `700 ${Math.round(ch * .215)}px Arial`
      c.fillText(sub, cw / 2, ch * .82, cw * .88)
    }
  })
  return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, toneMapped: false, side: T.DoubleSide }))
}

const _ea = new T.Vector3(), _eb = new T.Vector3(), _en = new T.Vector3()
function tri(b: Batch, a: [number, number, number], p: [number, number, number], q: [number, number, number], color: number) {
  const i = b.count
  _ea.set(p[0] - a[0], p[1] - a[1], p[2] - a[2])
  _eb.set(q[0] - a[0], q[1] - a[1], q[2] - a[2])
  _en.crossVectors(_ea, _eb).normalize()
  b.vertex(a[0], a[1], a[2], _en.x, _en.y, _en.z, color)
  b.vertex(p[0], p[1], p[2], _en.x, _en.y, _en.z, color)
  b.vertex(q[0], q[1], q[2], _en.x, _en.y, _en.z, color)
  b.idx.push(i, i + 1, i + 2)
}

/** Facade panel facing +/-X. `yaw` = face*PI/2; panel width runs along world Z. */
function fpanel(b: Batch, x: number, y: number, z: number, yaw: number, w: number, h: number, color: number) {
  b.frame(x, y, z, yaw); b.panel(0, 0, 0, w, h, color); b.frame()
}

const GAS_STYLE: Record<string, { primary: number; accent: number; trim: number; bg: string; fg: string }> = {
  'east-bank-fuel': { primary: 0x0e5a4e, accent: 0xf2a13a, trim: 0xe8e2d8, bg: '#0a3f3a', fg: '#ffb347' },
  'palmera-fuel': { primary: 0x7a2430, accent: 0xf3e2c8, trim: 0xf0e7d8, bg: '#5e1a24', fg: '#ffe9c4' },
  'westside-fuel': { primary: 0x1c3d5c, accent: 0x8fd8ff, trim: 0xe2e6ea, bg: '#12293e', fg: '#8fd8ff' },
  'porto-fuel': { primary: 0x2f5a3c, accent: 0xe8c05a, trim: 0xe8e5d8, bg: '#1f3f2a', fg: '#f2d58f' },
}

function houseRoof(solid: Batch, plan: HousePlan) {
  const { centerX: cx, centerZ: cz, y, hw, hd, wallH, roofColor, wallColor } = plan
  const eave = y + wallH
  const halfX = hw / 2 + .42, halfZ = hd / 2 + .28
  const ridgeY = eave + (plan.floors === 2 ? 1.35 : 1.65)
  const z0 = cz - halfZ, z1 = cz + halfZ
  const eL = cx - halfX, eR = cx + halfX
  // Two pitched roof planes (normals up/outward) and the two gable ends.
  solid.quad([cx, ridgeY, z0], [cx, ridgeY, z1], [eR, eave, z1], [eR, eave, z0], roofColor)
  solid.quad([cx, ridgeY, z1], [cx, ridgeY, z0], [eL, eave, z0], [eL, eave, z1], roofColor)
  tri(solid, [eR, eave, z0], [eL, eave, z0], [cx, ridgeY, z0], wallColor)
  tri(solid, [eL, eave, z1], [eR, eave, z1], [cx, ridgeY, z1], wallColor)
  // Ridge cap and eave fascias give the roof a readable edge from the street.
  solid.box(cx, ridgeY + .05, cz, .18, .12, halfZ * 2 + .08, roofColor)
  solid.box(eL, eave + .06, cz, .14, .16, halfZ * 2, 0xf1ece0)
  solid.box(eR, eave + .06, cz, .14, .16, halfZ * 2, 0xf1ece0)
}

function buildGas(solid: Batch, glass: Batch, metal: Batch, signs: T.Object3D, plan: GasPlan) {
  const st = GAS_STYLE[plan.key] ?? GAS_STYLE['east-bank-fuel']
  const lotZ = plan.lot.z
  const face = plan.face, y = plan.y
  const yaw = face * PI / 2
  const fz = lotZ
  // ---- convenience store / fuel shop ----
  solid.box(plan.shopX, y + 2.6, fz, plan.shopW, 5.2, plan.shopD, 0xd8d2c2)
  solid.box(plan.shopX, y - 1.1, fz, plan.shopW + .18, 2.3, plan.shopD + .18, 0x8f8a80)
  solid.box(plan.shopX, y + 5.32, fz, plan.shopW + .7, .26, plan.shopD + .7, st.primary)
  solid.box(plan.shopX, y + 5.58, fz, plan.shopW + .2, .2, plan.shopD + .2, st.trim)
  // Fascia brand band + storefront glazing.
  fpanel(glass, plan.shopFrontX + face * .035, y + 1.75, fz, yaw, plan.shopD * .70, 2.65, 0x263740)
  solid.box(plan.shopFrontX - face * .02, y + 4.86, fz, .16, .46, plan.shopD * .94, st.primary)
  solid.box(plan.shopFrontX + face * .03, y + 3.22, fz, .36, .14, plan.shopD * .80, st.accent)
  // Door in the middle of the glazing.
  solid.box(plan.shopFrontX + face * .085, y + 1.22, fz, .10, 2.36, 1.38, 0x1b2b33)
  metal.box(plan.shopFrontX + face * .15, y + 1.16, fz + .45, .05, .62, .06, 0xcfd6da)
  metal.box(plan.shopFrontX + face * .15, y + 1.16, fz - .45, .05, .62, .06, 0xcfd6da)
  // Mullions across the storefront.
  for (let i = -3; i <= 3; i++) if (i !== 0) {
    metal.box(plan.shopFrontX + face * .10, y + 1.75, fz + i * plan.shopD * .09, .09, 2.65, .08, 0x8f979c)
  }
  // Two small windows on the shop's street end wall are not needed; the front
  // glazing and fascia sign carry the storefront.
  const shopSign = signPlane(plan.name.toUpperCase(), 'FUEL · MART · SLUSHY', Math.min(plan.shopD * .62, 10.5), 1.08, st.bg, st.fg)
  shopSign.position.set(plan.shopFrontX + face * .17, y + 4.14, fz)
  shopSign.rotation.y = yaw
  signs.add(shopSign)

  // ---- canopy over the pump islands ----
  const canW = plan.canopyHalf * 2 + .5, canD = plan.canopyLen + 1.0
  solid.box(plan.canopyX, y + 4.64, fz, canW, .26, canD, st.trim)
  solid.box(plan.canopyX, y + 4.40, fz, canW + .16, .22, canD + .16, st.accent)
  // Pale soffit recessed inside the accent fascia, with strip lights below it.
  solid.box(plan.canopyX, y + 4.285, fz, canW - .56, .035, canD - .56, 0xe9e4d8)
  for (const dz of plan.pumpZ) {
    solid.box(plan.canopyX, y + 4.255, fz + dz, 1.05, .04, 1.55, 0xfff4d8)
  }
  // Columns (matching the sim bollards).
  for (const cz of plan.colZ) for (const cx of plan.colX) {
    const z = fz + cz
    metal.tube([cx, y, z], [cx, y + 4.5, z], .085, 0x8a929c, 8)
    metal.box(cx, y + .09, z, .32, .18, .32, 0x6f777e)
  }
  // Pump islands: kerbed base, two-sided dispenser bodies, screens and hoses.
  for (const dz of plan.pumpZ) {
    const z = fz + dz
    solid.box(plan.canopyX, y + .08, z, 1.75, .16, 2.25, 0xb9b3a6)
    solid.box(plan.canopyX, y + .86, z, .74, 1.40, .96, st.primary)
    solid.box(plan.canopyX, y + 1.58, z, .84, .16, 1.08, st.trim)
    solid.box(plan.canopyX, y + 1.03, z, .78, .06, 1.02, st.accent)
    for (const s of [-1, 1]) {
      const sx = plan.canopyX + s * .385
      solid.box(sx, y + 1.26, z, .025, .36, .58, 0x141b21)
      metal.tube([sx, y + 1.04, z + .30], [sx + s * .18, y + .58, z + .36], .028, 0x191b1f, 6)
      metal.tube([sx + s * .18, y + .58, z + .36], [sx + s * .10, y + .22, z + .22], .028, 0x191b1f, 6)
    }
  }

  // ---- price totem near the kerb ----
  metal.tube([plan.totemX, y, plan.totemZ], [plan.totemX, y + 3.35, plan.totemZ], .075, 0x8a929c, 8)
  solid.box(plan.totemX, y + 3.12, plan.totemZ, .20, 1.18, 1.48, 0x17242e)
  const totemFront = signPlane('$4.20', 'PER GALLON', 1.42, 1.02, '#17242e', '#8fd8ff')
  totemFront.position.set(plan.totemX + .106, y + 3.12, plan.totemZ); totemFront.rotation.y = PI / 2
  const totemBack = signPlane('$4.20', 'PER GALLON', 1.42, 1.02, '#17242e', '#8fd8ff')
  totemBack.position.set(plan.totemX - .106, y + 3.12, plan.totemZ); totemBack.rotation.y = -PI / 2
  signs.add(totemFront, totemBack)
}

function buildHome(solid: Batch, glass: Batch, detail: Batch, metal: Batch, concrete: Batch, signs: T.Object3D, plan: HousePlan) {
  const { face, y, fx, centerX: cx, centerZ: cz, hw, hd, wallH, trimColor, wallColor, roofColor } = plan
  const yaw = face * PI / 2
  // Plinth / foundation, walls and roof.
  solid.box(cx, y - 1.15, cz, hw + .16, 2.4, hd + .16, 0x8e897e)
  solid.box(cx, y + wallH / 2, cz, hw, wallH, hd, wallColor)
  solid.box(cx, y + wallH - .02, cz, hw + .10, .26, hd + .10, trimColor)
  if (plan.floors === 2) solid.box(cx, y + 3.02, cz, hw + .12, .20, hd + .12, trimColor)
  houseRoof(solid, plan)

  // ---- front porch: slab, step, posts and roof ----
  const porchX = fx + face * (plan.porchLen * .5 + .04)
  solid.box(porchX, y - .02, cz, plan.porchLen + .32, .30, plan.porchW + .36, 0xb9b3a6)
  solid.box(fx + face * (plan.porchLen + .32), y - .12, cz, .48, .24, plan.porchW * .55, 0xa7a195)
  const postX = fx + face * (plan.porchLen - .15)
  for (const s of [-1, 1]) {
    const pz = cz + s * (plan.porchW / 2 - .14)
    detail.box(postX, y + 1.27, pz, .15, 2.55, .15, 0xf4efe4)
    solid.box(postX, y + .11, pz, .22, .22, .22, trimColor)
  }
  solid.box(fx + face * (plan.porchLen * .5 + .10), y + 2.64, cz, plan.porchLen + .42, .16, plan.porchW + .42, roofColor)
  solid.box(postX + face * .02, y + 2.52, cz, .12, .18, plan.porchW + .32, 0xf1ece0)
  // Porch ceiling boards (dark warm timber underside look).
  concrete.box(fx + face * (plan.porchLen * .5 + .08), y + 2.55, cz, plan.porchLen + .18, .03, plan.porchW + .18, 0xe6dfd0)

  // ---- front door and frame ----
  const dx = fx + face * .055
  detail.box(dx, y + 1.16, cz, .10, 2.22, 1.08, trimColor)
  solid.box(dx + face * .035, y + 1.12, cz, .08, 2.06, .92, 0x3c2e22)
  metal.sphere(fx + face * .16, y + 1.06, cz + .34, .045, .045, .045, 0xd8b56a, 8)
  // A little porch lantern beside the door.
  metal.box(fx + face * .12, y + 2.02, cz + .78, .12, .20, .12, 0x2c3034)
  metal.sphere(fx + face * .12, y + 1.98, cz + .78, .055, .07, .055, 0xffe6a8, 8)

  // ---- windows: ground-floor pair and upper-floor pair for two storeys ----
  const winZ = hd * .30
  const winW = Math.min(1.65, hd * .16)
  const pane = (z: number, yy: number, hh: number) => {
    fpanel(glass, fx + face * .045, yy, z, yaw, winW, hh, 0x2b3f49)
    // Sill, head and centre mullion.
    const tx = fx + face * .075
    detail.box(tx, yy + hh / 2 + .08, z, .13, .10, winW + .24, 0xf4efe4)
    detail.box(tx, yy - hh / 2 - .07, z, .17, .09, winW + .30, 0xf4efe4)
    detail.box(tx, yy, z, .10, hh, .07, 0xf4efe4)
    solid.box(tx - face * .03, yy, z, .02, hh - .1, winW - .1, 0x18262e)
  }
  pane(cz + winZ, y + 1.62, 1.32)
  pane(cz - winZ, y + 1.62, 1.32)
  if (plan.floors === 2) {
    pane(cz + winZ, y + 4.28, 1.22)
    pane(cz - winZ, y + 4.28, 1.22)
  }
  // Address plaque by the door.
  metal.box(fx + face * .08, y + 1.72, cz - .82, .04, .18, .30, 0x5c6a72)
  void signs
}

function buildStorefront(solid: Batch, glass: Batch, detail: Batch, metal: Batch, signs: T.Object3D, plan: StorefrontPlan,
  style: { wall: number; trim: number; base: number; glass: number; door: number; awning: number; signBg: string; signFg: string; sub: string; accent?: number; industrial?: boolean }) {
  const { face, y, fx, centerX: cx, centerZ: cz, hw, hd, wallH, name } = plan
  const yaw = face * PI / 2
  void detail
  solid.box(cx, y - 1.1, cz, hw + .18, 2.3, hd + .18, 0x8d887d)
  solid.box(cx, y + wallH / 2, cz, hw, wallH, hd, style.wall)
  solid.box(cx, y + wallH - .26, cz, hw + .10, .52, hd + .10, style.trim)
  solid.box(cx, y + wallH + .05, cz, hw + .42, .26, hd + .42, style.base)
  // Base course along the facade.
  solid.box(fx - face * .01, y + .32, cz, .14, .64, hd + .04, style.trim)
  if (style.industrial) {
    // Sanitation depot: two wide roller bays flanking a steel personnel door.
    for (const side of [-1, 1]) {
      const z = cz + side * hd * .27
      const bay = hd * .24
      solid.box(fx + face * .06, y + 1.62, z, .12, 3.24, bay, 0x4d5a61)
      solid.box(fx + face * .10, y + 3.27, z, .22, .16, bay + .18, style.trim)
      for (let k = 0; k < 5; k++) metal.box(fx + face * .135, y + .58 + k * .55, z, .04, .07, bay - .06, 0x2e393f)
    }
    solid.box(fx + face * .075, y + 1.15, cz, .12, 2.22, 1.16, 0x33424a)
    solid.box(fx + face * .12, y + 1.12, cz, .07, 2.02, .94, style.door)
    metal.box(fx + face * .19, y + 1.08, cz + .30, .05, .42, .055, 0xd8dde0)
    solid.box(fx + face * .24, y + 3.55, cz, .55, .15, hd * .82, style.awning)
  } else {
    // Glazing, mullions and door.
    fpanel(glass, fx + face * .04, y + 1.76, cz, yaw, hd * .74, 2.64, style.glass)
    const mullions = Math.max(4, Math.round(hd * .74 / 2.2))
    for (let i = 0; i <= mullions; i++) {
      const z = cz - hd * .37 + (i / mullions) * hd * .74
      if (Math.abs(z - cz) < .78) continue
      metal.box(fx + face * .095, y + 1.76, z, .085, 2.66, .075, style.trim)
    }
    metal.box(fx + face * .10, y + .47, cz, .10, .08, hd * .75, style.trim)
    metal.box(fx + face * .10, y + 3.08, cz, .10, .08, hd * .75, style.trim)
    // Door (double glass leaf with frame).
    solid.box(fx + face * .085, y + 1.2, cz, .11, 2.3, 1.48, 0x1b2a32)
    metal.box(fx + face * .13, y + 1.2, cz, .05, 2.4, 1.64, style.trim)
    metal.box(fx + face * .16, y + 1.2, cz, .05, 2.24, 1.36, 0x1e2f38)
    metal.box(fx + face * .20, y + 1.08, cz + .32, .05, .56, .055, 0xd8dde0)
    metal.box(fx + face * .20, y + 1.08, cz - .32, .05, .56, .055, 0xd8dde0)
    // Awning wedge / fascia over the glazing.
    solid.box(fx + face * .36, y + 3.24, cz, .62, .13, hd * .82, style.awning)
    if (style.accent !== undefined) solid.box(fx + face * .68, y + 3.13, cz, .05, .17, hd * .82, style.accent)
  }
  // Sign band above the awning.
  const sw = Math.min(hd * .62, 10.5)
  const sign = signPlane(name.toUpperCase(), style.sub, sw, 1.02, style.signBg, style.signFg)
  sign.position.set(fx + face * .16, y + 4.02, cz)
  sign.rotation.y = yaw
  signs.add(sign)
  // A small apron / step at the door.
  solid.box(fx + face * .48, y - .02, cz, .55, .16, 2.1, 0xb3ada0)
}

export class Pois {
  readonly root = new T.Group()
  constructor(g: Game, m: Materials) {
    const solid = new Batch(m.solid), glass = new Batch(m.buildingGlass), detail = new Batch(m.detail)
    const metal = new Batch(m.metal), concrete = new Batch(m.concrete), signs = new T.Group()
    for (const plan of gasPlans.values()) buildGas(solid, glass, metal, signs, plan)
    for (const plan of homePlans.values()) buildHome(solid, glass, detail, metal, concrete, signs, plan)
    for (const plan of gunPlans.values()) {
      buildStorefront(solid, glass, detail, metal, signs, plan, {
        wall: 0x56483e, trim: 0x2f2a25, base: 0x2b3036, glass: 0x1f3038, door: 0x1b262d,
        awning: 0x7a2a22, signBg: '#1e2420', signFg: '#ffd76b', sub: 'FIREARMS · AMMO · LICENSED DEALER',
      })
    }
    for (const plan of dominosPlan.values()) {
      buildStorefront(solid, glass, detail, metal, signs, plan, {
        wall: 0xd9cfbd, trim: 0x27384a, base: 0x2f343b, glass: 0x243741, door: 0x1b2b35,
        awning: 0x14406e, accent: 0xd8423a, signBg: '#14406e', signFg: '#ffffff', sub: 'PIZZA · OPEN LATE',
      })
    }
    for (const plan of depotPlan.values()) {
      buildStorefront(solid, glass, detail, metal, signs, plan, {
        wall: 0x7b878c, trim: 0x33424a, base: 0x3a4348, glass: 0x26383f, door: 0x1b2a31,
        awning: 0x35604c, signBg: '#20342c', signFg: '#e6f2e8', sub: 'STREET CLEANING · PALMERA', industrial: true,
      })
    }
    solid.finish(this.root, { name: 'POI buildings' })
    detail.finish(this.root, { name: 'POI detail' })
    metal.finish(this.root, { name: 'POI metal' })
    glass.finish(this.root, { name: 'POI glazing' })
    concrete.finish(this.root, { name: 'POI concrete' })
    this.root.add(signs)
  }
}
