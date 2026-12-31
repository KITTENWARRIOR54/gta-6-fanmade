import * as T from 'three'
import {clamp,dist,max,sin,smooth} from '../../core/math'
import type {Game} from '../../sim/game'
import type {Item} from '../../sim/action/loadout'
import {Batch} from '../mesh'
import type {Rig} from '../rig'

type Art=Item|'rocket'|'shell'
const dark=0x202431,steel=0x56606b,silver=0xb4bcc1,brass=0xdba959,wood=0x92502d
const olive=0x626844,red=0x9a351f
const color=new T.MeshPhongMaterial({vertexColors:true,shininess:52,specular:0x6a6a6a})
const shapes=new Map<Art,T.BufferGeometry>()

/** Muzzle tip z per item (HeldItem/gunfire spawn flashes there). */
export const gunTips:Record<string,number>={
  revolver:-.282,shotgun:-.687,autoShotgun:-.66,drumShotgun:-.64,p9:-.19,vp45:-.21,desertHawk:-.25,
  smg9:-.52,vecktor:-.55,carbine:-.6,dmr:-.7,akRelic:-.64,sniper:-.95,mg:-.78,rifle:-.654,rpg:-.812,molotov:0,
}
const blued=0x2b2f36,dark2=0x14161a

function pistol(b:Batch,slide:number,frame:number,grip:number,acc:number,len:number){
  b.loft([[.03,.022,.038,0,.01],[-.02,.026,.042,0,.022],[-.065,.024,.04,0,.036],[-.09,.02,.034,0,.044]],grip,12,.62)
  b.box(0,.052,-.01,.05,.052,len,frame,slide)
  b.box(0,.086,-.045,.046,.03,len+.06,slide,frame)
  for(let i=0;i<4;i++)b.box(0,.102,.005-i*.016,.048,.007,.007,dark2)
  b.tube([0,.08,-len*.62],[0,.08,-len-.015],.0135,0x1d2026,14)
  b.tube([0,.08,-len-.015],[0,.08,-len-.022],.0105,0x08090b,12)
  b.box(0,.11,-len+.02,.006,.018,.012,dark2)
  b.box(-.012,.106,len*.28,.008,.014,.016,dark2);b.box(.012,.106,len*.28,.008,.014,.016,dark2)
  b.box(0,.045,.05,.044,.028,.045,frame)
  b.ring(0,.006,-.018,.025,.005,frame,[0,Math.PI/2,0],20,8)
  b.box(0,.002,-.024,.008,.022,.01,dark2)
  b.box(0,.062,-len*.4,.052,.014,.02,acc)
}
function smg(b:Batch,body:number,accent:number,len:number){
  b.box(0,.07,-len*.28,.062,.085,len,body,accent)
  b.tube([0,.082,-len*.62],[0,.082,-len-.02],.019,0x1d2026,16)
  b.tube([0,.082,-len-.02],[0,.082,-len-.032],.014,0x08090b,12)
  b.box(0,.052,-len*.3,.07,.028,len*.62,accent)
  for(let i=0;i<5;i++)b.box(0,.052,-len*.42-i*.045,.072,.012,.018,dark2)
  b.loft([[.02,.02,.034,0,.02],[-.03,.024,.038,0,.034],[-.08,.022,.036,0,.048]],0x23262a,12,.6)
  b.box(0,-.045,-len*.28,.05,.11,.055,accent)      // stick mag
  b.box(0,-.105,-len*.28,.056,.014,.06,dark2)
  b.box(0,.03,.055,.05,.05,.06,body)                 // stock tang
  b.box(0,.045,len*.28,.055,.09,.1,body)             // buttstock hint (rear)
  b.box(0,.125,-len*.45,.008,.022,.014,dark2)
  b.box(0,.12,len*.3,.03,.016,.02,dark2)
  b.ring(0,.012,-.03,.026,.005,body,[0,Math.PI/2,0],20,8)
  b.tube([-.035,.1,-len*.2],[.035,.1,-len*.2],.007,silver,8)
}
function rifleVar(b:Batch,o:{hg:number,barrel:number,hgLen:number,mag:'curve'|'straight',optic:boolean,wood:boolean}){
  const furn=o.wood?0x7a4e2c:o.hg
  b.tube([0,.078,-.08],[0,.078,o.barrel],.0155,blued,18)
  b.box(0,.088,-.38,.03,.034,.07,steel)
  b.tube([0,.078,o.barrel+.004],[0,.078,o.barrel-.035],.021,0x1d2026,16)
  b.box(0,.072,o.barrel*.62,.075,.082,o.hgLen,o.hg,blued)
  b.box(0,.119,o.barrel*.62,.028,.012,o.hgLen,steel)
  for(let i=0;i<6;i++)b.box(0,.127,o.barrel*.62-o.hgLen*.36+i*.055,.032,.008,.014,dark2)
  if(o.wood){ // AK-style wood furniture under the handguard line
    b.box(0,.045,o.barrel*.62,.082,.03,o.hgLen*.8,0x6e4023)
  }
  b.box(0,.078,-.05,.06,.072,.28,blued,steel)
  b.box(.03,.086,-.11,.004,.026,.09,0x0b0d10)
  b.box(0,.03,-.01,.054,.058,.22,0x22252a)
  if(o.mag==='curve'){for(const [my,mz] of [[-.03,-.1],[-.07,-.112],[-.108,-.12]] as const)b.box(0,my,mz,.048,.05,.066,0x2e3238,0x22252a)}
  else b.box(0,-.06,-.1,.048,.13,.06,0x2e3238)
  b.box(0,-.128,-.112,.054,.016,.07,dark2)
  b.loft([[.005,.021,.03,0,.012],[-.03,.024,.033,0,.026],[-.062,.024,.033,0,.04],[-.088,.021,.03,0,.052]],o.wood?0x7a4e2c:0x22252a,14,.55)
  b.tube([0,.082,.06],[0,.082,.22],.018,steel,14)
  b.box(0,.055,.25,.055,.12,.14,o.wood?0x6e4023:0x22252a,blued)
  b.box(0,.05,.325,.058,.135,.018,0x14161a)
  b.ring(0,-.012,-.045,.026,.005,blued,[0,Math.PI/2,0],20,8)
  if(o.optic){
    b.box(0,.126,-.14,.04,.028,.12,0x1d2026)
    b.tube([0,.152,-.19],[0,.152,-.165],.029,blued,18)
    b.tube([0,.152,-.115],[0,.152,-.09],.029,blued,18)
    b.tube([0,.152,0],[0,.152,-.18],.024,0x1d2026,20)
    b.tube([0,.152,-.18],[0,.152,-.235],.029,blued,20)
    b.tube([0,.152,-.235],[0,.152,-.241],.025,0x1d4b63,18)
    b.tube([0,.176,-.12],[0,.194,-.12],.012,steel,12)
    b.tube([.022,.152,-.1],[.042,.152,-.1],.011,steel,10)
  }else{
    b.box(0,.128,-.3,.01,.03,.018,dark2)
    b.box(0,.122,.06,.032,.02,.02,dark2)
    if(o.wood){b.box(0,.1,-.24,.05,.035,.03,0x5f3a20)}
  }
  void furn
}
function shotgunVar(b:Batch,kind:'auto'|'drum'){
  const wood=0x77522e,woodD=0x4e3319
  b.tube([0,.088,.03],[0,.088,-.63],.023,blued,22)
  b.box(0,.111,-.3,.012,.007,.6,0x1b1e24)
  b.sphere(0,.116,-.618,.0075,.0075,.0075,0xb03024,10)
  b.tube([0,.088,-.605],[0,.088,-.65],.026,0x1d2026,22)
  b.tube([0,.048,-.01],[0,.048,-.55],.0185,steel,18)
  b.box(0,.05,.005,.068,.115,.26,blued,steel)
  b.box(.0345,.068,-.03,.004,.032,.1,0x0d0f12)
  b.ring(0,-.002,-.01,.03,.0055,blued,[0,Math.PI/2,0],24,8)
  if(kind==='auto'){
    b.box(0,.046,-.27,.072,.062,.24,0x2b2f36,blued)
    for(let i=0;i<5;i++)b.box(0,.046,-.19-i*.04,.076,.02,.012,dark2)
    b.tube([0,.088,-.3],[0,.098,-.3],.006,steel,8)
  }else{
    b.tube([0,-.005,-.03],[0,-.005,-.16],.072,0x23262a,22)
    b.tube([0,-.005,-.16],[0,-.005,-.175],.06,steel,22)
    for(let i=0;i<6;i++){const a=i*Math.PI/3+.3;b.tube([Math.cos(a)*.066,-.005+Math.sin(a)*.066,-.1],[Math.cos(a)*.066,-.005+Math.sin(a)*.066,-.13],.009,brass,8)}
  }
  b.box(0,.012,.075,.056,.095,.13,wood)
  b.box(0,.002,.245,.058,.125,.11,wood)
  b.box(0,.088,.215,.046,.026,.15,woodD)
  b.box(0,-.004,.312,.06,.135,.032,0x17191d)
}
function sniper(b:Batch){
  b.tube([0,.085,-.1],[0,.085,-.88],.0135,blued,18)
  b.box(0,.092,-.4,.032,.036,.09,steel)
  b.tube([0,.085,-.845],[0,.085,-.905],.021,0x1d2026,16)
  b.box(0,.085,-.87,.042,.012,.014,dark2);b.box(0,.085,-.89,.042,.012,.014,dark2)
  b.tube([0,.085,-.905],[0,.085,-.915],.010,0x08090b,12)
  b.box(0,.07,-.3,.07,.075,.4,0x2e332b,blued)          // chassis forend
  b.box(0,.112,-.3,.026,.012,.4,steel)
  b.box(0,.078,-.04,.06,.07,.3,blued,steel)             // receiver
  b.box(.03,.088,-.1,.004,.026,.09,0x0b0d10)
  b.tube([.028,.095,.02],[.052,.09,.045],.007,silver,8) // bolt handle
  b.sphere(.056,.088,.048,.011,.011,.011,0x1d2026,8)
  b.box(0,-.03,-.12,.054,.09,.07,0x23262a)              // short mag
  b.loft([[.005,.021,.03,0,.012],[-.03,.024,.033,0,.026],[-.062,.024,.033,0,.04]],0x23262a,14,.55)
  b.tube([0,.085,.08],[0,.085,.22],.018,steel,14)
  b.box(0,.06,.26,.056,.12,.15,0x2e332b,blued)
  b.box(0,.125,.24,.05,.03,.12,0x23262a)                // cheek riser
  b.box(0,.055,.34,.058,.135,.02,0x14161a)
  // bipod legs splayed from the forend
  for(const s of [-1,1])b.tube([s*.02,.03,-.42],[s*.11,-.09,-.5],.008,steel,8)
  // big optic on tall mounts
  b.box(0,.13,-.16,.04,.05,.1,0x1d2026)
  b.tube([0,.175,-.24],[0,.175,-.2],.032,blued,20)
  b.tube([0,.175,-.13],[0,.175,-.1],.032,blued,20)
  b.tube([0,.175,.02],[0,.175,-.2],.027,0x1d2026,22)
  b.tube([0,.175,-.2],[0,.175,-.27],.033,blued,22)
  b.tube([0,.175,-.27],[0,.175,-.277],.028,0x1d4b63,20)
  b.tube([0,.175,.02],[0,.175,.05],.031,0x17191d,20)
  b.ring(0,.175,.054,.029,.007,0x101215,[0,0,0],22,8)
  b.tube([0,.202,-.14],[0,.224,-.14],.014,steel,12)
  b.tube([0,.224,-.14],[0,.23,-.14],.0165,0x1d2026,12)
  b.tube([.026,.175,-.12],[.048,.175,-.12],.013,steel,10)
  b.ring(0,-.012,-.045,.026,.005,blued,[0,Math.PI/2,0],20,8)
}
function mg(b:Batch){
  b.tube([0,.088,-.08],[0,.088,-.7],.019,blued,18)
  b.tube([0,.088,-.42],[0,.088,-.66],.031,0x23262a,18)   // heat shield
  for(let i=0;i<6;i++)b.box(0,.088,-.46-i*.035,.066,.01,.014,dark2)
  b.tube([0,.088,-.69],[0,.088,-.745],.024,0x1d2026,16)
  b.tube([0,.088,-.745],[0,.088,-.755],.013,0x08090b,12)
  b.box(0,.075,-.05,.075,.1,.34,blued,steel)             // receiver
  b.box(0,.13,-.08,.05,.03,.2,0x1d2026)                  // top cover
  b.tube([0,.165,-.16],[0,.165,.02],.011,steel,10)       // carry handle
  b.box(0,.145,-.16,.016,.035,.02,dark2);b.box(0,.145,.02,.016,.035,.02,dark2)
  b.box(-.115,.045,-.1,.09,.13,.3,0x3a3f36,0x2c3028)     // belt/box mag on the left flank
  b.box(-.115,.045,-.1,.095,.04,.24,0x8a6a3c)
  b.loft([[.005,.021,.03,0,.012],[-.03,.024,.033,0,.026],[-.062,.024,.033,0,.04]],0x23262a,14,.55)
  b.tube([0,.085,.08],[0,.085,.24],.019,steel,14)
  b.box(0,.058,.27,.057,.125,.16,0x23262a,blued)
  b.box(0,.052,.355,.06,.14,.02,0x14161a)
  for(const s of [-1,1])b.tube([s*.02,.035,-.44],[s*.12,-.075,-.52],.0085,steel,8)
  b.box(0,.155,-.5,.008,.03,.016,dark2)
  b.ring(0,-.01,-.04,.027,.005,blued,[0,Math.PI/2,0],20,8)
}

/** Original detailed props in the character's local coordinates: multi-part
 * builds (cylinder flutes, pump ribs, optic turrets, muzzle crowns) merged
 * into one shared silhouette per item, drawn only while raised or in flight.
 * Overall extents are load-bearing — gunfire/HeldItem tips assume them. */
export function itemGeometry(id:Art){
  const cached=shapes.get(id)
  if(cached)return cached
  const b=new Batch()
  switch(id){
    case 'revolver':{
      const blued=0x2c3038,walnut=0x71452a,walnutD=0x4a2b15,steel2=0x6d767f,silver2=0xbdc4cc
      // walnut grip lofted down and back, with screw + butt line
      b.loft([[.04,.02,.036,0,.002],[.005,.024,.041,0,.014],[-.035,.026,.043,0,.028],[-.07,.024,.041,0,.042],[-.092,.019,.034,0,.05]],walnut,14,.62)
      b.tube([-.027,-.028,.026],[.027,-.028,.026],.0055,silver2,10)
      b.box(0,-.06,.043,.052,.012,.07,walnutD)
      // frame, side plates, screws
      b.box(0,.074,-.002,.052,.07,.165,steel2,blued)
      b.box(.0275,.072,-.006,.004,.048,.105,silver2);b.box(-.0275,.072,-.006,.004,.048,.105,silver2)
      for(const sx of [-1,1])for(const [sy,sz] of [[.085,-.05],[.06,.02]] as const)b.tube([sx*.028,sy,sz],[sx*.034,sy,sz],.006,0x14161a,8)
      // cylinder: core, end rings, flute bands, chamber mouths
      b.tube([0,.07,-.03],[0,.07,-.08],.0335,steel2,28)
      b.tube([0,.07,-.08],[0,.07,-.088],.035,blued,28)
      b.tube([0,.07,-.024],[0,.07,-.032],.035,blued,28)
      for(let i=0;i<3;i++){const z=-.042-i*.016;b.tube([0,.07,z],[0,.07,z+.007],.0305,0x39404a,28)}
      for(let i=0;i<6;i++){const a=i*Math.PI/3+.26;b.tube([Math.cos(a)*.019,.07+Math.sin(a)*.019,-.088],[Math.cos(a)*.019,.07+Math.sin(a)*.019,-.092],.0068,0x14161a,10)}
      b.tube([0,.036,-.028],[0,.036,-.082],.0075,silver2,12)
      // barrel, rib, underlug, crown + bore, sights
      b.tube([0,.09,.005],[0,.09,-.222],.0245,blued,24)
      b.box(0,.113,-.105,.013,.008,.225,0x1d2026)
      b.box(0,.06,-.125,.042,.038,.15,steel2,blued)
      b.tube([0,.09,-.222],[0,.09,-.244],.0265,0x22262d,24)
      b.tube([0,.09,-.244],[0,.09,-.25],.0135,0x08090b,16)
      b.box(0,.126,-.228,.007,.022,.016,blued)
      b.box(0,.116,-.205,.01,.014,.05,steel2)
      b.box(-.011,.12,.038,.009,.016,.022,dark);b.box(.011,.12,.038,.009,.016,.022,dark)
      // hammer, trigger guard, trigger
      b.box(0,.117,.052,.017,.04,.026,steel2);b.box(0,.138,.06,.02,.013,.032,0x22262d)
      b.ring(0,.014,-.016,.029,.0055,blued,[0,Math.PI/2,0],28,8)
      b.box(0,.006,-.026,.009,.026,.011,dark)
      break}
    case 'shotgun':{
      const blued=0x2b2f36,steel2=0x6d767f,silver2=0xbdc4cc,wood2=0x77522e,woodD=0x4e3319
      // barrel, vent rib, bead sight, muzzle + bore
      b.tube([0,.088,.03],[0,.088,-.65],.023,blued,24)
      b.box(0,.111,-.31,.012,.007,.63,0x1b1e24)
      b.sphere(0,.116,-.642,.0075,.0075,.0075,red,10)
      b.tube([0,.088,-.625],[0,.088,-.672],.026,0x1d2026,24)
      b.tube([0,.088,-.672],[0,.088,-.679],.019,0x08090b,18)
      // magazine tube, cap, barrel band
      b.tube([0,.048,-.01],[0,.048,-.575],.0185,steel2,20)
      b.tube([0,.048,-.555],[0,.048,-.59],.0235,blued,20)
      b.tube([0,.067,-.545],[0,.067,-.568],.031,0x22262d,20)
      // receiver, ejection port, loading gate, side plate
      b.box(0,.05,.005,.068,.115,.26,blued,steel2)
      b.box(.0345,.068,-.03,.004,.032,.1,0x0d0f12)
      b.box(0,-.012,.045,.05,.02,.1,0x1a1d22)
      b.box(.0345,.045,.06,.004,.04,.05,silver2)
      b.ring(0,-.002,-.01,.03,.0055,blued,[0,Math.PI/2,0],28,8)
      b.box(0,-.008,-.018,.009,.024,.01,dark)
      // pump forend: tapered wood tube, grip ribs, steel cap
      b.tube([0,.046,-.175],[0,.046,-.395],.043,wood2,20,.039)
      for(let i=0;i<8;i++){const z=-.195-i*.026;b.tube([0,.046,z],[0,.046,z+.009],.0455,woodD,20)}
      b.tube([0,.046,-.388],[0,.046,-.402],.041,steel2,20)
      // wrist, stepped buttstock, cheek riser, recoil pad
      b.box(0,.012,.075,.056,.095,.13,wood2)
      b.box(0,.028,.16,.06,.1,.12,wood2,woodD)
      b.box(0,.002,.245,.058,.125,.11,wood2)
      b.box(0,.088,.215,.046,.026,.15,woodD)
      b.box(0,-.004,.312,.06,.135,.032,0x17191d)
      break}
    case 'rifle':{
      const blued=0x2b2f36,steel2=0x767e88,silver2=0xc3c9d1,polymer=0x22252a,lens=0x1d4b63
      // barrel, gas block + tube, muzzle brake with slots + crown
      b.tube([0,.078,-.1],[0,.078,-.585],.016,blued,20)
      b.box(0,.09,-.385,.032,.038,.075,steel2)
      b.tube([0,.1,-.385],[0,.1,-.12],.006,silver2,10)
      b.tube([0,.078,-.58],[0,.078,-.65],.0235,0x1d2026,18)
      b.box(0,.078,-.612,.05,.014,.012,dark);b.box(0,.078,-.634,.05,.014,.012,dark)
      b.tube([0,.078,-.65],[0,.078,-.656],.012,0x08090b,14)
      // handguard, top rail with notches, side vents, angled foregrip
      b.box(0,.072,-.33,.078,.088,.44,polymer,blued)
      b.box(0,.121,-.33,.03,.013,.44,steel2)
      for(let i=0;i<10;i++)b.box(0,.13,-.145-i*.041,.034,.009,.016,dark)
      for(const sx of [-1,1])for(let i=0;i<5;i++)for(const vy of [.048,.072,.096])b.box(sx*.0395,vy,-.19-i*.07,.003,.013,.045,0x0b0d10)
      b.box(0,.012,-.43,.034,.05,.042,polymer);b.box(0,-.018,-.418,.032,.045,.04,0x1a1d21)
      // receivers, ejection port, deflector, charging handle, trigger
      b.box(0,.078,-.055,.062,.075,.3,blued,steel2)
      b.box(.0315,.086,-.115,.004,.028,.095,0x0b0d10)
      b.box(.033,.062,-.085,.006,.02,.03,steel2)
      b.box(0,.084,.108,.052,.02,.032,steel2)
      b.box(0,.032,-.015,.056,.062,.24,polymer)
      b.box(0,-.004,-.095,.06,.072,.095,polymer)
      b.ring(0,-.012,-.045,.026,.005,blued,[0,Math.PI/2,0],24,8)
      b.box(0,-.016,-.05,.008,.022,.01,dark)
      // curved magazine (stepped segments) + baseplate
      for(const [my,mz] of [[-.032,-.1],[-.072,-.112],[-.11,-.122],[-.144,-.13]] as const)b.box(0,my,mz,.05,.05,.068,0x2e3238,polymer)
      b.box(0,-.168,-.136,.056,.02,.082,dark)
      // pistol grip loft
      b.loft([[.005,.021,.03,0,.012],[-.03,.024,.033,0,.026],[-.062,.024,.033,0,.04],[-.088,.021,.03,0,.052]],polymer,14,.55)
      // buffer tube, buttstock, cheek riser, recoil pad, adjustment lever
      b.tube([0,.082,.07],[0,.082,.24],.019,steel2,16)
      b.box(0,.055,.262,.057,.125,.15,polymer,blued)
      b.box(0,.124,.262,.05,.028,.13,0x2b2f36)
      b.box(0,.05,.34,.06,.14,.02,0x14161a)
      b.box(.03,.095,.205,.006,.016,.05,dark)
      // optic: base, rings, tube, objective bell + recessed lens, turrets, eyepiece
      b.box(0,.128,-.145,.042,.032,.13,0x1d2026)
      b.tube([0,.158,-.195],[0,.158,-.168],.031,blued,20)
      b.tube([0,.158,-.118],[0,.158,-.092],.031,blued,20)
      b.tube([0,.158,.005],[0,.158,-.185],.0255,0x1d2026,24)
      b.tube([0,.158,-.185],[0,.158,-.245],.031,blued,24)
      b.tube([0,.158,-.245],[0,.158,-.252],.0285,steel2,20)
      b.tube([0,.158,-.243],[0,.158,-.248],.026,lens,20)
      b.tube([0,.158,.005],[0,.158,.032],.029,0x17191d,20)
      b.ring(0,.158,.036,.027,.007,0x101215,[0,0,0],24,8)
      b.tube([0,.182,-.12],[0,.202,-.12],.013,steel2,14)
      b.tube([0,.202,-.12],[0,.208,-.12],.0155,0x1d2026,14)
      b.tube([.024,.158,-.1],[.046,.158,-.1],.012,steel2,12)
      break}
    case 'rpg':{
      const steel2=0x767e88,silver2=0xc3c9d1,oliveD=0x454b33,copper=0x9a6a3c
      b.box(0,.036,.006,.064,.174,.083,dark)
      b.tube([0,.136,.452],[0,.136,-.479],.083,olive,20)
      b.tube([0,.136,.489],[0,.136,.351],.122,steel,20,.088)
      b.tube([0,.136,.497],[0,.136,.482],.124,silver,20)
      b.tube([0,.136,.499],[0,.136,.497],.096,dark,20)
      b.tube([0,.136,.501],[0,.136,.499],.073,0x0f1319,20)
      b.tube([0,.136,.329],[0,.136,.309],.09,brass,20)
      for(const z of [.293,.254,-.17,-.417])b.tube([0,.136,z],[0,.136,z-.032],.093,z===.254?brass:steel,20)
      // heat-shield grip bands, carry handle, flip sights, trigger guard
      b.tube([0,.136,.3],[0,.136,.24],.087,oliveD,20)
      b.tube([0,.136,-.3],[0,.136,-.36],.087,oliveD,20)
      b.box(0,.225,-.06,.03,.05,.03,dark);b.box(0,.225,.09,.03,.05,.03,dark)
      b.tube([0,.252,-.075],[0,.252,.105],.013,0x22262d,12)
      b.box(0,.245,-.315,.01,.075,.022,steel2)
      b.box(0,.215,-.315,.05,.014,.02,dark)
      b.box(0,.252,-.44,.012,.07,.016,steel2)
      b.box(-.028,.245,-.44,.008,.055,.014,dark);b.box(.028,.245,-.44,.008,.055,.014,dark)
      b.ring(0,.0,-.2,.032,.006,dark,[0,Math.PI/2,0],24,8)
      // sling stepping down the left flank
      b.box(-.092,.07,.16,.012,.1,.07,oliveD);b.box(-.095,.0,.235,.012,.09,.07,oliveD);b.box(-.092,-.06,.3,.012,.08,.06,oliveD)
      b.box(0,.043,-.213,.074,.125,.064,dark)
      b.box(.029,.208,-.071,.09,.084,.14,steel)
      // booster neck, warhead with copper band and steel fuze tip
      b.tube([0,.136,-.461],[0,.136,-.57],.056,steel,16,.112)
      b.tube([0,.136,-.57],[0,.136,-.807],.112,0x969564,16,.012)
      b.tube([0,.136,-.58],[0,.136,-.64],.114,copper,16,.105)
      b.tube([0,.136,-.79],[0,.136,-.81],.018,silver2,10)
      break}
    case 'p9':pistol(b,0x3a4048,0x23262c,0x2c2f34,0x8a929c,.2);break
    case 'vp45':pistol(b,0x4a4238,0x2b2f36,0x3a3128,0xc9973f,.22);break
    case 'desertHawk':pistol(b,0x9aa0a6,0x6d767f,0x3a2c20,0xc9973f,.26);break
    case 'smg9':smg(b,0x2b2f36,0x454b52,.5);break
    case 'vecktor':smg(b,0x3d3630,0x767e88,.56);break
    case 'carbine':rifleVar(b,{hg:0x22252a,barrel:-.58,hgLen:.36,mag:'curve',optic:false,wood:false});break
    case 'dmr':rifleVar(b,{hg:0x2b2f36,barrel:-.68,hgLen:.42,mag:'straight',optic:true,wood:false});break
    case 'akRelic':rifleVar(b,{hg:0x6e4a2a,barrel:-.62,hgLen:.34,mag:'curve',optic:false,wood:true});break
    case 'autoShotgun':shotgunVar(b,'auto');break
    case 'drumShotgun':shotgunVar(b,'drum');break
    case 'sniper':sniper(b);break
    case 'mg':mg(b);break
    case 'shell':
      b.sphere(0,0,0,.107,.107,.186,0xffdca9,16)
      b.tube([0,0,.143],[0,0,.079],.104,brass,16)
      b.tube([0,0,.1],[0,0,.128],.109,steel,16)
      break
    case 'rocket':
      b.tube([0,0,.189],[0,0,-.072],.048,dark,12,.079)
      b.tube([0,0,-.07],[0,0,-.227],.087,olive,12,.009)
      b.tube([0,0,-.227],[0,0,-.262],.02,steel,10,.002)
      b.box(0,0,.141,.192,.023,.083,steel)
      b.box(0,0,.141,.023,.192,.083,steel)
      break
    case 'molotov':
      b.loft([[-.114,.05,.05],[-.099,.062,.062],[.088,.061,.061],[.134,.029,.029],
        [.191,.027,.027],[.201,.032,.032]],0x31644b,20)
      b.tube([0,-.064,0],[0,.047,0],.063,0xe6cc92,20)
      b.tube([0,-.05,0],[0,.016,0],.064,red,20)
      b.tube([0,.02,0],[0,.075,0],.0665,0xe8dcc0,20)
      b.tube([0,.176,0],[0,.195,0],.034,brass,16)
      b.ring(0,.168,0,.035,.007,0x8a6a3c,[Math.PI/2,0,0],20,6)
      b.sphere(0,.216,0,.034,.036,.031,0x281a1d,12)
      break
  }
  const geo=b.geometry()
  shapes.set(id,geo)
  return geo
}
const flame=new T.MeshBasicMaterial({color:0xffb543,toneMapped:false})
const center=new T.MeshBasicMaterial({color:0xfff3ac,toneMapped:false})
const glow=new T.OctahedronGeometry(1,1)

export function prop(id:Art){
  const mesh=new T.Mesh(itemGeometry(id),id==='shell'?center:color)
  mesh.name='Vespera '+id
  mesh.castShadow=mesh.receiveShadow=true
  if(id==='molotov'){
    mesh.add(new T.Mesh(glow,flame),new T.Mesh(glow,center))
    mesh.children[0].position.y=.289
    mesh.children[1].position.y=.261
    mesh.children[1].scale.set(.032,.057,.033)
  }
  return mesh
}
export function flicker(m:T.Object3D,t:number){
  const f=m.children[0]
  f.scale.set(.028,.089+.028*sin(t*26)+.019*sin(t*49),.026)
  f.rotation.z=.21*sin(t*17)-.21
}

export class HeldItem {
  readonly root=new T.Group()
  private current?:T.Mesh
  private cache=new Map<Art,T.Mesh>()
  private id?:Item
  readonly tip=new T.Vector3()
  update(rig:Rig,g:Game){
    const c=g.combat,id=c.kit.item.id
    this.root.visible=c.focus>.045&&!c.kit.holstered&&(!g.driving||c.leaning)&&!g.access&&!g.falls.has(g.hero)
    if(!this.root.visible)return
    if(id!==this.id){
      if(this.current)this.current.visible=false
      let model=this.cache.get(id)
      if(!model){model=prop(id);this.cache.set(id,model);this.root.add(model)}
      this.current=model
      this.id=id
    }
    const p=c.aim?.point,h=g.hero
    const pitch=p?clamp(Math.atan2(p.y-h.y-1.36,max(.3,dist(h,p))),-.94,.56):0
    const reach=smooth(.05,.68,c.focus)
    rig.limbs[rig.gunArm??1].fore.localToWorld(this.root.position.set(0,-.323,0))
    const lift=id==='molotov'?-.11+.12*sin(g.time*3.3):pitch+c.kick*(id==='shotgun'?.19:.094)
    this.root.rotation.set(lift*reach-(1-reach)*.73,-h.h,0,'YXZ')
    this.root.scale.setScalar(.55+reach*.45)
    this.current!.visible=id!=='molotov'||(c.toss<=0&&c.charge>0)
    if(id==='molotov')flicker(this.current!,g.time)
    const z=gunTips[id]??-.6
    this.root.localToWorld(this.tip.set(0,id==='rpg'?.136:.083,z))
  }
}
