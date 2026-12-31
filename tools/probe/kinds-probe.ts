import {models} from '../../src/sim/vehicle'
import {accessLayout} from '../../src/sim/access'
import {vehicleShape,bodyHeight,panelKind,tallBody} from '../../src/render/vehicle-shape'
import {registration} from '../../src/render/registration'

const nums=(o:object):number[]=>Object.values(o).flatMap(v=>typeof v==='number'?[v]:v&&typeof v==='object'?nums(v):[])
let bad=0
for(const kind of Object.keys(models)){
  const s=vehicleShape(kind as never)
  const fields=[...nums(s),bodyHeight(kind as never),...nums(accessLayout(kind as never))]
  const finite=fields.every(Number.isFinite)
  const plate=registration(7,false,kind as never)
  if(!finite||typeof plate!=='string'||!plate.length){bad++;console.log('FAIL',kind,'finite',finite,'plate',plate)}
}
console.log('kinds',Object.keys(models).length,'bad',bad)
console.log('sample shape',JSON.stringify({
  kind:'supercar',H:nums(vehicleShape('supercar')).slice(0,6),panel:panelKind('supercar'),tall:tallBody('evsuv'),
}))
