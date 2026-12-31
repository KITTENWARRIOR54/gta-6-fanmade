import './economy.css'
import {clamp,dist,round} from '../core/math'
import type {Game} from '../sim/game'
import type {Controls} from '../core/input'
import {equipment} from '../sim/action/loadout'
import {
  GAS_STATIONS,GUN_SHOPS,HOMES,ITEMS,SHELL_COMPANIES,STOLEN_GUNS,WEED_PACKS,
} from '../sim/economy'
import type {PendingTrade} from '../sim/economy'
import {
  BRICK_PRICE,MARKET_REFRESH_COST,MAX_TRUNK_WEIGHT,STOVE_CAPACITIES,
  STRAIN_BY_ID,WEED_GRAMS_LB,WEED_UNITS,WEED_UNIT_BY_ID,
  strainCbd,strainThc,type DealerOffer,type DealerStock,type MarketMode,
} from '../sim/drugs'
import {showroom} from '../sim/fleet'
import {models} from '../sim/vehicle'
import {dealership as DEALERSHIP} from '../world/dealership'

const money=(n:number)=>'$'+round(n).toLocaleString('en-US')
const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const trim=(n:number)=>Number.isInteger(n)?String(n):n.toFixed(1)
const payText:Record<string,string>={
  'amazon-loader':'$45–95 per box','pizza-run':'$350–800 a run','tow-operator':'$320–620 a tow',
  'security-rounds':'$80 a post','street-cleaner':'$60 a point','valet':'$90 a car',
}
const KIND_ICON:Record<string,string>={
  weed:'❦',flour:'▤',lighter:'▮',wrap:'⌇',brick:'▰',syrup:'♜',
}
const MODE_LABEL:Record<MarketMode,string>={
  offline:'Local market',server:'Shared server market',host:'Room market · you host',guest:"Room market · host's stock",
}
const PHASE_LABEL:Record<string,string>={
  cook:'Cooking on the stove',pour:'Pouring into the brick mold',wrap:'Wrapping bricks',ready:'Wrapped & ready',
}
const STRAND_TAG:Record<string,string>={Sativa:'sat',Indica:'ind',Hybrid:'hyb'}
function fmtAmt(item:string,qty:number){return item.startsWith('weed:')?`${trim(qty)}g`:`×${qty}`}

interface TradeDraft {
  money:string;moneyNote:string;reqMoney:string;reqNote:string
  giveItem:string;giveQty:string;giveNote:string
  sellItem:string;sellQty:string;sellPrice:string
}
const freshTradeDraft=():TradeDraft=>({
  money:'',moneyNote:'',reqMoney:'',reqNote:'',giveItem:'',giveQty:'1',giveNote:'',sellItem:'',sellQty:'1',sellPrice:'',
})
interface ListDraft {strain:string;unit:string;price:string}
interface ItemDraft {item:string;qty:string;price:string}

/** Phone (Z / aux-bar button), pockets (X), economy shop dialogs, dealer
 * counters, home kitchens & laptop, trunk panel, trade dialog, the trade inbox
 * and the carried-pound strip. Command routing lives here so HUD can hand it
 * keys before the armory: Z toggles the phone unless the mouse sights are held,
 * X toggles pockets unless the quick wheel or the tape-deck beat owns it. */
export class EconomyUI {
  private phone:HTMLDivElement
  private pockets:HTMLDivElement
  private shopEl:HTMLDivElement
  private fx:HTMLDivElement
  private eyes:SVGElement|null=null
  private tint:HTMLElement|null=null
  private smokeHud:HTMLDivElement
  private smokeHudSig=''
  private inbox:HTMLDivElement
  private carryStrip:HTMLDivElement
  private app='home'
  private sig=''
  private phoneSig=''
  private inboxSig=''
  private carrySig=''
  private rollCompany='backwoods'
  private rollFlavor:string=SHELL_COMPANIES[0].flavors[0]
  private rollGrams=1
  private rollStrain=''
  private qtyChoice=new Map<string,number>()
  private homeTab:'kitchen'|'orders'|'safe'='kitchen'
  private lastHome=''
  private listDraft:ListDraft|null=null
  private itemDraft:ItemDraft|null=null
  private tradeDraft:TradeDraft=freshTradeDraft()
  private tradeDraftPeer=''
  private liveAt=0
  constructor(private g:Game,private controls:Controls){
    const mk=(id:string)=>{
      const d=document.createElement('div')
      d.className='ecoPanel';d.id=id;d.hidden=true
      document.body.append(d);return d
    }
    this.phone=mk('phonePanel');this.pockets=mk('pocketsPanel');this.shopEl=mk('shopDialog')
    // aux-bar entry points (touch parity with Z/X)
    const aux=document.getElementById('auxBar')
    if(aux){
      const mkBtn=(id:string,label:string,aria:string,run:()=>void)=>{
        const b=document.createElement('button')
        b.type='button';b.className='auxBtn';b.id=id;b.textContent=label
        b.setAttribute('aria-label',aria);b.hidden=true
        b.onclick=run
        aux.append(b)
      }
      mkBtn('phoneBtn','Phone','Open phone',()=>this.togglePhone())
      mkBtn('pocketBtn','Pack','Open pockets',()=>this.togglePockets())
    }
    // drug overlay: soft-focus tint + red eye outlines, created once
    this.fx=document.createElement('div')
    this.fx.id='drugFx';this.fx.hidden=true
    this.fx.innerHTML='<div class="tint"></div><svg class="eyes" viewBox="0 0 200 100" aria-hidden="true">'
      +'<path d="M10 46 Q48 22 92 46 Q48 66 10 46Z" fill="#ff2a3c14" stroke="#ff2a3c" stroke-width="4"/>'
      +'<path d="M108 46 Q152 22 190 46 Q152 66 108 46Z" fill="#ff2a3c14" stroke="#ff2a3c" stroke-width="4"/>'
      +'<circle cx="50" cy="46" r="9" fill="none" stroke="#ff2a3c" stroke-width="3"/>'
      +'<circle cx="150" cy="46" r="9" fill="none" stroke="#ff2a3c" stroke-width="3"/>'
      +'<circle cx="50" cy="46" r="3.4" fill="#ff2a3c"/><circle cx="150" cy="46" r="3.4" fill="#ff2a3c"/></svg>'
    this.eyes=this.fx.querySelector('.eyes')
    this.tint=this.fx.querySelector('.tint')
    document.getElementById('interface')!.append(this.fx)
    // Smoking session strip: joint name, puffs taken / required, high meter.
    this.smokeHud=document.createElement('div')
    this.smokeHud.id='smokeHud';this.smokeHud.hidden=true
    document.body.append(this.smokeHud)
    // fuel gauge inside the dash cluster
    const cluster=document.getElementById('cluster')
    if(cluster&&!document.getElementById('fuelRow')){
      const row=document.createElement('div')
      row.id='fuelRow'
      row.innerHTML='<span>FUEL</span><div id="fuelBar"><i></i></div>'
      cluster.append(row)
    }
    // overlays outside the panels: trade inbox + carried load strip
    this.inbox=document.createElement('div')
    this.inbox.id='tradeInbox';this.inbox.hidden=true
    document.body.append(this.inbox)
    this.carryStrip=document.createElement('div')
    this.carryStrip.id='carryStrip';this.carryStrip.hidden=true
    document.body.append(this.carryStrip)
    this.phone.addEventListener('click',e=>this.onClick(e,this.phoneClick))
    this.pockets.addEventListener('click',e=>this.onClick(e,this.pocketClick))
    this.shopEl.addEventListener('click',e=>this.onClick(e,this.shopClick))
    this.shopEl.addEventListener('input',e=>this.onShopField(e))
    this.shopEl.addEventListener('change',e=>this.onShopField(e))
    this.pockets.addEventListener('input',e=>this.onPocketField(e))
    this.inbox.addEventListener('click',e=>this.onClick(e,this.inboxClick))
    this.carryStrip.addEventListener('click',e=>this.onClick(e,this.carryClick))
  }
  private onClick(e:Event,fn:(act:string)=>void){
    const t=(e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if(t?.dataset.act)fn(t.dataset.act)
  }
  private get econ(){return this.g.econ}
  private syncTyping(){
    this.controls.chatTyping=!this.phone.hidden||!this.pockets.hidden||!!this.econ.shop
  }
  // ---- toggles -------------------------------------------------------------
  togglePhone(){
    this.phone.hidden=!this.phone.hidden
    if(!this.phone.hidden){this.pockets.hidden=true;this.app='home';this.renderPhone()}
    this.syncTyping()
    this.g.cue('phone')
  }
  togglePockets(){
    this.pockets.hidden=!this.pockets.hidden
    if(!this.pockets.hidden){this.phone.hidden=true;this.listDraft=null;this.itemDraft=null;this.renderPockets()}
    this.syncTyping()
    this.g.cue('latch')
  }
  command(k:string,armoryOpen:boolean,beatActive:boolean){
    if(k==='KeyZ'){
      if(this.controls.has('Look'))return false // mouse sights held: Z stays aim
      this.togglePhone();return true
    }
    if(k==='KeyX'){
      if(!this.pockets.hidden){this.togglePockets();return true}
      if(!this.phone.hidden){this.togglePhone();return true}
      if(this.econ.shop){this.closeShop();return true}
      if(armoryOpen||beatActive)return false
      this.togglePockets();return true
    }
    if(k==='Escape'){
      if(!this.phone.hidden){this.togglePhone();return true}
      if(!this.pockets.hidden){this.togglePockets();return true}
      if(this.econ.shop){this.closeShop();return true}
    }
    return false
  }
  closeShop(){
    this.econ.shop=null
    this.econ.trunkShopId=null
    this.econ.tradePeer=null
    this.shopEl.hidden=true
    this.sig='';this.lastHome=''
    this.syncTyping()
    this.g.cue('latch')
  }
  // ---- frame update ---------------------------------------------------------
  /** True while a shop dialog owns the screen (HUD early-outs like garage). */
  draw(){
    const now=performance.now()
    if(now-this.liveAt>200){this.liveAt=now;this.econ.liveTick()}
    const phoneOpen=!this.phone.hidden
    if(phoneOpen)this.refreshPhoneLive()
    const shop=this.econ.shop
    this.shopEl.hidden=!shop
    if(shop){
      this.controls.chatTyping=true
      const sig=this.shopSig(shop)
      if(sig!==this.sig){this.sig=sig;this.renderShop()}
      this.tickCountdowns()
      return true
    }
    this.sig=''
    if(phoneOpen)this.tickCountdowns()
    return false
  }
  private redrawShop(){
    const s=this.econ.shop
    if(!s)return
    this.renderShop()
    this.sig=this.shopSig(s)
    this.tickCountdowns()
  }
  /** Drug overlay + HUD tweaks + always-on overlays. Called by HUD each frame. */
  drawFx(){
    const g=this.g,e=g.econ
    // High strength rises on every puff (e.highStrength), scaling the blur,
    // tint and eye overlay continuously as the joint burns.
    const strength=clamp(e.highStrength,0,1)
    const high=strength>0.01
    const drunk=e.drunkT>0
    const on=high||drunk
    this.fx.hidden=!on
    if(on){
      this.fx.classList.toggle('high',high)
      this.fx.classList.toggle('drunk',drunk)
    }
    if(this.eyes){
      const wantEye=high?String(clamp(.22+.78*strength,0,1)):''
      if(this.eyes.style.opacity!==wantEye)this.eyes.style.opacity=wantEye
    }
    if(this.tint){
      const wantTint=drunk?'':high?String(clamp(.12+.88*strength,0,1)):''
      if(this.tint.style.opacity!==wantTint)this.tint.style.opacity=wantTint
    }
    const canvas=this.controls.canvas
    const want=high
      ?`blur(${(.65+2.5*strength).toFixed(2)}px) saturate(${(1.08+.42*strength).toFixed(2)}) brightness(${(1.01+.09*strength).toFixed(2)})`
      :drunk?'blur(1.1px) sepia(.45) hue-rotate(-18deg) saturate(1.25)':''
    if(canvas.style.filter!==want)canvas.style.filter=want
    const iface=document.getElementById('interface')
    if(iface){
      const sway=drunk?`rotate(${Math.sin(g.time*.9)*.7}deg) translateY(${Math.sin(g.time*.6)*3}px)`:''
      if(iface.style.transform!==sway)iface.style.transform=sway
    }
    const bar=document.querySelector('#fuelBar i') as HTMLElement|null
    const ride=g.ride
    if(bar&&ride){
      const f=clamp(ride.fuel,0,100)
      bar.style.transform=`scaleX(${f/100})`
      bar.parentElement?.classList.toggle('low',f<18)
    }
    this.drawSmokeHud()
    this.drawInbox()
    this.drawCarryStrip()
  }
  private drawSmokeHud(){
    const g=this.g,sm=g.econ.smoke
    if(!sm){
      if(!this.smokeHud.hidden){this.smokeHud.hidden=true;this.smokeHud.innerHTML='';this.smokeHudSig=''}
      return
    }
    const pct=Math.round(sm.high*100)
    const sig=`${sm.key}|${sm.puffs}|${sm.totalPuffs}|${pct}|${g.ride?'drive':'foot'}`
    if(sig===this.smokeHudSig)return
    this.smokeHudSig=sig
    this.smokeHud.hidden=false
    this.smokeHud.innerHTML=`<div class="smokeCard"><div class="smokeHead"><b>${esc(sm.name)}</b><span>${esc(sm.strainName)}</span></div>`
      +`<div class="smokeMeter"><i style="width:${pct}%"></i></div>`
      +`<div class="smokeMeta"><span>Puffs <b>${sm.puffs}/${sm.totalPuffs}</b></span><span>High <b>${pct}%</b></span>`
      +`<span>${g.ride?'Hop out to puff':'Use · take a puff'}</span></div></div>`
  }
  private drawInbox(){
    const e=this.econ
    const all=[...e.pendingTrades.values()]
    const sig=all.map(p=>`${p.id}:${p.peerName}:${p.status}:${p.paid??''}`).join('|')
    if(sig===this.inboxSig)return
    this.inboxSig=sig
    const incoming=e.incomingTrades()
    const awaiting=all.filter(p=>p.direction==='in'&&p.status==='awaiting-delivery')
    const outgoing=all.filter(p=>p.direction==='out'&&p.status==='pending')
    if(!incoming.length&&!awaiting.length&&!outgoing.length){this.inbox.hidden=true;this.inbox.innerHTML='';return}
    let html='<div class="ecoInboxTitle">Trade inbox</div>'
    for(const p of incoming){
      if(p.wire.kind==='request-money'){
        html+=`<div class="ecoInboxRow"><div class="grow"><b>${esc(p.peerName)}</b> asks for <b class="cash">${money(p.wire.amount)}</b>${p.wire.note?`<small>${esc(p.wire.note)}</small>`:''}</div>`
          +`<button type="button" class="ecoBtn good sm" data-act="tradeAccept:${esc(p.id)}">Pay</button>`
          +`<button type="button" class="ecoBtn ghost sm" data-act="tradeDecline:${esc(p.id)}">Decline</button></div>`
      }else if(p.wire.kind==='sell-item'){
        html+=`<div class="ecoInboxRow"><div class="grow"><b>${esc(p.peerName)}</b> offers ${esc(e.tradeItemLabel(p.wire.item))} <i>${fmtAmt(p.wire.item,p.wire.qty)}</i> for <b class="cash">${money(p.wire.price)}</b></div>`
          +`<button type="button" class="ecoBtn good sm" data-act="tradeAccept:${esc(p.id)}">Buy</button>`
          +`<button type="button" class="ecoBtn ghost sm" data-act="tradeDecline:${esc(p.id)}">Decline</button></div>`
      }
    }
    for(const p of awaiting){
      const what=p.wire.kind==='sell-item'?`${esc(e.tradeItemLabel(p.wire.item))} ${fmtAmt(p.wire.item,p.wire.qty)}`:'goods'
      html+=`<div class="ecoInboxRow awaiting"><div class="grow"><b>${esc(p.peerName)}</b> · paid ${money(p.paid??0)}<small>Waiting for ${what} — refunded if it times out</small></div></div>`
    }
    for(const p of outgoing){
      if(p.wire.kind==='request-money'){
        html+=`<div class="ecoInboxRow"><div class="grow"><b>${esc(p.peerName)}</b> · you asked for <b class="cash">${money(p.wire.amount)}</b><small>Waiting for an answer</small></div>`
      }else if(p.wire.kind==='sell-item'){
        html+=`<div class="ecoInboxRow"><div class="grow"><b>${esc(p.peerName)}</b> · you offered ${esc(e.tradeItemLabel(p.wire.item))} ${fmtAmt(p.wire.item,p.wire.qty)} for <b class="cash">${money(p.wire.price)}</b><small>Waiting for an answer</small></div>`
      }else continue
      html+=`<button type="button" class="ecoBtn ghost sm" data-act="tradeCancel:${esc(p.id)}">Withdraw</button></div>`
    }
    this.inbox.innerHTML=html
    this.inbox.hidden=false
  }
  private drawCarryStrip(){
    const e=this.econ,c=e.carry
    const trunk=e.trunkCarNear()
    const sig=c?`${c.strain}|${trunk?.open?'open':'closed'}`:''
    if(sig===this.carrySig)return
    this.carrySig=sig
    if(!c){this.carryStrip.hidden=true;this.carryStrip.innerHTML='';return}
    const s=STRAIN_BY_ID.get(c.strain)
    this.carryStrip.hidden=false
    this.carryStrip.innerHTML=`<span class="ecoCarryIco">◈</span><div class="grow"><b>${esc(s?.name??c.strain)} pound</b><small>${c.grams}g in hand · slower on foot · one at a time${trunk?.open?'':' · open a boot lid to load'}</small></div>`
      +(trunk?.open?`<button type="button" class="ecoBtn good sm" data-act="carryStow">Load into trunk</button>`:'')
      +`<button type="button" class="ecoBtn ghost sm" data-act="carryDrop">Set down</button>`
  }
  private inboxClick=(act:string)=>{
    const [ns,...rest]=act.split(':');const id=rest.join(':')
    const e=this.econ
    if(ns==='tradeAccept')e.respondTrade(id,true)
    else if(ns==='tradeDecline')e.respondTrade(id,false)
    else if(ns==='tradeCancel')e.cancelTrade(id)
    this.inboxSig='-';this.drawInbox();this.sig=''
  }
  private carryClick=(act:string)=>{
    const e=this.econ
    if(act==='carryDrop')e.stashCarriedPound()
    else if(act==='carryStow'){
      const trunk=e.trunkCarNear()
      if(trunk?.open)e.stowCarriedInTrunk(trunk.car.id)
      else this.g.say('No open trunk','Stand at the open boot lid or pickup bed first.',2.5)
    }
    // Force a redraw: '' is the "nothing carried" signature, so use a sentinel.
    this.carrySig='-';this.drawCarryStrip()
    if(!this.pockets.hidden)this.renderPockets()
  }
  // ---- live countdowns (phone, shop) ---------------------------------------------
  private tickCountdowns(){
    const now=Date.now()
    document.querySelectorAll<HTMLElement>('[data-cd-until]').forEach(el=>{
      const until=Number(el.dataset.cdUntil)||0
      const rem=Math.max(0,until-now)
      let text:string
      if(rem<=0)text=el.dataset.cdDone??'Ready'
      else{
        const s=Math.ceil(rem/1000)
        text=(el.dataset.cdPrefix??'')+`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`
      }
      if(el.textContent!==text)el.textContent=text
    })
    document.querySelectorAll<HTMLElement>('[data-progress-start]').forEach(el=>{
      const a=Number(el.dataset.progressStart)||0,b=Number(el.dataset.progressEnd)||0
      const f=b>a?clamp((now-a)/(b-a),0,1):1
      el.style.transform=`scaleX(${f.toFixed(3)})`
    })
  }
  // ---- shop dialog ---------------------------------------------------------------
  private shopSig(shop:string){
    const e=this.econ,g=this.g
    const base=[
      shop,Math.round(g.funds*100),ride0(g),e.market.rotation,e.market.nextRefreshAt,e.market.updatedAt,
      e.carry?e.carry.strain:'',e.trunkShopId??'',e.tradePeer?.id??'',g.combat.kit.saveOwned().join(','),
    ]
    if(shop.startsWith('trade:')){
      return base.concat([...e.pendingTrades.values()].map(p=>p.id+p.status+(p.paid??'')).sort().join(',')).join('#')
    }
    base.push(String(e.rev),
      [...e.inv.entries()].map(([key,v])=>key+v).sort().join('|'),
      [...e.weedStrains.entries()].map(([key,v])=>key+v).sort().join('|'),
      String(e.safeCash),[...e.safeItems.entries()].map(([key,v])=>key+v).sort().join('|'),
      [...e.homeOwned].join(','),Object.values(e.homePaid).join(','),JSON.stringify(e.listing),
      e.acceptedGangOrder?.id??'',e.acceptedGangOrder?.qty??'',this.homeTab,e.tradePeer?.name??'')
    return base.join('#')
  }
  private head(title:string,sub:string,extra=''){
    return `<div class="ecoBar"><div><h2>${title}</h2><div class="sub">${sub}</div></div><div class="ecoHeadRight">${extra}<span class="ecoCash">${money(this.g.funds)}</span><button type="button" class="ecoBtn ghost" data-act="close" aria-label="Close">✕</button></div></div>`
  }
  private row(name:string,detail:string,btn:string,thumb=''){
    return `<div class="ecoRow">${thumb}<div class="grow"><div class="nm">${name}</div><div class="dt">${detail}</div></div>${btn}</div>`
  }
  private renderShop(){
    const e=this.econ,shop=e.shop!
    let html=''
    if(shop==='guns')html=this.renderGuns()
    else if(shop==='dealer')html=this.renderDealership()
    else if(shop==='gas')html=this.renderGas()
    else if(shop.startsWith('home:')){
      const id=shop.slice(5)
      const home=HOMES.find(h=>h.id===id)
      if(!home)html=this.head('Home','That address is not on the books')
      else if(!e.safeAccess(home)){this.lastHome='';html=this.renderHomeGate(home)}
      else{
        if(id!==this.lastHome){this.lastHome=id;this.homeTab='kitchen'}
        html=this.renderHome(id)
      }
    }
    else if(shop.startsWith('safe:')){this.lastHome='';html=this.renderSafe(shop.slice(5))}
    else if(shop.startsWith('dealer:')){this.lastHome='';html=this.renderDealerCorner(shop.slice(7))}
    else if(shop==='trunk'){this.lastHome='';html=this.renderTrunk()}
    else if(shop.startsWith('trade:')){this.lastHome='';html=this.renderTrade(shop.slice(6))}
    else html=this.head('Shop','Nothing behind this counter')+'<div class="ecoNote">Try another spot.</div>'
    const wide=shop.startsWith('dealer:')||shop.startsWith('trade:')||shop==='trunk'||shop.startsWith('home:')
    this.shopEl.innerHTML=`<div class="ecoCard${wide?' ecoCardWide':''}">${html}</div>`
  }
  private renderGuns(){
    const g=this.g
    const shopName=GUN_SHOPS.reduce((a,s)=>dist(g.p,s)<dist(g.p,a)?s:a,GUN_SHOPS[0]).name
    return this.head(shopName,'Licensed dealer · cash on the barrelhead')+equipment.filter(x=>x.price>0).map(x=>{
      const owned=g.combat.kit.owns(x.id)
      const note=x.cls==='sniper'?'One-tap chest/head · huge vehicle damage':x.id==='rpg'?'OP — handle with care'
        :x.cls==='mg'?'Very fast fire · light show included':x.cls==='shotgun'?'Spreads 7 pellets':x.cls
      return this.row(x.name,`${note} · ${x.capacity} rounds`,owned?'<span class="ecoBtn good" style="pointer-events:none">Owned</span>'
        :`<button type="button" class="ecoBtn" data-act="buyGun:${x.id}">Buy ${money(x.price)}</button>`)
    }).join('')
  }
  private renderDealership(){
    const g=this.g
    let html=this.head(DEALERSHIP.name,'Across from Motor Works · tell him we sent you')
    html+='<div class="ecoNote">“Hi, how are you doing today? Looking for something fast, or just browsing the floor?”<br>New models land on the floor as they arrive — the current range below is ready to drive out today.</div>'
    html+=showroom.map(s=>{
      const owned=g.fleet.owned(g,s.kind),locked=g.fleet.locked(g,s.kind)
      const btn=locked?'<span class="ecoNote">Race unlock</span>'
        :owned?`<button type="button" class="ecoBtn" data-act="buyCar:${s.kind}">Take car</button>`
        :`<button type="button" class="ecoBtn" data-act="buyCar:${s.kind}">Buy ${money(s.price)}</button>`
      return this.row(models[s.kind].name,s.blurb,btn)
    }).join('')
    return html
  }
  private renderGas(){
    const g=this.g,e=this.econ
    const car=g.ride??g.home
    const fuel=car?Math.round(car.fuel):0
    const gallons=Math.max(0,(100-fuel)/10)
    const cost=Math.ceil(gallons*4.2)
    const station=GAS_STATIONS.reduce((a,s)=>dist(g.p,s)<dist(g.p,a)?s:a,GAS_STATIONS[0])
    const flavors=e.slushyFlavors()
    let html=this.head(esc(station.name),'Fuel · mart · slushy machine')
    html+=`<div class="ecoRow"><div class="grow"><div class="nm">Fuel tank</div><div class="dt">${car?fuel+'% · '+gallons.toFixed(1)+' gal to full':'No car at the pump'}</div></div><button type="button" class="ecoBtn" data-act="fuel">Fill up ${money(cost)}</button></div>`
    html+='<div class="ecoSect">Mart</div>'
    html+=this.row('Crisps','Salty snack','<button type="button" class="ecoBtn" data-act="buyItem:chips:1">Buy $2</button>')
    html+=this.row('Candy bar','Sugar rush','<button type="button" class="ecoBtn" data-act="buyItem:candy:1">Buy $1.50</button>')
    html+=this.row('Cola','Ice cold','<button type="button" class="ecoBtn" data-act="buyItem:soda:1">Buy $2</button>')
    html+=this.row('Sprite 500ml','Fizzy — mixes well','<button type="button" class="ecoBtn" data-act="buyItem:sprite:1">Buy $2.50</button>')
    html+=this.row('Foam cups','Stack two for a double','<button type="button" class="ecoBtn" data-act="buyItem:cup:1">Buy $1</button>')
    html+=this.row('Lighter','Lights one kitchen stove batch · have ×'+e.count('lighter'),
      '<div class="ecoBtns"><button type="button" class="ecoBtn" data-act="buyItem:lighter:1">Buy $3</button><button type="button" class="ecoBtn" data-act="buyItem:lighter:5">×5 · $15</button></div>')
    for(const f of flavors)html+=this.row('Slushy · '+esc(f),'Machine special today',`<button type="button" class="ecoBtn" data-act="buyItem:slushy:${esc(f)}:1">Buy $3.50</button>`)
    html+='<div class="ecoSect">Shells &amp; wraps</div>'
    for(const c of SHELL_COMPANIES)html+=this.row(`${c.name} wraps`,c.flavors.join(' · '),`<button type="button" class="ecoBtn" data-act="buyItem:shell:${c.id}:1">Buy $${c.price}</button>`)
    return html
  }
  /** Cash + items storage, shared by the old safe panel and the home hub tab. */
  private safeBody(){
    const e=this.econ
    let html=`<div class="ecoSect">Cash · ${money(e.safeCash)} in the safe</div>`
    html+='<div class="ecoRow"><div class="grow"><div class="nm">Deposit</div><div class="dt">Cash in hand '+money(this.g.funds)+' · max $750,000</div></div><div class="ecoBtns">'
    for(const n of [1000,10000,50000])html+=`<button type="button" class="ecoBtn sm" data-act="depCash:${n}">$${n/1000}k</button>`
    html+='<button type="button" class="ecoBtn sm" data-act="depCash:all">All</button></div></div>'
    html+='<div class="ecoRow"><div class="grow"><div class="nm">Withdraw</div><div class="dt">Back to your pockets</div></div><div class="ecoBtns">'
    for(const n of [1000,10000,50000])html+=`<button type="button" class="ecoBtn sm" data-act="wdCash:${n}">$${n/1000}k</button>`
    html+='<button type="button" class="ecoBtn sm" data-act="wdCash:all">All</button></div></div>'
    html+='<div class="ecoSect">In the safe</div>'
    const safeRows=[...e.safeItems.entries()].filter(([,n])=>n>0)
    html+=safeRows.length?safeRows.map(([id,n])=>`<div class="ecoRow"><div class="grow"><div class="nm">${esc(e.nameFor(id))}</div><div class="dt">×${n}</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="wdItem:${esc(id)}">Take 1</button>${n>1?`<button type="button" class="ecoBtn sm ghost" data-act="wdItemAll:${esc(id)}">Take all</button>`:''}</div></div>`).join('')
      :'<div class="ecoNote">Nothing stored yet.</div>'
    html+='<div class="ecoSect">From your pockets</div>'
    const invRows=[...e.inv.entries()].filter(([id,n])=>n>0&&id!=='weed')
    html+=invRows.length?invRows.map(([id,n])=>`<div class="ecoRow"><div class="grow"><div class="nm">${esc(e.nameFor(id))}</div><div class="dt">×${n}</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="depItem:${esc(id)}">Store 1</button>${n>1?`<button type="button" class="ecoBtn sm ghost" data-act="depItemAll:${esc(id)}">Store all</button>`:''}</div></div>`).join('')
      :'<div class="ecoNote">Pockets have no loose items.</div>'
    return html
  }
  private renderSafe(homeId:string){
    const home=HOMES.find(h=>h.id===homeId)
    if(!home)return this.head('Safe','Home not found')
    return this.head('Safe · '+esc(home.name),'Cash up to $750,000 · valuables stay put')+this.safeBody()
  }
  // ---- home hub: kitchen, laptop orders, safe -------------------------------------
  /** Front-door purchase page for a home you do not own or pay on yet. */
  private renderHomeGate(home:(typeof HOMES)[number]){
    const e=this.econ
    let html=this.head(esc(home.name),`${money(home.price)} · ${home.floors===2?'Two-storey':'Single-storey'} house · porch kitchen & safe`)
    html+='<div class="ecoNote">This house is on the market. Buy it outright or put down the 3% deposit to start paying it off — once you are on the deed, the door opens to the kitchen, stove, laptop and safe.</div>'
    html+='<div class="ecoRow"><div class="grow"><div class="nm">Asking price</div><div class="dt">'+money(home.price)+' · deposit '+money(e.rentPayment(home))+' (3%)</div></div><div class="ecoBtns">'
      +`<button type="button" class="ecoBtn ghost" data-act="payHome:${home.id}">Pay ${money(e.rentPayment(home))}</button>`
      +`<button type="button" class="ecoBtn good" data-act="buyHome:${home.id}">Buy ${money(home.price)}</button></div></div>`
    return html
  }
  private renderHome(homeId:string){
    const home=HOMES.find(h=>h.id===homeId)
    if(!home)return this.head('Home','That address is not on the books')
    const tabs:[typeof this.homeTab,string,string][]=[
      ['kitchen','Kitchen','Stove & counter'],['orders','Laptop','Gang orders'],['safe','Safe','Cash & valuables'],
    ]
    let html=this.head(esc(home.name),'Every house comes with a stove and a laptop on the kitchen counter')
    html+='<div class="ecoTabs">'+tabs.map(([id,label,sub])=>`<button type="button" class="ecoTab${this.homeTab===id?' on':''}" data-act="homeTab:${id}"><b>${label}</b><small>${sub}</small></button>`).join('')+'</div>'
    if(this.homeTab==='kitchen')html+=this.renderKitchen(homeId)
    else if(this.homeTab==='orders')html+=this.renderOrders()
    else html+=this.safeBody()
    return html
  }
  private renderKitchen(homeId:string){
    const e=this.econ,g=this.g
    e.advanceKitchen(homeId)
    const k=e.kitchenFor(homeId),cap=e.stoveCapacity(homeId),cost=e.stoveUpgradeCost(homeId)
    const flour=e.count('flour'),lighters=e.count('lighter'),bricks=e.count('brick')
    const b=k.batch
    let html='<div class="ecoSubCard"><div class="ecoSubHead"><div><div class="nm">Stove · tier '+Math.min(k.tier+1,STOVE_CAPACITIES.length)+' of '+STOVE_CAPACITIES.length+'</div><div class="dt">Cooks up to '+cap+' brick'+(cap>1?'s':'')+' at a time</div></div>'
    if(cost!=null)html+=`<button type="button" class="ecoBtn sm" data-act="upgradeStove:${homeId}" ${g.funds<cost?'disabled':''}>Upgrade · ${money(cost)}</button>`
    else html+='<span class="ecoTag done">Top tier</span>'
    html+='</div>'
    html+='<div class="ecoNote">Upgrades widen the stove: $2,500 → $4,000 → $6,000 → $8,500 → $11,500 for batches of 2 → 3 → 4 → 5 → 6 bricks.</div></div>'
    html+='<div class="ecoSubCard">'
    if(!b){
      const want=Math.min(cap,flour)
      html+='<div class="nm">Nothing on the stove</div>'
      html+='<div class="dt">1 bag of black-market flour ($1,700) + 1 lighter makes 1 brick. Cook 2:00 → pour into the brick mold 0:45 → wrap 0:10.</div>'
      html+=`<div class="ecoBtns" style="margin-top:10px"><button type="button" class="ecoBtn good" data-act="cookStart:${homeId}" ${(flour<1||lighters<1)?'disabled':''}>Start cook · ${want} brick${want===1?'':'s'}</button></div>`
      if(flour<1||lighters<1)
        html+=`<div class="ecoNote">Missing: ${flour<1?'flour — dealers sell bags at $1,700':''}${flour<1&&lighters<1?' · ':''}${lighters<1?'a lighter — gas stations sell them for $3':''}.</div>`
    }else{
      html+=`<div class="ecoSubHead"><div><div class="nm">${b.bricks} brick${b.bricks>1?'s':''} · ${PHASE_LABEL[b.phase]}</div><div class="dt">${b.phase==='ready'?'Wrapped and waiting on the counter':'Keep this kitchen open — the timers run on the real clock'}</div></div>`
      html+=b.phase==='ready'?`<button type="button" class="ecoBtn good" data-act="takeCooked:${homeId}">Take ${b.bricks} brick${b.bricks>1?'s':''}</button>`
        :`<b class="ecoBigCd" data-cd-until="${b.stageEnd}" data-cd-done="Done">…</b>`
      html+='</div>'
      const step=(ph:string,label:string)=>{
        const order=['cook','pour','wrap','ready']
        const cur=order.indexOf(b.phase),mine=order.indexOf(ph)
        return `<span class="ecoStep${mine===cur?' on':mine<cur?' done':''}">${label}</span>`
      }
      html+='<div class="ecoSteps">'+step('cook','1 · Cook 2:00')+step('pour','2 · Pour into mold 0:45')+step('wrap','3 · Wrap 0:10')+(b.phase==='ready'?'<span class="ecoStep done">Ready</span>':'')+'</div>'
      html+=`<div class="ecoProgress"><i data-progress-start="${b.stageStart}" data-progress-end="${b.stageEnd}"></i></div>`
      if(b.phase==='ready')html+='<div class="ecoNote">Take the bricks into your pockets: sell them on the street for $3,500 each, or deliver a gang order for up to $5,000 per brick.</div>'
    }
    html+='</div>'
    html+=`<div class="ecoStats"><span>Flour <b>${flour}</b></span><span>Lighters <b>${lighters}</b></span><span>Bricks <b>${bricks}</b></span><span>Street value <b>${money(bricks*BRICK_PRICE)}</b></span></div>`
    return html
  }
  private renderOrders(){
    const e=this.econ
    e.ensureGangOrders()
    const o=e.acceptedGangOrder,brick=e.count('brick')
    let html='<div class="ecoSubCard ecoLaptop">'
    html+=`<div class="ecoSubHead"><div><div class="nm">Laptop · gang brick orders</div><div class="dt">Leads rotate in <span data-cd-until="${e.gangBoardExpiresAt()}" data-cd-done="a moment">…</span> · max 15 bricks per order</div></div><span class="ecoTag">${e.gangOrders.length} open</span></div>`
    if(o){
      html+=`<div class="ecoActiveOrder"><div class="nm">Active order · ${esc(o.gang)}</div><div class="dt">${o.qty} brick${o.qty>1?'s':''} · ${money(o.pricePerBrick)}/brick · ${money(o.total)} total</div><div class="dt">Meet in person at ${esc(o.meetName)} · you carry ${brick} brick${brick===1?'':'s'}</div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="gangRoute">Route to hand-off</button><button type="button" class="ecoBtn sm ghost" data-act="cancelGang">Drop order</button></div></div>`
    }else html+='<div class="ecoNote">No active order. Accept a lead below, cook the bricks, then meet the gang in person to hand them over for cash.</div>'
    for(const x of e.gangOrders){
      html+=`<div class="ecoRow"><div class="grow"><div class="nm">${esc(x.gang)} <span class="ecoTag">${x.qty} brick${x.qty>1?'s':''}</span></div><div class="dt">${money(x.pricePerBrick)}/brick · ${money(x.total)} total · meet at ${esc(x.meetName)}</div><div class="dt">Lead expires in <span data-cd-until="${x.expiresAt}" data-cd-done="expired">…</span></div></div><button type="button" class="ecoBtn sm good" data-act="acceptGang:${esc(x.id)}" ${o?'disabled':''}>Accept</button></div>`
    }
    return html+'</div>'
  }
  // ---- 60-dealer market: dealer counter ---------------------------------------------
  private renderDealerCorner(dealerId:string){
    const e=this.econ,g=this.g,d=e.findDealer(dealerId)
    if(!d)return this.head('Dealer','Nobody at this corner right now')+'<div class="ecoNote">The rotation moved on. Check the Dealers app for the new corners.</div>'
    let html=this.head(esc(d.name),`${esc(d.tagline)} · ${MODE_LABEL[e.marketMode]}`)
    html+=`<div class="ecoDealHead"><div><b>Rotation ${e.market.rotation}</b><div class="dt">Restocks in <span data-cd-until="${e.market.nextRefreshAt}" data-cd-done="a moment">…</span> · stock is shared${e.marketMode==='offline'?'':' across every player on this market'}</div></div><button type="button" class="ecoBtn sm" data-act="marketRefresh" ${(g.funds<MARKET_REFRESH_COST||e.refreshPending)?'disabled':''}>${e.refreshPending?'Restocking…':`Refresh now · ${money(MARKET_REFRESH_COST)}`}</button></div>`
    if(e.pendingMarketBuyCount>0)html+='<div class="ecoNote">Purchase pending with the market…</div>'
    if(!d.offers.length)html+='<div class="ecoNote">Sold out. Wait for the restock, refresh the market, or try another dealer.</div>'
    for(const offer of d.offers){
      const isPound=offer.kind==='weed'&&offer.unit==='pound'
      const max=isPound?1:offer.qty
      let qty=clamp(Math.floor(this.qtyChoice.get(offer.id)??1),1,Math.max(1,max))
      if(qty>max)qty=max
      this.qtyChoice.set(offer.id,qty)
      const total=offer.price*qty
      const thumb=offer.image?`<img class="ecoStrainThumb" src="${esc(offer.image)}" alt="" loading="lazy">`:`<span class="ecoKindIco">${KIND_ICON[offer.kind]??'▣'}</span>`
      const stock=offer.qty<=2?`<span class="ecoLow">Only ${offer.qty} left</span>`:`${offer.qty} in stock`
      html+=`<div class="ecoRow ecoOfferRow">${thumb}<div class="grow"><div class="nm">${esc(offer.label)}</div><div class="dt">${esc(offer.detail)}</div><div class="dt">${money(offer.price)} each${isPound?' · 454g pound, carried by hand':''} · ${stock}</div></div>`
      html+=`<div class="ecoBuyBox"><div class="ecoStepper"><button type="button" class="ecoBtn sm ghost" data-act="qtyMinus:${esc(offer.id)}" ${qty<=1?'disabled':''} aria-label="One fewer">−</button><span class="ecoQty">${qty}</span><button type="button" class="ecoBtn sm ghost" data-act="qtyPlus:${esc(offer.id)}" ${qty>=max?'disabled':''} aria-label="One more">+</button></div><button type="button" class="ecoBtn sm good" data-act="dealerBuy:${esc(offer.id)}" ${g.funds<total?'disabled':''}>Buy ${qty} · ${money(total)}</button></div></div>`
    }
    return html
  }
  // ---- car trunk ---------------------------------------------------------------------
  private trunkCargoRow(label:string,detail:string,id:string,thumb=''){
    return `<div class="ecoRow">${thumb}<div class="grow"><div class="nm">${label}</div><div class="dt">${detail}</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="trunkTake1:${esc(id)}">Take 1</button><button type="button" class="ecoBtn sm ghost" data-act="trunkTakeAll:${esc(id)}">Take all</button></div></div>`
  }
  private renderTrunk(){
    const e=this.econ,car=e.trunkShopCar()
    if(!car)return this.head('Trunk','No car selected')+'<div class="ecoNote">Walk to an open boot lid or pickup bed and press Use.</div>'
    const cargo=e.trunkCargo(car.id),weight=e.trunkWeight(car.id)
    let html=this.head(`${esc(models[car.kind].name)} trunk`,`Load ${weight.toFixed(0)} / ${MAX_TRUNK_WEIGHT} · boot open`)
    html+='<div class="ecoSect">In the trunk</div>'
    let any=false
    if(cargo.bricks>0){any=true;html+=this.trunkCargoRow('Cocaine bricks',`×${cargo.bricks} · ${money(BRICK_PRICE)} each on the street`,'brick')}
    if(cargo.flour>0){any=true;html+=this.trunkCargoRow('Black-market flour',`×${cargo.flour} bags · cook into bricks at home`,'flour')}
    for(const [id,n] of Object.entries(cargo.items))if(n>0){any=true;html+=this.trunkCargoRow(esc(e.nameFor(id)),`×${n}`,'item:'+id)}
    for(const [strain,dg] of Object.entries(cargo.weed)){
      if(dg<=0)continue
      any=true
      const s=STRAIN_BY_ID.get(strain),grams=dg/10,lbs=Math.floor(dg/Math.round(WEED_GRAMS_LB*10))
      const thumb=s?`<img class="ecoStrainThumb" src="${esc(s.image)}" alt="" loading="lazy">`:''
      html+=`<div class="ecoRow">${thumb}<div class="grow"><div class="nm">${esc(s?.name??strain)} pound${lbs===1?'':'s'}</div><div class="dt">${trim(grams)}g · ${lbs} × 454g</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm good" data-act="trunkTakePound:${esc(strain)}" ${e.carry?'disabled':''}>${e.carry?'Hands full':'Shoulder 1 lb'}</button></div></div>`
    }
    if(!any)html+='<div class="ecoNote">The trunk is empty. Carry a 454g pound to the open boot and press Use to load it, or stow pocket items below.</div>'
    if(e.carry){
      html+=`<div class="ecoRow"><div class="grow"><div class="nm">In your hands · ${esc(e.carryName())} pound</div><div class="dt">${e.carry.grams}g · load it straight into this trunk</div></div><button type="button" class="ecoBtn sm good" data-act="trunkStowPound">Load pound</button></div>`
    }
    html+='<div class="ecoSect">Stow from pockets</div>'
    const stowable=[...e.inv.entries()].filter(([id,n])=>n>0&&id!=='weed')
    if(!stowable.length)html+='<div class="ecoNote">Nothing in your pockets to stow. Pounds of weed only load by hand from the open boot lid.</div>'
    for(const [id,n] of stowable){
      html+=`<div class="ecoRow"><div class="grow"><div class="nm">${esc(e.nameFor(id))}</div><div class="dt">×${n} · load ${e.itemWeight(id)} each</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="trunkStow1:${esc(id)}">Stow 1</button>${n>1?`<button type="button" class="ecoBtn sm ghost" data-act="trunkStowAll:${esc(id)}">Stow all</button>`:''}</div></div>`
    }
    return html
  }
  // ---- real-player trade dialog -------------------------------------------------------
  private tradeSummary(p:PendingTrade){
    const e=this.econ,w=p.wire
    if(w.kind==='request-money')return `${p.direction==='in'?p.peerName+' asks you':'You asked '+p.peerName} for ${money(w.amount)}`
    if(w.kind==='sell-item')return `${p.direction==='in'?p.peerName+' offers you':'You offered '+p.peerName} ${e.tradeItemLabel(w.item)} ${fmtAmt(w.item,w.qty)} for ${money(w.price)}`
    return 'Trade'
  }
  private tradeDefaults(item:string){
    const e=this.econ
    if(!item)return {qty:'',price:'',hint:''}
    if(item.startsWith('weed:')){
      const grams=e.tradeItemQty(item)
      const qty=Math.min(grams,3.5)
      return {qty:String(Math.round(qty*10)/10),price:String(Math.max(1,Math.round(qty*20))),
        hint:`You have ${trim(grams)}g. Enter grams (steps of 0.1) — suggested $20/g.`}
    }
    const n=e.tradeItemQty(item)
    return {qty:n>0?'1':'',price:String(Math.max(1,Math.round(e.sellValue(item)))),
      hint:`You have ×${n}. Street reference ${money(e.sellValue(item))} each.`}
  }
  private renderTrade(peerId:string){
    const e=this.econ
    if(this.tradeDraftPeer!==peerId){this.tradeDraftPeer=peerId;this.tradeDraft=freshTradeDraft()}
    const peer=e.tradePeer&&e.tradePeer.id===peerId?e.tradePeer:{id:peerId,name:e.peerNames.get(peerId)??'Player'}
    const d=this.tradeDraft,items=e.tradeItems()
    const options=(sel:string)=>'<option value="">Choose an item…</option>'+items.map(it=>`<option value="${esc(it.id)}"${sel===it.id?' selected':''}>${esc(it.label)} · ${it.kind==='grams'?trim(it.qty)+'g':'×'+it.qty}</option>`).join('')
    const giveDef=this.tradeDefaults(d.giveItem),sellDef=this.tradeDefaults(d.sellItem)
    let html=this.head('Trade with '+esc(peer.name),'Face to face · cash, requests, gifts and sales')
    html+='<div class="ecoSubCard"><div class="nm">Send money</div><div class="dt">Cash leaves your pocket the moment you send it.</div>'
    html+=`<div class="ecoFormRow"><input class="ecoInput" type="number" min="1" step="1" placeholder="Amount in $" value="${esc(d.money)}" data-field="tradeMoney" aria-label="Amount to send"><button type="button" class="ecoBtn sm good" data-act="tradeSendMoney">Send cash</button></div>`
    html+=`<input class="ecoInput" maxlength="100" placeholder="Note (optional)" value="${esc(d.moneyNote)}" data-field="tradeMoneyNote"></div>`
    html+='<div class="ecoSubCard"><div class="nm">Request money</div><div class="dt">They see the request in their trade inbox and choose to pay or decline.</div>'
    html+=`<div class="ecoFormRow"><input class="ecoInput" type="number" min="1" step="1" placeholder="Amount in $" value="${esc(d.reqMoney)}" data-field="tradeReqMoney" aria-label="Amount to request"><button type="button" class="ecoBtn sm" data-act="tradeRequestMoney">Request</button></div>`
    html+=`<input class="ecoInput" maxlength="100" placeholder="Note (optional)" value="${esc(d.reqNote)}" data-field="tradeReqNote"></div>`
    html+='<div class="ecoSubCard"><div class="nm">Give an item</div><div class="dt">Hand goods over straight away — they land in the other player’s pockets.</div>'
    html+=`<div class="ecoFormRow"><select class="ecoInput ecoSelect" data-field="tradeGiveItem" aria-label="Item to give">${options(d.giveItem)}</select><input class="ecoInput ecoQtyInput" type="number" min="0.1" step="any" placeholder="Qty" value="${esc(d.giveQty)}" data-field="tradeGiveQty" aria-label="Quantity to give"></div>`
    html+=`<input class="ecoInput" maxlength="100" placeholder="Note (optional)" value="${esc(d.giveNote)}" data-field="tradeGiveNote">`
    html+=`<div class="dt ecoHint" data-hint="give">${esc(giveDef.hint||'Pick something from your pockets.')}</div>`
    html+=`<div class="ecoBtns" style="margin-top:8px"><button type="button" class="ecoBtn sm good" data-act="tradeGiveItem" ${d.giveItem?'':'disabled'}>Give item</button></div></div>`
    html+='<div class="ecoSubCard"><div class="nm">Sell an item to them</div><div class="dt">Send an offer. When they accept, their cash is held and your item is handed over automatically.</div>'
    html+=`<div class="ecoFormRow"><select class="ecoInput ecoSelect" data-field="tradeSellItem" aria-label="Item to sell">${options(d.sellItem)}</select><input class="ecoInput ecoQtyInput" type="number" min="0.1" step="any" placeholder="Qty" value="${esc(d.sellQty)}" data-field="tradeSellQty" aria-label="Quantity to sell"><input class="ecoInput ecoPriceInput" type="number" min="1" step="1" placeholder="Price $" value="${esc(d.sellPrice)}" data-field="tradeSellPrice" aria-label="Asking price"></div>`
    html+=`<div class="dt ecoHint" data-hint="sell">${esc(sellDef.hint||'Pick something from your pockets to sell.')}</div>`
    html+=`<div class="ecoBtns" style="margin-top:8px"><button type="button" class="ecoBtn sm good" data-act="tradeOfferSell" ${d.sellItem?'':'disabled'}>Send offer</button></div></div>`
    const mine=e.tradesWith(peerId)
    if(mine.length){
      html+='<div class="ecoSect">Between you two</div>'
      for(const p of mine){
        html+=`<div class="ecoRow"><div class="grow"><div class="nm">${esc(this.tradeSummary(p))}</div><div class="dt">${p.status==='awaiting-delivery'?'Paid · waiting for delivery (auto-refund if it times out)':'Waiting for an answer'}</div></div>`
        if(p.direction==='in'&&p.status==='pending'){
          const label=p.wire.kind==='request-money'?'Pay':'Buy'
          html+=`<div class="ecoBtns"><button type="button" class="ecoBtn sm good" data-act="tradeAccept:${esc(p.id)}">${label}</button><button type="button" class="ecoBtn sm ghost" data-act="tradeDecline:${esc(p.id)}">Decline</button></div>`
        }else if(p.direction==='out'&&p.status==='pending'){
          html+=`<button type="button" class="ecoBtn sm ghost" data-act="tradeCancel:${esc(p.id)}">Withdraw</button>`
        }
        html+='</div>'
      }
    }
    html+='<div class="ecoNote">Requests and offers also appear in the trade inbox at the corner of the screen. A sale payment is held safely and refunded if the goods are not handed over in time.</div>'
    return html
  }
  // ---- shop input handling -----------------------------------------------------------
  private onShopField(e:Event){
    const t=e.target as HTMLInputElement|HTMLSelectElement
    const f=t.dataset.field
    if(!f)return
    const val=t.value,d=this.tradeDraft
    if(f==='listPrice'){if(this.listDraft)this.listDraft.price=val;return}
    if(f==='tradeMoney'){d.money=val;return}
    if(f==='tradeMoneyNote'){d.moneyNote=val;return}
    if(f==='tradeReqMoney'){d.reqMoney=val;return}
    if(f==='tradeReqNote'){d.reqNote=val;return}
    if(f==='tradeGiveQty'){d.giveQty=val;return}
    if(f==='tradeGiveNote'){d.giveNote=val;return}
    if(f==='tradeSellQty'){d.sellQty=val;return}
    if(f==='tradeSellPrice'){d.sellPrice=val;return}
    if(f==='tradeGiveItem'){
      if(d.giveItem!==val){
        d.giveItem=val;d.giveNote=''
        const def=this.tradeDefaults(val);d.giveQty=def.qty
        const q=this.shopEl.querySelector<HTMLInputElement>('[data-field="tradeGiveQty"]')
        const hint=this.shopEl.querySelector<HTMLElement>('[data-hint="give"]')
        const btn=this.shopEl.querySelector<HTMLButtonElement>('[data-act="tradeGiveItem"]')
        if(q)q.value=def.qty
        if(hint)hint.textContent=def.hint||'Pick something from your pockets.'
        if(btn)btn.disabled=!val
      }
      return
    }
    if(f==='tradeSellItem'){
      if(d.sellItem!==val){
        d.sellItem=val
        const def=this.tradeDefaults(val);d.sellQty=def.qty;d.sellPrice=def.price
        const q=this.shopEl.querySelector<HTMLInputElement>('[data-field="tradeSellQty"]')
        const p=this.shopEl.querySelector<HTMLInputElement>('[data-field="tradeSellPrice"]')
        const hint=this.shopEl.querySelector<HTMLElement>('[data-hint="sell"]')
        const btn=this.shopEl.querySelector<HTMLButtonElement>('[data-act="tradeOfferSell"]')
        if(q)q.value=def.qty
        if(p)p.value=def.price
        if(hint)hint.textContent=def.hint||'Pick something from your pockets to sell.'
        if(btn)btn.disabled=!val
      }
      return
    }
  }
  private onPocketField(e:Event){
    const t=e.target as HTMLInputElement
    const f=t.dataset.field
    if(!f)return
    if(f==='listPrice'){
      if(this.listDraft)this.listDraft.price=t.value
      const price=Number(t.value),d=this.listDraft
      const b=this.pockets.querySelector<HTMLButtonElement>('[data-act="listWeedConfirm"]')
      if(b&&d){
        const enough=this.econ.weedGrams(d.strain)+1e-6>=(WEED_UNIT_BY_ID.get(d.unit)??WEED_UNITS[0]).grams
        const priced=Number.isFinite(price)&&price>=1
        b.textContent=`List for ${money(priced?price:0)}`
        b.disabled=!(enough&&priced)
      }
    }else if(f==='itemPrice'){
      if(this.itemDraft)this.itemDraft.price=t.value
      const price=Number(t.value)
      const b=this.pockets.querySelector<HTMLButtonElement>('[data-act="listItemConfirm"]')
      if(b)b.textContent=`List for ${money(Number.isFinite(price)&&price>=1?price:0)}`
    }else if(f==='itemQty'){
      if(this.itemDraft)this.itemDraft.qty=t.value
    }
  }
  // ---- shop clicks ---------------------------------------------------------------------
  private tradePeerId(){
    const e=this.econ
    return e.tradePeer?.id??(e.shop?.startsWith('trade:')?e.shop.slice(6):'')
  }
  private shopClick=(act:string)=>{
    const g=this.g,e=this.econ
    const cut=(p:string)=>act.startsWith(p)?act.slice(p.length):null
    if(act==='close'){this.closeShop();return}
    // guns / cars / fuel / gas-station goods
    const gun=cut('buyGun:')
    if(gun){
      const spec=equipment.find(x=>x.id===gun)
      if(spec&&e.spend(spec.price)&&g.combat.kit.buy(gun)){
        g.cue('cash');g.say('Purchased',spec.name+' added to your wheel',3)
        g.combat.kit.slot=equipment.indexOf(spec);g.combat.kit.reveal=1.64
      }
      this.redrawShop();return
    }
    const car=cut('buyCar:')
    if(car){e.buyDealershipCar(car as never);this.redrawShop();return}
    if(act==='fuel'){
      const ride=g.ride??g.home
      if(!ride){g.say('No car','Drive up to the pump first.');return}
      const gallons=Math.max(0,(100-ride.fuel)/10),cost=Math.ceil(gallons*4.2)
      if(cost&&e.spend(cost)){ride.fuel=100;e.fuelWarned=false;g.cue('splash');g.say('Filled up',gallons.toFixed(1)+' gallons',3)}
      this.redrawShop();return
    }
    const itemAct=cut('buyItem:')
    if(itemAct!=null){
      const i=itemAct.lastIndexOf(':')
      const id=i>=0?itemAct.slice(0,i):itemAct
      const qty=clamp(Math.floor(Number(i>=0?itemAct.slice(i+1):1)||1),1,99)
      let price=ITEMS[id]?.price
      if(price==null&&id.startsWith('slushy:'))price=ITEMS.slushy.price
      const shell=price==null&&id.startsWith('shell:')?SHELL_COMPANIES.find(c=>'shell:'+c.id===id):undefined
      if(shell)price=shell.price
      if(price==null||price<=0)return
      const total=Math.round(price*qty*100)/100
      if(e.spend(total)){e.add(id,qty);g.cue('cash');g.say('Bought',e.nameFor(id)+(qty>1?' ×'+qty:''),2)}
      this.redrawShop();return
    }
    // safe
    const depCash=cut('depCash:')
    if(depCash!=null){e.depositCash(depCash==='all'?1e9:Number(depCash));this.redrawShop();return}
    const wdCash=cut('wdCash:')
    if(wdCash!=null){e.withdrawCash(wdCash==='all'?1e9:Number(wdCash));this.redrawShop();return}
    const depAll=cut('depItemAll:')
    if(depAll!=null){this.storeSafeItem(depAll,e.count(depAll));this.redrawShop();return}
    const depOne=cut('depItem:')
    if(depOne!=null){this.storeSafeItem(depOne,1);this.redrawShop();return}
    const wdAll=cut('wdItemAll:')
    if(wdAll!=null){this.takeSafeItem(wdAll,e.safeItems.get(wdAll)??0);this.redrawShop();return}
    const wdOne=cut('wdItem:')
    if(wdOne!=null){this.takeSafeItem(wdOne,1);this.redrawShop();return}
    // front-door home purchase
    const buyHomeAct=cut('buyHome:')
    if(buyHomeAct!=null){const h=HOMES.find(x=>x.id===buyHomeAct);if(h)e.buyHome(h);this.redrawShop();return}
    const payHomeAct=cut('payHome:')
    if(payHomeAct!=null){const h=HOMES.find(x=>x.id===payHomeAct);if(h)e.payHome(h);this.redrawShop();return}
    // home hub: tabs, stove, laptop
    const tab=cut('homeTab:')
    if(tab){this.homeTab=(tab==='orders'||tab==='safe')?tab:'kitchen';this.redrawShop();return}
    const upg=cut('upgradeStove:')
    if(upg){e.upgradeStove(upg);this.redrawShop();return}
    const cook=cut('cookStart:')
    if(cook){e.startCook(cook);this.redrawShop();return}
    const take=cut('takeCooked:')
    if(take){e.takeCooked(take);this.redrawShop();return}
    const acc=cut('acceptGang:')
    if(acc){e.acceptGangOrder(acc);this.redrawShop();return}
    if(act==='cancelGang'){e.cancelGangOrder();this.redrawShop();return}
    if(act==='gangRoute'){
      const o=e.acceptedGangOrder
      if(o){this.closeShop();g.jobs.customRoute({x:o.x,z:o.z,name:`${o.gang} · ${o.meetName}`,key:'gang-meet'})}
      return
    }
    // dealer counter
    if(act==='marketRefresh'){e.instantMarketRefresh();this.redrawShop();return}
    const minus=cut('qtyMinus:')
    if(minus){this.bumpOfferQty(minus,-1);return}
    const plus=cut('qtyPlus:')
    if(plus){this.bumpOfferQty(plus,1);return}
    const buy=cut('dealerBuy:')
    if(buy){
      const dealerId=e.shop?.startsWith('dealer:')?e.shop.slice(7):''
      const d=e.findDealer(dealerId),offer=d?.offers.find(o=>o.id===buy)
      if(d&&offer){
        const max=offer.kind==='weed'&&offer.unit==='pound'?1:offer.qty
        const qty=clamp(Math.floor(this.qtyChoice.get(buy)??1),1,Math.max(1,max))
        if(e.buyDealerOffer(d.id,buy,qty))this.qtyChoice.set(buy,1)
      }
      this.redrawShop();return
    }
    // trunk panel
    const carId=e.trunkShopId
    if(carId!=null){
      const takePound=cut('trunkTakePound:')
      if(takePound){e.takePoundFromTrunk(carId,takePound);this.redrawShop();return}
      if(act==='trunkStowPound'){if(e.carry)e.stowCarriedInTrunk(carId);this.redrawShop();return}
      const takeAll=cut('trunkTakeAll:')
      if(takeAll!=null){
        const id=takeAll.startsWith('item:')?takeAll.slice(5):takeAll
        e.takeAllFromTrunk(carId,id);this.redrawShop();return
      }
      const take1=cut('trunkTake1:')
      if(take1!=null){
        const id=take1.startsWith('item:')?take1.slice(5):take1
        e.takeFromTrunk(carId,id,1);this.redrawShop();return
      }
      const stow1=cut('trunkStow1:')
      if(stow1!=null){e.stowItemInTrunk(carId,stow1,1);this.redrawShop();return}
      const stowAll=cut('trunkStowAll:')
      if(stowAll!=null){e.stowItemInTrunk(carId,stowAll,e.count(stowAll));this.redrawShop();return}
    }
    // player trade dialog
    const peerId=this.tradePeerId(),d=this.tradeDraft
    if(act==='tradeSendMoney'){
      if(e.sendMoney(peerId,Number(d.money),d.moneyNote)){d.money='';d.moneyNote=''}
      this.redrawShop();return
    }
    if(act==='tradeRequestMoney'){
      if(e.requestMoney(peerId,Number(d.reqMoney),d.reqNote)){d.reqMoney='';d.reqNote=''}
      this.redrawShop();return
    }
    if(act==='tradeGiveItem'){
      if(e.giveItem(peerId,d.giveItem,Number(d.giveQty),d.giveNote)){d.giveItem='';d.giveQty='1';d.giveNote=''}
      this.redrawShop();return
    }
    if(act==='tradeOfferSell'){
      if(e.offerSell(peerId,d.sellItem,Number(d.sellQty),Number(d.sellPrice))){d.sellItem='';d.sellQty='1';d.sellPrice=''}
      this.redrawShop();return
    }
    const tAcc=cut('tradeAccept:')
    if(tAcc!=null){e.respondTrade(tAcc,true);this.redrawShop();return}
    const tDec=cut('tradeDecline:')
    if(tDec!=null){e.respondTrade(tDec,false);this.redrawShop();return}
    const tCan=cut('tradeCancel:')
    if(tCan!=null){e.cancelTrade(tCan);this.redrawShop();return}
  }
  private storeSafeItem(id:string,qty:number){
    const e=this.econ
    if(!Number.isFinite(qty)||qty<1)return
    if(e.take(id,qty)){e.safeItems.set(id,(e.safeItems.get(id)??0)+qty);e.rev++;this.g.cue('latch')}
  }
  private takeSafeItem(id:string,qty:number){
    const e=this.econ,have=e.safeItems.get(id)??0
    const n=Math.min(Math.floor(qty),have)
    if(n<1)return
    if(n===have)e.safeItems.delete(id);else e.safeItems.set(id,have-n)
    e.add(id,n);e.rev++;this.g.cue('latch')
  }
  private bumpOfferQty(offerId:string,delta:number){
    const e=this.econ
    const dealerId=e.shop?.startsWith('dealer:')?e.shop.slice(7):''
    const offer=e.findOffer(dealerId,offerId)
    if(!offer)return
    const max=offer.kind==='weed'&&offer.unit==='pound'?1:offer.qty
    this.qtyChoice.set(offerId,clamp((this.qtyChoice.get(offerId)??1)+delta,1,Math.max(1,max)))
    this.redrawShop()
  }
  // ---- phone ---------------------------------------------------------------------------
  private phoneSigFor(){
    const g=this.g,e=this.econ,app=this.app
    if(app==='home')return ['home',Math.round(g.funds*100),e.marketMode,e.market.rotation,e.rev,
      e.offer?`${e.offer.item}:${e.offer.price}:${e.offer.from}`:'',e.listing?JSON.stringify(e.listing):'',
      e.acceptedGangOrder?`${e.acceptedGangOrder.id}:${e.acceptedGangOrder.qty}:${e.acceptedGangOrder.gang}`:'',
      e.carry?`${e.carry.strain}:${e.carry.grams}`:''].join('|')
    if(app==='jobs')return 'jobs|'+(g.jobs.current?.id??'')
    if(app==='market')return ['market',Math.round(g.funds*100),JSON.stringify(e.listing),
      e.offer?`${e.offer.item}:${e.offer.price}:${e.offer.from}`:'',
      e.dealer.active?`${e.dealer.name}:${e.dealer.price}`:'',e.buyer.active?`${e.buyer.name}:${e.buyer.price}`:''].join('|')
    if(app==='dealers')return ['dealers',Math.round(g.funds*100),e.marketMode,e.market.rotation,e.market.updatedAt,e.rev].join('|')
    if(app==='orders')return ['orders',e.acceptedGangOrder?`${e.acceptedGangOrder.id}:${e.acceptedGangOrder.qty}:${e.acceptedGangOrder.gang}`:'',
      e.gangOrders.map(o=>o.id).join(','),e.count('brick')].join('|')
    if(app==='911')return '911|'+Math.round(g.funds*100)
    if(app==='garage')return ['garage',Math.round(g.funds*100),g.home.kind,[...g.fleet.stored.keys()].join(',')].join('|')
    if(app==='homes')return ['homes',Math.round(g.funds*100),e.rev,[...e.homeOwned].join(',')].join('|')
    return app
  }
  private refreshPhoneLive(){
    if(this.phone.hidden)return
    if(this.phoneSigFor()!==this.phoneSig)this.renderPhone()
  }
  private stockSummary(d:DealerStock){
    if(!d.offers.length)return 'Sold out'
    const head=d.offers.slice(0,3).map(o=>`${o.label} ×${o.qty}`).join(' · ')
    return head+(d.offers.length>3?` · +${d.offers.length-3} more`:'')
  }
  private renderPhone(){
    const g=this.g,e=this.econ
    this.phoneSig=this.phoneSigFor()
    const titles:Record<string,string>={
      home:'Phone',jobs:'Jobs',market:'Black Market',dealers:'Dealers',orders:'Orders','911':'911 Emergency',garage:'Garage',homes:'Homes',
    }
    const bar=`<div class="ecoBar"><div><h2>${titles[this.app]??titleCase(this.app)}</h2><div class="sub">${clockOf(g)} · Vespera · ${MODE_LABEL[e.marketMode]}</div></div><span class="ecoCash">${money(g.funds)}</span></div>`
    let body=''
    if(this.app==='home'){
      body='<div class="ecoGrid">'
        +appBtn('dealers','◉','Dealers')+appBtn('market','⬢','Black Market')+appBtn('orders','▦','Orders')
        +appBtn('jobs','▤','Jobs')+appBtn('911','☎','911')+appBtn('garage','▣','Garage')
        +appBtn('homes','⌂','Homes')
        +'<button type="button" class="ecoApp" data-act="openPockets"><span class="ic">◈</span>Pockets</button>'
        +'</div>'
      body+=`<div class="ecoNote ecoLive">${MODE_LABEL[e.marketMode]} · 60 dealers · restock in <b data-cd-until="${e.market.nextRefreshAt}" data-cd-done="a moment">…</b></div>`
      if(e.offer)body+=`<div class="ecoNote ecoOfferNote">Black market offer: <b class="cash">${money(e.offer.price)}</b> for your ${esc(e.offer.label??e.nameFor(e.offer.item))} — check the Market app<span class="ecoBadge">!</span></div>`
      if(e.listing&&!e.offer)body+=`<div class="ecoNote">Listed: ${esc(e.listingLabel(e.listing))} · asking ${money(e.listing.price)}</div>`
      if(e.acceptedGangOrder){
        const o=e.acceptedGangOrder
        body+=`<div class="ecoNote ecoOfferNote">Gang order: ${esc(o.gang)} · ${o.qty} brick${o.qty>1?'s':''} · meet at ${esc(o.meetName)}<span class="ecoBadge">!</span></div>`
      }
      if(e.carry)body+=`<div class="ecoNote">In your hands: ${esc(e.carryName())} pound (454g). Open a car boot and press Use to load it.</div>`
      body+='<div class="ecoNote">Z / Phone toggles this; Pockets are on X. Walk up to a dealer, a home kitchen or another player and press Use.</div>'
    }else if(this.app==='dealers'){
      body=this.renderDealersApp()
    }else if(this.app==='jobs'){
      body=g.jobs.activities.map(a=>{
        const pay=payText[a.id]??('$'+a.reward.toLocaleString('en-US'))
        const active=g.jobs.current===a
        return `<div class="ecoRow"><div class="grow"><div class="nm">${esc(a.title)}</div><div class="dt">${pay}${active?' · active':''}</div></div>${active?'<span class="ecoNote">Working</span>':`<button type="button" class="ecoBtn" data-act="jobStart:${esc(a.id)}">Start</button>`}</div>`
      }).join('')
    }else if(this.app==='market'){
      body='<div class="ecoSect">Buy — link up with a dealer</div>'
      for(const p of WEED_PACKS)body+=`<div class="ecoRow"><div class="grow"><div class="nm">${ITEMS[p.id].name}</div><div class="dt">Dealer brings it to you · ${p.grams}g</div></div><button type="button" class="ecoBtn" data-act="linkWeed:${p.id}">Link up · ${money(p.price)}</button></div>`
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">Cough syrup</div><div class="dt">The purple ingredient</div></div><button type="button" class="ecoBtn" data-act="linkItem:syrup:35">Link up · $35</button></div>`
      for(const s of STOLEN_GUNS){
        const spec=equipment.find(x=>x.id===s.gun)
        body+=`<div class="ecoRow"><div class="grow"><div class="nm">Stolen ${esc(spec?.name??s.gun)}</div><div class="dt">Hot — equip from pockets</div></div><button type="button" class="ecoBtn" data-act="linkItem:stolen:${s.gun}:${s.price}">Link up · ${money(s.price)}</button></div>`
      }
      body+=`<div class="ecoNote">Pounds, flour, bricks and lighters move through the <b>60 live dealers</b> in the Dealers app — stock is shared and restocks every 5 minutes, or pay ${money(MARKET_REFRESH_COST)} to refresh every dealer now.</div>`
      body+='<div class="ecoSect">Sell — list from your pockets</div>'
      body+=e.listing?`<div class="ecoRow"><div class="grow"><div class="nm">Listed: ${esc(e.listingLabel(e.listing))}</div><div class="dt">Asking ${money(e.listing.price)}${e.listingValid(e.listing)?'':' · no longer in your pockets'}</div></div><button type="button" class="ecoBtn" data-act="unlist">Unlist</button></div>`
        :'<div class="ecoNote">Open Pockets (X): pick a strain and one of the seven amounts (8th, quarter, half, zip, quarter pound, half pound, pound) and set your ask — buyers circle every 20–45s.</div>'
      if(e.offer)body+=`<div class="ecoRow"><div class="grow"><div class="nm">Offer from ${esc(e.offer.from)}</div><div class="dt">${money(e.offer.price)} for your ${esc(e.offer.label??e.nameFor(e.offer.item))}</div></div><button type="button" class="ecoBtn good" data-act="acceptOffer">Accept &amp; meet</button></div>`
      if(e.dealer.active)body+=`<div class="ecoNote">${esc(e.dealer.name)} is waiting at the link-up pin. Pay in person (Use).</div>`
      if(e.buyer.active)body+=`<div class="ecoNote">${esc(e.buyer.name)} is at the meet pin. Sell with Use — or pull iron and roll the dice.</div>`
      body+='<div class="ecoSect">Sell to a real player</div><div class="ecoNote">In a shared room, walk up to another player and press Use to open the trade menu: send money, request money, give an item or sell one to them.</div>'
    }else if(this.app==='orders'){
      const o=e.acceptedGangOrder,brick=e.count('brick')
      if(o){
        body+=`<div class="ecoSubCard"><div class="nm">Active order · ${esc(o.gang)}</div><div class="dt">${o.qty} brick${o.qty>1?'s':''} at ${money(o.pricePerBrick)}/brick · ${money(o.total)} total</div><div class="dt">Meet in person at ${esc(o.meetName)} · you carry ${brick} brick${brick===1?'':'s'}</div><div class="ecoBtns" style="margin-top:8px"><button type="button" class="ecoBtn sm good" data-act="orderRoute">Route to hand-off</button></div></div>`
      }else body+='<div class="ecoNote">No active gang order. Every house has a <b>laptop on the kitchen counter</b> — enter a home you own or are paying off and open the Laptop tab to accept brick orders.</div>'
      body+='<div class="ecoNote">Gangs order 3–15 bricks at $3,800–$5,000 per brick. Deliver the bricks in person at the meeting spot to collect the cash.</div>'
    }else if(this.app==='911'){
      body='<div class="ecoNote">Tell dispatch what\'s happening — type plain words and they\'ll work it out.</div>'
        +'<div style="display:flex;gap:8px;flex-wrap:wrap">'
        +'<button type="button" class="ecoBtn hot" data-act="call:police">Police</button>'
        +'<button type="button" class="ecoBtn hot" data-act="call:fire">Firefighters</button>'
        +'<button type="button" class="ecoBtn" data-act="call:medic">Medic</button></div>'
        +'<div style="height:10px"></div><input id="eco911txt" class="ecoInput" maxlength="120" placeholder="e.g. my car is on fire, need help">'
        +'<div style="height:8px"></div><button type="button" class="ecoBtn good" data-act="send911">Send to dispatch</button>'
    }else if(this.app==='garage'){
      const home=g.home
      const starter=e.starterKind===home.kind
      body=`<div class="ecoRow"><div class="grow"><div class="nm">${models[home.kind].name}${starter?' · Starter car':''}</div><div class="dt">${starter?'Owned · your first car (cannot sell)':'Owned · currently driving'} · est. ${money(e.carValue(home.kind))}</div></div></div>`
      for(const [kind] of g.fleet.stored){
        const isStarter=e.starterKind===kind
        body+=`<div class="ecoRow"><div class="grow"><div class="nm">${models[kind].name}${isStarter?' · Starter car':''}</div><div class="dt">Stored · worth ${money(e.carValue(kind))}</div></div>`
        body+=isStarter?'<span class="ecoNote">Cannot sell</span>':`<button type="button" class="ecoBtn" data-act="sellCar:${kind}">Sell ${money(Math.round(e.carValue(kind)*.55))}</button>`
        body+='</div>'
      }
      body+='<div class="ecoNote">Stored cars sell for 55% of value. Your starter car stays yours, always.</div>'
    }else if(this.app==='homes'){
      body=HOMES.map(h=>{
        const st=e.homeState(h.id)
        const pct=st.owned?'Owned':st.paid>0?Math.floor(st.paid/h.price*100)+'% paid':'Not owned'
        const nearHome=dist(g.p,h)<8
        let btns=''
        if(st.owned||st.paid>0){
          btns+=nearHome?`<button type="button" class="ecoBtn" data-act="openHome:${h.id}">Kitchen &amp; safe</button>`:'<span class="ecoNote">At the house</span>'
          if(!st.owned)btns+=`<button type="button" class="ecoBtn ghost" data-act="payHome:${h.id}">Pay ${money(e.rentPayment(h))}</button>`
        }else{
          btns+=`<button type="button" class="ecoBtn" data-act="payHome:${h.id}">Pay 3%</button><button type="button" class="ecoBtn" data-act="buyHome:${h.id}">Buy</button>`
        }
        btns+=`<button type="button" class="ecoBtn ghost" data-act="goHome:${h.id}">Visit</button>`
        return `<div class="ecoRow"><div class="grow"><div class="nm">${esc(h.name)}</div><div class="dt">${money(h.price)} · ${pct}${st.owned?'':` · next payment ${money(e.rentPayment(h))} (3%)`}${nearHome?' · you are here':''}</div></div><div class="ecoBtns">${btns}</div></div>`
      }).join('')
      body+='<div class="ecoNote">Any home you own or are paying off opens into the kitchen: stove for cooking bricks, laptop for gang orders and the safe.</div>'
    }
    const back=this.app==='home'?'':`<button type="button" class="ecoBtn ghost" data-act="back">◂ Apps</button>`
    this.phone.innerHTML=`<div class="ecoCard">${bar}${back}${body}</div>`
  }
  private renderDealersApp(){
    const e=this.econ,g=this.g
    let body=`<div class="ecoDealHead"><div><b>${MODE_LABEL[e.marketMode]}</b><div class="dt">60 dealers · rotation ${e.market.rotation} · restocks in <span data-cd-until="${e.market.nextRefreshAt}" data-cd-done="a moment">…</span></div></div><button type="button" class="ecoBtn sm" data-act="marketRefresh" ${(g.funds<MARKET_REFRESH_COST||e.refreshPending)?'disabled':''}>${e.refreshPending?'Restocking…':`Refresh · ${money(MARKET_REFRESH_COST)}`}</button></div>`
    if(e.pendingMarketBuyCount>0)body+='<div class="ecoNote">Purchase pending with the market…</div>'
    body+='<div class="ecoSect">All 60 corners · nearest first</div>'
    const list=[...e.market.dealers].sort((a,b)=>dist(g.p,a)-dist(g.p,b))
    for(const d of list){
      body+=`<div class="ecoRow ecoDealerRow"><div class="ecoDealerBadge">${esc(d.name.slice(0,1))}</div><div class="grow"><div class="nm">${esc(d.name)} <small class="ecoDist">${Math.round(dist(g.p,d))}m</small></div><div class="dt">${esc(d.tagline)}</div><div class="dt ecoStockLine">${esc(this.stockSummary(d))}</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm" data-act="dealerView:${esc(d.id)}">Stock</button><button type="button" class="ecoBtn sm ghost" data-act="dealerRoute:${esc(d.id)}">Route</button></div></div>`
    }
    return body
  }
  private phoneClick=(act:string)=>{
    const g=this.g,e=this.econ
    if(act==='back'){this.app='home';this.renderPhone();return}
    if(act.startsWith('app:')){this.app=act.slice(4);this.renderPhone();return}
    if(act==='openPockets'){this.togglePockets();return}
    if(act==='marketRefresh'){e.instantMarketRefresh();this.renderPhone();return}
    if(act.startsWith('dealerView:')){
      const id=act.slice('dealerView:'.length)
      if(e.findDealer(id)){this.phone.hidden=true;e.openShop('dealer:'+id);this.syncTyping()}
      return
    }
    if(act.startsWith('dealerRoute:')){
      const d=e.findDealer(act.slice('dealerRoute:'.length))
      if(d){g.jobs.customRoute({x:d.x,z:d.z,name:d.name+' · dealer'});this.togglePhone()}
      return
    }
    if(act==='orderRoute'){
      const o=e.acceptedGangOrder
      if(o){g.jobs.customRoute({x:o.x,z:o.z,name:`${o.gang} · ${o.meetName}`,key:'gang-meet'});this.togglePhone()}
      return
    }
    if(act.startsWith('jobStart:')){
      const job=g.jobs.activities.find(a=>a.id===act.slice(9))
      if(job){g.jobs.track(job);this.togglePhone();g.say(job.title,'GPS set — head to the start pin.',3)}
      return
    }
    if(act.startsWith('linkWeed:')){
      const p=WEED_PACKS.find(w=>w.id===act.slice(9))
      if(p){e.linkUpDealer('weed',p.grams,p.price);this.renderPhone()}
      return
    }
    if(act.startsWith('linkItem:')){
      const parts=act.split(':')
      const id=parts.slice(1,-1).join(':'),price=Number(parts[parts.length-1])
      e.linkUpDealer(id,1,price);this.renderPhone();return
    }
    if(act==='unlist'){e.unlist();g.say('Unlisted','Buyers will stop circling.',2);this.renderPhone();return}
    if(act==='acceptOffer'){e.acceptOffer();this.renderPhone();return}
    if(act.startsWith('call:')){
      e.call911(act.slice(5) as 'police','')
      this.renderPhone();return
    }
    if(act==='send911'){
      const input=document.getElementById('eco911txt') as HTMLInputElement|null
      const msg=input?.value??''
      const low=msg.toLowerCase()
      const kind=/fire|smoke|burn/.test(low)?'fire':/hurt|medic|hospital|injur|bleed/.test(low)?'medic':'police'
      e.call911(kind,msg);this.renderPhone();return
    }
    if(act.startsWith('sellCar:')){e.sellStoredCar(act.slice(8) as never);this.renderPhone();return}
    if(act.startsWith('payHome:')){
      const h=HOMES.find(x=>x.id===act.slice(8));if(h)e.payHome(h);this.renderPhone();return
    }
    if(act.startsWith('buyHome:')){
      const h=HOMES.find(x=>x.id===act.slice(8));if(h)e.buyHome(h);this.renderPhone();return
    }
    if(act.startsWith('goHome:')){
      const h=HOMES.find(x=>x.id===act.slice(7))
      if(h){g.jobs.customRoute({x:h.x,z:h.z,name:h.name});this.togglePhone()}
      return
    }
    if(act.startsWith('openHome:')){
      const id=act.slice(9)
      if(HOMES.some(h=>h.id===id)){this.phone.hidden=true;e.openShop('home:'+id);this.syncTyping()}
      return
    }
  }
  // ---- pockets -------------------------------------------------------------------------
  private listEditor(strain:string,have:number){
    const d=this.listDraft!
    const s=STRAIN_BY_ID.get(strain)!
    const unit=WEED_UNIT_BY_ID.get(d.unit)??WEED_UNITS[0]
    const price=Number(d.price)
    const priced=Number.isFinite(price)&&price>=1
    const enough=have+1e-6>=unit.grams
    let html=`<div class="ecoEditor"><div class="ecoSubHead"><div><div class="nm">List ${esc(s.name)} for sale</div><div class="dt">Pick one of the seven amounts, then set your asking price</div></div><button type="button" class="ecoBtn sm ghost" data-act="cancelDraft">Cancel</button></div>`
    html+='<div class="ecoUnitGrid">'+WEED_UNITS.map(u=>`<button type="button" class="ecoBtn sm ${u.id===d.unit?'good':''}" data-act="listUnit:${u.id}"><b>${esc(u.name)}</b><small>${u.grams}g · ${money(u.price)}</small></button>`).join('')+'</div>'
    html+=`<div class="ecoFormRow"><input class="ecoInput" type="number" min="1" step="1" value="${esc(d.price)}" data-field="listPrice" aria-label="Asking price"><button type="button" class="ecoBtn sm good" data-act="listWeedConfirm" ${(enough&&priced)?'':'disabled'}>List for ${money(priced?price:0)}</button></div>`
    html+=`<div class="ecoNote">${enough?`You have ${trim(have)}g — a ${esc(unit.name)} is ${unit.grams}g. Typical ask ${money(unit.price)}; buyers offer 80–110% of your ask.`:`You need ${unit.grams}g for a ${esc(unit.name)} — you have ${trim(have)}g.`}</div></div>`
    return html
  }
  private itemEditor(id:string,count:number){
    const d=this.itemDraft!,e=this.econ
    const price=Number(d.price)
    return `<div class="ecoEditor"><div class="ecoSubHead"><div><div class="nm">List ${esc(e.nameFor(id))} for sale</div><div class="dt">You have ×${count} — choose how many and your asking price</div></div><button type="button" class="ecoBtn sm ghost" data-act="cancelDraft">Cancel</button></div>`
      +`<div class="ecoFormRow"><input class="ecoInput ecoQtyInput" type="number" min="1" max="${count}" step="1" value="${esc(d.qty)}" data-field="itemQty" aria-label="Quantity to list"><input class="ecoInput ecoPriceInput" type="number" min="1" step="1" value="${esc(d.price)}" data-field="itemPrice" aria-label="Asking price"><button type="button" class="ecoBtn sm good" data-act="listItemConfirm">List for ${money(Number.isFinite(price)&&price>=1?price:0)}</button></div>`
      +`<div class="ecoNote">${id==='brick'?`Street buyers pay a flat ${money(BRICK_PRICE)} per brick.`:`Reference ${money(e.sellValue(id))} each.`} Buyers circle every 20–45s while something is listed.</div></div>`
  }
  private renderPockets(){
    const g=this.g,e=this.econ
    const btn=(act:string,label:string,cls='',dis=false)=>`<button type="button" class="ecoBtn sm ${cls}" data-act="${esc(act)}"${dis?' disabled':''}>${label}</button>`
    let body=''
    // what is currently listed
    if(e.listing){
      body+=`<div class="ecoRow ecoListingRow"><div class="grow"><div class="nm">Listed · ${esc(e.listingLabel(e.listing))}</div><div class="dt">Asking ${money(e.listing.price)}${e.offer?` · offer ${money(e.offer.price)} from ${esc(e.offer.from)}`:' · buyers circle every 20–45s'}</div></div>${btn('unlist','Unlist','ghost')}</div>`
    }
    // carried pound
    if(e.carry){
      const trunk=e.trunkCarNear()
      body+='<div class="ecoSect">In your hands</div>'
      body+=`<div class="ecoRow ecoCarryRow"><span class="ecoCarryIco">◈</span><div class="grow"><div class="nm">${esc(e.carryName())} pound · 454g</div><div class="dt">Slows you down · one package at a time${trunk?.open?' · trunk open here':' · open a car boot to load it'}</div></div><div class="ecoBtns">${trunk?.open?btn('carryStow','Load into trunk','good'):''}${btn('dropPound','Set down','ghost')}</div></div>`
    }
    // strain jars
    const strains=e.weedStrainRows()
    if(this.listDraft&&!strains.some(r=>r.id===this.listDraft!.strain))this.listDraft=null
    body+='<div class="ecoSect">Weed · jars by strain</div>'
    if(!strains.length)body+='<div class="ecoNote">No weed in your pockets yet. Buy strain packs from the 60 dealers (Dealers app → Stock), or from another player.</div>'
    for(const row of strains){
      const s=STRAIN_BY_ID.get(row.id)
      if(!s)continue
      const isListed=e.listing?.item==='weed:'+row.id
      const here=this.listDraft?.strain===row.id
      let btns=''
      btns+=isListed?btn('unlist','Unlist','ghost'):btn('listWeedOpen:'+row.id,here?'Listing…':'List for sale')
      if(row.grams+1e-6>=WEED_GRAMS_LB)btns+=btn('pickUp:'+row.id,e.carry?'Hands full':'Pick up lb','good',!!e.carry)
      body+=`<div class="ecoRow ecoStrainRow"><img class="ecoStrainThumb" src="${esc(s.image)}" alt="" loading="lazy"><div class="grow"><div class="nm">${esc(s.name)} <span class="ecoTag ${STRAND_TAG[s.type]??'hyb'}">${s.type}</span></div><div class="dt">${esc(strainThc(s))} · ${esc(strainCbd(s))} · ${esc(s.terpene)}</div><div class="dt">${trim(row.grams)}g in the jar${row.grams+1e-6>=WEED_GRAMS_LB?` · ${Math.floor((row.grams+1e-6)/WEED_GRAMS_LB)} lb`:''}${isListed?' · listed':''}</div></div><div class="ecoBtns">${btns}</div></div>`
      if(here)body+=this.listEditor(row.id,row.grams)
    }
    // everything else in the pockets
    const rows=[...e.inv.entries()].filter(([id,n])=>n>0&&id!=='weed').sort((a,b)=>a[0].localeCompare(b[0]))
    if(this.itemDraft&&!rows.some(([id])=>id===this.itemDraft!.item))this.itemDraft=null
    body+='<div class="ecoSect">Pockets</div>'
    if(!rows.length)body+='<div class="ecoNote">No loose items. Gas stations, dealers and your kitchen fill them up.</div>'
    for(const [id,n] of rows){
      const detail=ITEMS[id]?.detail
      const dt=(detail?detail+' · ':'')+'×'+n
      const listed=e.listing?.item===id
      let btns=''
      if(id.startsWith('rolled:'))btns+=btn('smoke:'+id,e.smoke?'Smoking…':'Smoke','hot',!!e.smoke)
      if(id==='lean')btns+=btn('drinkLean','Drink','hot')
      if(id==='purple'&&e.count('cups2')>0)btns+=btn('pourLean','Pour into double cup','good')
      if(id==='sprite'&&e.count('syrup')>0)btns+=btn('mixPurple','Mix syrup in','good')
      if(id==='cup'&&n>=2)btns+=btn('stackCups','Stack double cup','good')
      if(id==='syrup'&&e.count('sprite')>0)btns+=btn('mixPurple','Mix into sprite','good')
      if(id.startsWith('stolen:'))btns+=btn('equip:'+id.slice(7),'Equip','good')
      if(['chips','candy','soda'].includes(id))btns+=btn('eat:'+id,'Use')
      if(id.startsWith('slushy:'))btns+=btn('eat:'+id,'Drink')
      if(listed)btns+=btn('unlist','Unlist','ghost')
      else btns+=btn('listItemOpen:'+id,(this.itemDraft?.item===id?'Listing…':'List for sale'),'')
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">${esc(e.nameFor(id))}</div><div class="dt">${esc(dt)}</div></div><div class="ecoBtns">${btns}</div></div>`
      if(this.itemDraft?.item===id)body+=this.itemEditor(id,n)
    }
    // rolling bench
    const ownedShells=SHELL_COMPANIES.filter(c=>e.count('shell:'+c.id)>0)
    if(e.weedGrams()>=0.5&&ownedShells.length){
      const comp=ownedShells.find(c=>c.id===this.rollCompany)??ownedShells[0]
      if(!(comp.flavors as readonly string[]).includes(this.rollFlavor))this.rollFlavor=comp.flavors[0]
      if(this.rollStrain&&e.weedGrams(this.rollStrain)+1e-6<this.rollGrams)this.rollStrain=''
      body+='<div class="ecoSect">Roll up</div>'
      body+='<div class="ecoRow"><div class="grow"><div class="nm">Wrap</div></div><div class="ecoBtns">'+ownedShells.map(c=>`<button type="button" class="ecoBtn sm ${c.id===comp.id?'good':''}" data-act="rollCo:${c.id}">${esc(c.name)} ×${e.count('shell:'+c.id)}</button>`).join('')+'</div></div>'
      body+='<div class="ecoRow"><div class="grow"><div class="nm">Flavour</div></div><div class="ecoBtns">'+comp.flavors.map(f=>`<button type="button" class="ecoBtn sm ${f===this.rollFlavor?'good':''}" data-act="rollFl:${esc(f)}">${esc(f)}</button>`).join('')+'</div></div>'
      body+='<div class="ecoRow"><div class="grow"><div class="nm">Strain</div></div><div class="ecoBtns"><button type="button" class="ecoBtn sm '+(!this.rollStrain?'good':'')+'" data-act="rollStrainAuto">Auto</button>'+strains.map(r=>`<button type="button" class="ecoBtn sm ${this.rollStrain===r.id?'good':''}" data-act="rollStrain:${esc(r.id)}" ${r.grams+1e-6<this.rollGrams?'disabled':''}>${esc(r.name)} ${trim(r.grams)}g</button>`).join('')+'</div></div>'
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">Weed · ${this.rollGrams}g (banks ${e.weedGrams().toFixed(1)}g)</div></div><div class="ecoBtns">`+[.5,1,1.5,2,3.5].map(gr=>`<button type="button" class="ecoBtn sm ${gr===this.rollGrams?'good':''}" data-act="rollG:${gr}">${gr}g</button>`).join('')+'</div></div>'
      body+='<div class="ecoRow"><button type="button" class="ecoBtn hot" data-act="doRoll">Roll it up</button></div>'
    }
    this.pockets.innerHTML=`<div class="ecoCard"><div class="ecoBar"><div><h2>Pockets</h2><div class="sub">Cash ${money(g.funds)} · X or Pack to close</div></div><button type="button" class="ecoBtn ghost" data-act="closePockets" aria-label="Close">✕</button></div>${body}</div>`
  }
  private pocketClick=(act:string)=>{
    const g=this.g,e=this.econ
    const cut=(p:string)=>act.startsWith(p)?act.slice(p.length):null
    if(act==='closePockets'){this.togglePockets();return}
    const smoke=cut('smoke:')
    if(smoke!=null){if(e.smokeRolled(smoke))this.togglePockets();else this.renderPockets();return}
    if(act==='drinkLean'){e.drinkLean();this.togglePockets();return}
    if(act==='mixPurple'){e.mixPurple();this.renderPockets();return}
    if(act==='pourLean'){e.pourLean();this.renderPockets();return}
    if(act==='stackCups'){e.stackCups();this.renderPockets();return}
    const eat=cut('eat:')
    if(eat!=null){
      if(e.take(eat,1)){
        const heal=eat==='slushy'||eat.startsWith('slushy:')?20:eat==='soda'?15:eat==='chips'?12:8
        g.hero.health=clamp(g.hero.health+heal,0,100)
        if(eat.startsWith('slushy:'))g.jobs.caffeine=Math.max(g.jobs.caffeine,20)
        g.cue('snap');g.say('Consumed',e.nameFor(eat),2)
      }
      this.renderPockets();return
    }
    const equip=cut('equip:')
    if(equip!=null){
      if(e.take('stolen:'+equip,1)&&g.combat.kit.buy(equip)){
        g.combat.kit.slot=equipment.findIndex(x=>x.id===equip)
        g.cue('equip')
        g.say('Equipped',e.nameFor('stolen:'+equip)+' — serials filed off',3)
        if(Math.random()<.3)g.law.report(g,1)
      }
      this.renderPockets();return
    }
    // listing weed by strain, unit and ask
    const lwo=cut('listWeedOpen:')
    if(lwo!=null){
      const have=e.weedGrams(lwo)
      const unit=[...WEED_UNITS].reverse().find(u=>have+1e-6>=u.grams)??WEED_UNITS[0]
      this.itemDraft=null
      this.listDraft={strain:lwo,unit:unit.id,price:String(unit.price)}
      this.renderPockets();return
    }
    const lu=cut('listUnit:')
    if(lu!=null){
      const u=WEED_UNIT_BY_ID.get(lu)
      if(u&&this.listDraft){this.listDraft.unit=u.id;this.listDraft.price=String(u.price)}
      this.renderPockets();return
    }
    if(act==='listWeedConfirm'){
      const d=this.listDraft
      if(d&&e.listWeed(d.strain,d.unit,Number(d.price)))this.listDraft=null
      this.renderPockets();return
    }
    const lio=cut('listItemOpen:')
    if(lio!=null){
      this.listDraft=null
      this.itemDraft={item:lio,qty:'1',price:String(Math.max(1,Math.round(e.sellValue(lio))))}
      this.renderPockets();return
    }
    if(act==='listItemConfirm'){
      const d=this.itemDraft
      if(d&&e.listItem(d.item,Math.floor(Number(d.qty)),Number(d.price)))this.itemDraft=null
      this.renderPockets();return
    }
    if(act==='cancelDraft'){this.listDraft=null;this.itemDraft=null;this.renderPockets();return}
    if(act==='unlist'){e.unlist();this.renderPockets();return}
    // carried pound
    const pick=cut('pickUp:')
    if(pick!=null){e.pickUpPound(pick);this.renderPockets();return}
    if(act==='dropPound'){e.stashCarriedPound();this.renderPockets();return}
    if(act==='carryStow'){
      const trunk=e.trunkCarNear()
      if(trunk?.open)e.stowCarriedInTrunk(trunk.car.id)
      else g.say('No open trunk','Open a boot lid or pickup bed first.',2.5)
      this.renderPockets();return
    }
    // rolling bench
    const rco=cut('rollCo:')
    if(rco!=null){this.rollCompany=rco;this.rollFlavor=SHELL_COMPANIES.find(c=>c.id===this.rollCompany)?.flavors[0]??'';this.renderPockets();return}
    const rfl=cut('rollFl:')
    if(rfl!=null){this.rollFlavor=rfl;this.renderPockets();return}
    const rst=cut('rollStrain:')
    if(rst!=null){this.rollStrain=rst;this.renderPockets();return}
    if(act==='rollStrainAuto'){this.rollStrain='';this.renderPockets();return}
    const rg=cut('rollG:')
    if(rg!=null){this.rollGrams=Number(rg);this.renderPockets();return}
    if(act==='doRoll'){e.roll(this.rollCompany,this.rollFlavor,this.rollGrams,this.rollStrain||undefined);this.renderPockets();return}
  }
}
function ride0(g:Game){return g.ride?Math.round(g.ride.fuel):-1}
function appBtn(app:string,ic:string,label:string){
  return `<button type="button" class="ecoApp" data-act="app:${app}"><span class="ic">${ic}</span>${label}</button>`
}
function titleCase(s:string){return s==='911'?'911 Emergency':s[0].toUpperCase()+s.slice(1)}
function clockOf(g:Game){
  const t=g.clock,h=Math.floor(t),m=Math.floor((t-h)*60)
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`
}
