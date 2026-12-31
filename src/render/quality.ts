import * as T from 'three'
import { distSq, min } from '../core/math'
import type { Point } from '../core/math'

export const qualityNames=['economy','performance','balanced','cinematic'] as const
export type Quality = typeof qualityNames[number]
export type Preference = Quality | 'auto'
export const preferences:Preference[]=['auto',...qualityNames]

export interface QualitySettings {
  resolution:number
  shadowSize:number
  detailRadius:number
  treeNear:number
  treeFar:number
  carNear:number
  carFar:number
  peopleFar:number
  skyline:number
  filter:number
  reflection:number
}
const table:Record<Quality,QualitySettings>={
  economy:{resolution:1280,shadowSize:0,detailRadius:70,treeNear:27,treeFar:152,carNear:7,carFar:108,peopleFar:46,skyline:253,filter:2,reflection:30},
  // 1600 keeps a 1080p-class laptop panel at ~0.83 native pixels (instead of
  // the old 0.53 crush that read as pixelation) while still leaving room for
  // FXAA, PCF shadows and grading on integrated graphics.
  performance:{resolution:1600,shadowSize:1280,detailRadius:82,treeNear:40,treeFar:184,carNear:10,carFar:126,peopleFar:66,skyline:350,filter:4,reflection:42},
  balanced:{resolution:2560,shadowSize:1536,detailRadius:126,treeNear:64,treeFar:273,carNear:15,carFar:174,peopleFar:96,skyline:501,filter:4,reflection:42},
  cinematic:{resolution:3584,shadowSize:4096,detailRadius:166,treeNear:86,treeFar:340,carNear:20,carFar:210,peopleFar:135,skyline:650,filter:16,reflection:26},
}
/** Phones (and other small touch screens, data-saver, low-memory devices):
 * their GPUs are fill-rate bound, so balanced's 2048 shadows + 4x RT MSAA and
 * the 1.5x+ canvas were the cold-start stutter. They start at performance
 * (1280 shadows, 2x MSAA + FXAA) and can still be raised by hand. */
export function isiOSDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
}
export function mobileLikeDevice() {
  const conn=(navigator as any).connection
  if(conn?.saveData)return true
  // iOS Safari jetsams WebGL tabs under memory pressure (the white crash on
  // load): every iDevice takes the lighter path below regardless of size.
  if(isiOSDevice())return true
  if(!matchMedia('(pointer:coarse)').matches)return false
  if(Math.min(screen.width,screen.height)<900)return true
  return (navigator as any).deviceMemory!=null&&(navigator as any).deviceMemory<=3
}
export type ConsoleKind='ps4'|'ps5'|'xboxone'|'xboxseries'|null
/** Console browsers: PS4 has no WebGL at all; Xbox One Edge is WebGL1-only
 * with a ~1GB total memory budget shared by every Edge process. PS5 and
 * Xbox Series run WebGL2 but still sandbox the browser hard. */
export function consoleKind():ConsoleKind {
  const ua=navigator.userAgent||''
  if(/PlayStation 4|\bPS4\b/i.test(ua))return'ps4'
  if(/PlayStation 5|\bPS5\b/i.test(ua))return'ps5'
  if(/Xbox One/i.test(ua))return'xboxone'
  if(/Xbox/i.test(ua))return'xboxseries'
  return null
}
/** Phones, tablets, consoles and genuinely low-memory devices: these take
 * the light path everywhere (small textures, no mirrors, economy tier). */
export function lowEndDevice() {
  if(consoleKind())return true
  if(mobileLikeDevice())return true
  const mem=(navigator as any).deviceMemory
  return mem!=null&&mem<=2
}
export function useAntialiasing() {
  const pref=getPreference()
  if(pref==='economy')return false
  // The finish pass renders the scene into a multisampled target and FXAA-
  // cleans it at every tier above economy; MSAA on the default framebuffer
  // only ever shades the final fullscreen quad. On phones that is pure
  // bandwidth cost for zero visible gain, so skip it there.
  if(matchMedia('(pointer:coarse)').matches)return false
  if(pref!=='auto')return true
  // Context creation attributes are immutable. Query this once before creating the renderer.
  const gl=document.createElement('canvas').getContext('webgl2',{powerPreference:'high-performance'})
  if(!gl)return false
  const ext=gl.getExtension('WEBGL_debug_renderer_info')
  const isSoftware=!!ext&&/swiftshader|llvmpipe|software|warp|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return !isSoftware
}
function getPreference() {
  let q=new URLSearchParams(location.search).get('quality')
  try { q??=localStorage.getItem('breakwater.quality') } catch {}
  return preferences.includes(q as Preference)?q as Preference:'auto'
}
/** Use a few stable resolutions so target allocation is rare. A single startup
 * hitch, a slow tab change or a frame-capped 30 Hz device should not trigger
 * progressive downgrades. Keep the HUD at native CSS resolution throughout. */
export class FrameBudget {
  private count=0
  private slow=0
  private elapsed=0
  private cooldown=1
  private steady=0
  scale=1
  /** Lowest resolution scale before handing down a preset. Weak devices
   * (phones/consoles) go much lower — a soft image beats a dead tab. */
  floor=.84
  private resized(scale:number,cooldown:number){
    this.count=this.elapsed=this.slow=this.steady=0
    this.cooldown=cooldown
    this.scale=scale
    return 'resize' as const
  }
  reset(){this.resized(1,1)}
  sample(dt:number,canDrop:boolean){
    if(dt<=0||dt>.2||!canDrop)return
    if(this.cooldown>0){this.cooldown-=dt;return}
    this.count++
    if(dt>.034)this.slow++
    this.elapsed+=min(dt,.125)
    if(this.elapsed<1.2||this.count<12)return
    const fps=this.count/this.elapsed,share=this.slow/this.count
    this.elapsed=this.count=this.slow=0
    // Drop steps at 45 fps, not 27: holding 35-45 with frequent >34ms frames
    // is exactly the "laggy" band on a laptop GPU, and waiting for <27 means
    // the player sits in it for most of a session. Recovery below still
    // requires a sustained >55, so this does not yo-yo.
    if(fps<45&&share>.22){
      this.steady=0
      // Drop resolution in gentle steps and never below 0.84 of the tier's
      // target: upscaling from a tiny buffer was the "pixelated" part of the
      // old budget. A tier above the baseline can still hand over to the tier
      // below once the floor is reached; QualityControl keeps the baseline
      // tier from falling all the way to the shadowless economy preset.
      if(this.scale<=this.floor)return 'preset' as const
      return this.resized(this.scale>this.floor+.11?this.scale-.08:this.floor,.9)
    }
    this.steady=fps>56&&share<.08?this.steady+1:0
    if(this.steady>=3&&this.scale<1)return this.resized(this.scale<.9?.92:this.scale<.98?.96:1,1.2)
  }
}

export class QualityControl {
  preference=getPreference()
  level:Quality
  settings:QualitySettings=table.economy
  automatic:Quality
  standby=false
  software=false
  /** Auto-selected because the device is weak: may scale down to 0.6 and
   * step all the way to economy when frames run long. */
  weakAuto=false
  frustum=new T.Frustum()
  private mirror=new T.Frustum()
  private rear=false
  private matrix=new T.Matrix4()
  private sphere=new T.Sphere()
  private target:Point={x:0,z:0}
  readonly budget=new FrameBudget()
  constructor(renderer:T.WebGLRenderer) {
    const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    this.software=!!ext&&/swiftshader|llvmpipe|software|warp|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
    // Laptop-class GPUs (3050/3060 mobile, MX, integrated) start at balanced /
    // performance instead of cinematic: the 2240px target + 2048 shadows are
    // the main source of the cold-start lag on a 4 GB laptop card, and the
    // frame-budget downgrade only recovers after several seconds of hitching.
    const raw=ext?String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):''
    const laptopGpu=/(?:laptop|mobile|max-q)/i.test(raw)
    const weakGpu=/(?:gtx 1650|\bmx\d{3}\b|940mx|\bhd graphics\b|\buhd graphics\b|\biris\b)/i.test(raw)
    // Phones start at economy, not performance: iOS Safari jetsam-kills the
    // tab ("A problem repeatedly occurred") even at performance — its 1280
    // shadows + HDR/FXAA finish chain + mirror passes exceed the per-tab
    // memory budget on older iPhones. Economy renders direct-to-canvas with
    // no shadows and no offscreen targets; players can raise it by hand.
    const cons=consoleKind()
    this.weakAuto=this.preference==='auto'&&(this.software||lowEndDevice())
    this.automatic=this.software?'economy'
      :(cons==='ps5'||cons==='xboxseries')?'performance'
      :lowEndDevice()?'economy':weakGpu?'performance'
      :laptopGpu&&/(?:3050|3060|4050|4060)/i.test(raw)?'balanced'
      :matchMedia('(pointer:coarse)').matches?'balanced':'cinematic'
    this.standby=this.software&&this.preference==='auto'&&!lowEndDevice()
    this.level=this.preference==='auto'?this.automatic:this.preference
    if(this.weakAuto)this.budget.floor=.6
    // No shader variant switch when a software-rendered player starts moving.
    if(this.standby)this.settings={...table.balanced,shadowSize:0,filter:1}
    else this.switch(this.level)
  }
  set(preference:Preference) {
    this.standby=false
    this.preference=preference
    try { localStorage.setItem('breakwater.quality',preference) } catch {}
    this.switch(preference==='auto'?this.automatic:preference)
  }
  switch(level:Quality) {
    this.level=level
    const cons=consoleKind()
    // Weak devices get a trimmed economy (smaller world radii = fewer
    // draws); current-gen consoles cap shadows on the performance tier.
    this.settings=level==='economy'&&lowEndDevice()
      ? {...table.economy,resolution:1152,carFar:84,peopleFar:38,skyline:190,treeFar:130,detailRadius:60}
      : level==='performance'&&(cons==='ps5'||cons==='xboxseries')
        ? {...table.performance,shadowSize:1024}
        : table[level]
    this.budget.reset()
  }
  samples(dt:number) {
    if(this.preference!=='auto'||this.software)return
    const i=qualityNames.indexOf(this.level)
    const action=this.budget.sample(dt,i>0)
    // Economy is for software renderers and players who ask for it. An auto
    // hardware machine that bottoms out on the baseline tier keeps PCF shadows,
    // MSAA + FXAA and grading instead of dropping to the flat shadowless look.
    // Weak devices (phones/consoles) are the exception: dropping all the way
    // to economy is how they stay alive, so a soft image beats a frozen tab.
    if(action==='preset'){
      if(i<=1&&!this.weakAuto)return
      this.switch(qualityNames[i-1])
    }
    return action
  }
  startFrame(camera:T.Camera,p:Point,rear?:T.Camera) {
    this.rear=!!rear
    if(rear)this.mirror.setFromProjectionMatrix(this.matrix.multiplyMatrices(rear.projectionMatrix,rear.matrixWorldInverse))
    this.target=p
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
  }
  visible(p:Point,y:number,r:number,near=0) {
    if(near>0&&distSq(p,this.target)<near*near)return true
    this.sphere.center.set(p.x,y,p.z)
    this.sphere.radius=r
    return this.frustum.intersectsSphere(this.sphere)||this.rear&&this.mirror.intersectsSphere(this.sphere)
  }
  get cheap() {return this.level==='economy'}
}
