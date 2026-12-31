import {equipment} from '../sim/action/loadout'
import type {Item} from '../sim/action/loadout'
import type {Controls} from '../core/input'
import type {Game} from '../sim/game'

// Original silhouettes share a view box so the selector stays still as the
// player cycles between the five weapon silhouettes.
const icons:Record<Item,string>={
  revolver:'M14 7h6V5h4v2h9v2h17v6H33v3h-4l-4 5h-4l-2-4h-2l-2 10H6l4-13v-5H7V7zm7 11v3h3l2-3z',
  shotgun:'M2 20l12-6 4-4h36v4H38v4H23l-6 2-2-2-3 5-10 4zM30 7h21v2H30z',
  rifle:'M2 12h12l3-3h11V5h8v4h9v2h9v3h-9v2H34l3 9-7 2-4-10h-4l-2 8h-6l2-9-6 2-8 3z',
  rpg:'M1 8l7 3h30l3-3h6l8 6-8 5h-6l-3-2H26v5h-4v-5h-4l-1 8h-6l1-8H8l-7 3z',
  molotov:'M19 28v-9l5-5v-4h7v4l5 5v9zM26 8c-4-5 4-4 3-8 2 2 3 3 3 5l3-2q-.1 6-9 5zM22 20v4h11v-4z',
  p9:'M12 9h5V6h17v4h16v5H33v3h-4l-3 9H15l3-12H9zM18 19h4v3h-3z',
  vp45:'M10 8h6V5h18v3h16v6H34v3h-3l-4 10H16l3-13H8zM19 19h4v4h-4z',
  desertHawk:'M8 7h8V4h19v3h16v7H36v3h-4l-5 11H14l4-14H6zM20 18h5v5h-5z',
  autoShotgun:'M2 18l12-5 3-4h34v3H39v4H24l-7 3-2-3-4 5-9 3zM31 5h19v3H31z',
  drumShotgun:'M2 20l12-6 4-4h30v4H40v4H26l-5 2-2-2v8H9l4-14H6zM28 4h16v3H28z',
  smg9:'M10 10h6l4-4h20v4h12v5H36v3h-3l-2 9h-8l2-10H17l-3 8H7l4-14zM20 18h4v6h-4z',
  vecktor:'M8 9h7L19 5h18v4h14v5H38v3h-4l-3 10h-9l3-11H16l-4 8H5l4-14zM21 18h4v7h-5z',
  carbine:'M3 12h12l3-3h10V6h7v3h9v3h8v2h-9v2H35l3 8-6 2-4-9h-4l-2 8h-6l2-8H9l-3 6H3z',
  dmr:'M2 13h13l3-3h9V5h8v4h9v2h9v3h-9v2H36l3 8-7 2-4-9h-4l-2 7h-6l2-8H9l-3 5H2z',
  akRelic:'M3 11h12l3-3h11V6h7v3h10v3h8v2h-9l-4 8-7 2-3-9h-4l-3 9h-6l3-9H9l-3 6H3z',
  sniper:'M1 14h14l2-2h8V7h7v3h22v3h-9v2H37l3 7-6 2-4-8h-5l-2 7h-6l2-8H8l-3 5H1z',
  mg:'M2 11h11l3-3h10V6h8v3h9v3h9v2h-9v3H36v3h-5l-3 7h-8l3-10H12l-3 8H3l3-12H2zM14 20h10v5H14z',
}
export const weaponIcon=(id:Item)=>'<svg viewBox="0 0 56 32" aria-hidden="true"><path fill-rule="evenodd" d="'+icons[id]+'"/></svg>'
export class EquipmentHUD {
  private card=document.createElement('button')
  private strip=document.createElement('div')
  private icon=document.createElement('span')
  private title=document.createElement('strong')
  private count=document.createElement('b')
  private label=document.createElement('small')
  private slot=-1
  private pad=false
  private ownedKey=''
  constructor(){
    this.card.id='equipment'
    this.card.hidden=true
    this.card.append(this.icon,this.title,this.count,this.label)
    this.card.onpointerdown=e=>e.preventDefault()
    this.strip.id='equipmentStrip'
    this.strip.hidden=true
    document.getElementById('info')!.append(this.card)
    document.getElementById('interface')!.append(this.strip)
  }
  draw(g:Game,input:Controls,ready:boolean){
    const kit=g.combat.kit
    this.card.hidden=!ready
    this.strip.hidden=!ready||kit.reveal<=0
    if(!ready)return
    const owned=kit.ownedSlots()
    const ownedKey=owned.join(',')
    if(this.slot!==kit.slot||this.pad!==input.gamepad||this.ownedKey!==ownedKey){
      this.slot=kit.slot
      this.pad=input.gamepad
      if(this.ownedKey!==ownedKey){
        this.ownedKey=ownedKey
        this.strip.replaceChildren(...owned.map(i=>{const s=document.createElement('span');s.innerHTML=weaponIcon(equipment[i].id);return s}))
      }
      this.card.onclick=()=>{
        input.down('TouchCycle')
        input.up('TouchCycle')
        input.canvas.focus({preventScroll:true})
      }
      this.title.textContent=kit.item.name
      this.card.setAttribute('aria-label',kit.item.name+' · Select next item')
      this.icon.innerHTML=weaponIcon(kit.item.id)
      this.strip.classList.toggle('pad',this.pad)
      const at=owned.indexOf(kit.slot)
      for(const [i,el] of [...this.strip.children].entries())el.classList.toggle('selected',i===at)
    }
    const label=!kit.count?'Reloading':this.pad?'D-pad  ←  →':'Scroll wheel'
    if(this.label.textContent!==label)this.label.textContent=label
    const count='<b>'+kit.count+'</b><s>'+kit.item.capacity+'</s>'
    if(this.count.innerHTML!==count)this.count.innerHTML=count
    this.card.style.setProperty('--stock',String(kit.count?kit.count/kit.item.capacity:kit.refill))
    this.card.classList.toggle('refill',!kit.count)
  }
}
