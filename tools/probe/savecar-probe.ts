import {decode} from '../../src/sim/progress'
const base={format:'breakwater',version:1,at:1,cash:100,clock:8,rain:false,health:100,
  position:{x:0,z:0,h:0},jobs:{},tracked:null,retry:null,waypoint:null,
  arrests:0,escapes:0,incidents:0}
const mk=(kind:string,color:number)=>JSON.stringify({...base,car:{kind,color,condition:100}})
const a=decode(mk('cabrio',0xcd3930))
const b=decode(mk('cabrio',0x112233))
const c=decode(mk('evsuv',0xdfe4e0))
const d=decode(mk('bogus',0xffffff))
console.log('factory cabrio becomes',a?.car.kind,a?.car.color===0x1f6f6b?'repainted teal':'WRONG COLOR')
console.log('custom cabrio kept',b?.car.kind,b?.car.color===0x112233)
console.log('bought evsuv kept',c?.car.kind)
console.log('garbage save defaults to',d?.car.kind)
