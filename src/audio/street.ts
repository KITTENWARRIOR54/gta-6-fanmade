import {clamp,cos,Random,round,sin,smooth,TAU} from '../core/math'
import type {Gun} from '../sim/action/loadout'
import {MOTOR_RATE as rate} from './motor'

export type Report=Gun|'gunshot'

const profiles={
  revolver:{seed:128,span:.81,body:175,crack:.85,weight:1.16,decay:.087,echo:.165},
  shotgun:{seed:307,span:.96,body:121,crack:.69,weight:1.32,decay:.124,echo:.213},
  rifle:{seed:519,span:.39,body:242,crack:.93,weight:.84,decay:.046,echo:.111},
  gunshot:{seed:612,span:.61,body:196,crack:.6,weight:.87,decay:.072,echo:.146},
  p9:{seed:701,span:.5,body:210,crack:.8,weight:.8,decay:.06,echo:.12},
  vp45:{seed:713,span:.62,body:185,crack:.78,weight:.95,decay:.075,echo:.14},
  desertHawk:{seed:727,span:.88,body:150,crack:.82,weight:1.3,decay:.1,echo:.18},
  autoShotgun:{seed:739,span:.8,body:132,crack:.72,weight:1.22,decay:.105,echo:.19},
  drumShotgun:{seed:751,span:.85,body:126,crack:.66,weight:1.3,decay:.11,echo:.2},
  smg9:{seed:763,span:.34,body:255,crack:.9,weight:.72,decay:.04,echo:.1},
  vecktor:{seed:773,span:.32,body:262,crack:.94,weight:.74,decay:.038,echo:.098},
  carbine:{seed:787,span:.42,body:230,crack:.9,weight:.86,decay:.05,echo:.115},
  dmr:{seed:797,span:.55,body:205,crack:.88,weight:1.02,decay:.068,echo:.15},
  akRelic:{seed:809,span:.48,body:190,crack:.84,weight:1.08,decay:.07,echo:.13},
  sniper:{seed:821,span:1.15,body:128,crack:.98,weight:1.45,decay:.13,echo:.24},
  mg:{seed:823,span:.3,body:215,crack:.86,weight:.92,decay:.042,echo:.09},
}

// A very short pressure transient, a noisy low-mid body and progressively
// darker reflections. Use independent seeded textures for each weapon.
export function reportBuffer(id:Report){
  const p=profiles[id],rng=new Random(p.seed)
  const samples=new Float32Array(round(rate*p.span))
  let bass=0,mid=0,air=0,dc=0
  const cutoff=1-Math.exp(-TAU*p.body/rate)
  for(let i=0;i<samples.length;i++){
    const t=i/rate
    const noise=rng.range(-1,1)
    bass+=(noise-bass)*cutoff
    mid+=(noise-mid)*.21
    air+=(noise-air)*.72
    const attack=1-Math.exp(-t/.00024)
    const snap=(air-mid)*p.crack*2.6*Math.exp(-t/.014)
    const body=((mid-bass)*1.36+bass*4.95)*p.weight*Math.exp(-t/p.decay)
    const wave=t*p.body
    const thump=(1-4.3*wave)*Math.exp(-2.7*wave)*1.64
    const rumble=(sin(TAU*wave*.57)+.43*sin(TAU*wave*.97))*Math.exp(-t/.034)*.31
    let value=attack*(snap+body+thump+rumble)
    // Two short slide movements between the report and the next shot.
    if(id==='shotgun'){
      for(const start of [.306,.452]){
        const a=t-start
        if(a>0)value+=((air-mid)*.41+mid*.58)*(1-Math.exp(-a/.001))*Math.exp(-a/.028)
      }
    }
    dc+=(value-dc)*.007
    samples[i]=Math.tanh((value-dc)*1.36)*.8
  }
  for(const [delay,gain] of [[.039,.21],[.074,.145],[p.echo,.17],[p.echo+.056,.099],[p.echo+.127,.06]]){
    const skip=round(rate*delay)
    let reflection=0
    for(let i=skip;i<samples.length;i++){
      reflection+=(samples[i-skip]-reflection)*.27
      samples[i]+=reflection*gain
    }
  }
  for(let i=0;i<samples.length;i++){
    samples[i]=clamp(samples[i],-.91,.91)*smooth(samples.length-1,samples.length-790,i)
  }
  return samples
}

// An electronic wail: one continuous 650→1430 Hz sweep up and back over
// six seconds, constant level, no rests. The old buffer swept a near-pure
// sine 421→668 Hz with silences between calls and read as a crying cat;
// a real siren driver is a compressed, harmonically rich buzzer. The
// sweep is a raised cosine about 1040 Hz, so the phase advances exactly
// 6240 cycles per loop and the buffer wraps without a click.
export function sirenBuffer(){
  const T=6,samples=new Float32Array(round(rate*T))
  const rng=new Random(4177)
  let phase=0,noise=0,prevNoise=0
  for(let i=0;i<samples.length;i++){
    const u=i/samples.length
    const hz=1040-390*cos(TAU*u)
    phase+=TAU*hz/rate
    const tone=sin(phase)+.52*sin(2*phase+.4)+.26*sin(3*phase+.9)+.13*sin(4*phase+.2)+.06*sin(5*phase)
    // Driver grit: a whisper of differentiated noise, faded at the loop seam.
    prevNoise=noise
    noise=rng.range(-1,1)
    const grit=(noise-prevNoise)*.5*smooth(0,.04,u)*smooth(1,.96,u)
    samples[i]=.9*Math.tanh(1.25*(tone*.66+grit*.05))
  }
  return samples
}

export function sirenGain(distance:number,searching:boolean,volume:number){
  return .062*volume*(searching?.42:1)*smooth(236,5,distance)
}

/** A band for cruisers still crossing the city. Nobody can see a car four
 * hundred metres away down an avenue, but a wail arriving from that side of the
 * map is what tells you the response is closing rather than already here. */
export function distantSiren(distance:number,searching:boolean,volume:number){
  return .019*volume*(searching?.52:1)*smooth(430,64,distance)
}
