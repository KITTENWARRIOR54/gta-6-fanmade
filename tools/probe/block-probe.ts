import {City} from '../../src/world/city'
import {HALF} from '../../src/world/roads'

const city = new City()
const FOOT:Record<string, number>={bench:1.02,bin:.36,box:.62,hydrant:.24,planter:.46,meter:.22,umbrella:.3,board:.72}
const bad: string[] = []
const test = (tag: string, p: { x: number; z: number }, reach: number) => {
  for (const r of city.roads.grid.query(p.x, p.z, reach * 2 + 2, reach * 2 + 2)) {
    const dx = Math.abs(r.x - p.x), dz = Math.abs(r.z - p.z)
    if (dx <= r.w * .5 + reach && dz <= r.d * .5 + reach) {
      bad.push(`${tag} @${p.x.toFixed(1)},${p.z.toFixed(1)} reach=${reach.toFixed(2)} into ${r.name} (dx ${dx.toFixed(2)}/${(r.w*.5).toFixed(2)} dz ${dz.toFixed(2)}/${(r.d*.5).toFixed(2)})`)
      return
    }
  }
}
for (const p of city.furniture.props) test('prop:' + p.kind, p, FOOT[p.kind] ?? .4)
for (const p of city.furniture.lights) test('lamp', p, .24)
for (const p of city.furniture.signals) test('signal', p, .16)
for (const s of city.solids) if (s.bottom === undefined || s.bottom < 2.2) for (const r of city.roads.grid.query(s.x, s.z, s.w, s.d)) {
  if (Math.abs(r.x - s.x) <= r.w * .5 + s.w * .5 && Math.abs(r.z - s.z) <= r.d * .5 + s.d * .5) {
    {const ox=r.w*.5+s.w*.5-Math.abs(r.x-s.x), oz=r.d*.5+s.d*.5-Math.abs(r.z-s.z);bad.push('solid:'+s.type+' vs '+r.name+' @'+s.x.toFixed(1)+','+s.z.toFixed(1)+' size '+s.w.toFixed(1)+'x'+s.d.toFixed(1)+' top '+s.top+' overlap '+ox.toFixed(2)+'x'+oz.toFixed(2));break}
  }
}
console.log('items overhanging the carriageway:', bad.length)
console.log(bad.slice(0, 12).join('\n') || '(none)')
console.log('props', city.furniture.props.length, 'lamps', city.furniture.lights.length, 'signals', city.furniture.signals.length)
const kinds = new Map<string, number>()
for (const p of city.furniture.props) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1)
console.log('prop mix', [...kinds].map(([k, v]) => k + ':' + v).join(' '))
