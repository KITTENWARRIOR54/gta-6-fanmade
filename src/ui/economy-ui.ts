import './economy.css'
import {clamp,dist,round} from '../core/math'
import type {Game} from '../sim/game'
import type {Controls} from '../core/input'
import {equipment} from '../sim/action/loadout'
import {
  GAS_STATIONS,GUN_SHOPS,HOMES,ITEMS,SHELL_COMPANIES,SLUSHY_FLAVORS,STOLEN_GUNS,WEED_PACKS,
} from '../sim/economy'
import {showroom} from '../sim/fleet'
import {models} from '../sim/vehicle'
import {DEALERSHIP} from '../world/dealership'
import {el} from './hud'

const money=(n:number)=>'$'+round(n).toLocaleString('en-US')
const payText:Record<string,string>={
  'amazon-loader':'$45–95 per box','pizza-run':'$350–800 a run','tow-operator':'$320–620 a tow',
  'security-rounds':'$80 a post','street-cleaner':'$60 a point','valet':'$90 a car',
}

/** Phone (Z / aux-bar button), pockets (X), and the economy shop dialogs.
 * Command routing lives here so HUD can hand it keys before the armory:
 * Z toggles the phone unless the mouse sights are held, X toggles pockets
 * unless the quick wheel or the tape-deck beat owns it. */
export class EconomyUI {
  private phone:HTMLDivElement
  private pockets:HTMLDivElement
  private shopEl:HTMLDivElement
  private fx:HTMLDivElement
  private app='home'
  private sig=''
  private rollCompany='backwoods'
  private rollFlavor=SHELL_COMPANIES[0].flavors[0]
  private rollGrams=1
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
    this.fx.innerHTML='<div class="tint"></div><svg class="eyes" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      +'<path d="M6 22 Q25 12 44 22 Q25 31 6 22Z" fill="none" stroke="#ff2a3c" stroke-width="1.1"/>'
      +'<path d="M56 22 Q75 12 94 22 Q75 31 56 22Z" fill="none" stroke="#ff2a3c" stroke-width="1.1"/>'
      +'<circle cx="25" cy="22" r="2.2" fill="#ff2a3c"/><circle cx="75" cy="22" r="2.2" fill="#ff2a3c"/></svg>'
    document.getElementById('interface')!.append(this.fx)
    // fuel gauge inside the dash cluster
    const cluster=document.getElementById('cluster')
    if(cluster&&!document.getElementById('fuelRow')){
      const row=document.createElement('div')
      row.id='fuelRow'
      row.innerHTML='<span>FUEL</span><div id="fuelBar"><i></i></div>'
      cluster.append(row)
    }
    this.phone.addEventListener('click',e=>this.onClick(e,this.phoneClick))
    this.pockets.addEventListener('click',e=>this.onClick(e,this.pocketClick))
    this.shopEl.addEventListener('click',e=>this.onClick(e,this.shopClick))
  }
  private onClick(e:Event,fn:(act:string)=>void){
    const t=(e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if(t?.dataset.act)fn(t.dataset.act)
  }
  private get econ(){return this.g.econ}
  // ---- toggles -------------------------------------------------------------
  togglePhone(){
    this.phone.hidden=!this.phone.hidden
    if(!this.phone.hidden){this.pockets.hidden=true;this.app='home';this.renderPhone();this.controls.chatTyping=true}
    else this.controls.chatTyping=false
    this.g.cue('phone')
  }
  togglePockets(){
    this.pockets.hidden=!this.pockets.hidden
    if(!this.pockets.hidden){this.phone.hidden=true;this.renderPockets();this.controls.chatTyping=true}
    else this.controls.chatTyping=false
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
    this.shopEl.hidden=true
    this.controls.chatTyping=false
    this.g.cue('latch')
  }
  // ---- frame update ---------------------------------------------------------
  drawFx(){
    const g=this.g,e=g.econ
    const on=e.highT>0||e.drunkT>0
    this.fx.hidden=!on
    if(on){
      this.fx.classList.toggle('high',e.highT>0)
      this.fx.classList.toggle('drunk',e.drunkT>0)
    }
    const canvas=this.controls.canvas
    const want=e.highT>0?'blur(2.2px) saturate(1.35) brightness(1.06)'
      :e.drunkT>0?'blur(1.1px) sepia(.45) hue-rotate(-18deg) saturate(1.25)':''
    if(canvas.style.filter!==want)canvas.style.filter=want
    const iface=document.getElementById('interface')
    if(iface){
      const sway=e.drunkT>0?`rotate(${Math.sin(g.time*.9)*.7}deg) translateY(${Math.sin(g.time*.6)*3}px)`:''
      if(iface.style.transform!==sway)iface.style.transform=sway
    }
    const bar=document.querySelector('#fuelBar i') as HTMLElement|null
    const ride=g.ride
    if(bar&&ride){
      const f=clamp(ride.fuel,0,100)
      bar.style.transform=`scaleX(${f/100})`
      bar.parentElement?.classList.toggle('low',f<18)
    }
  }
  /** True while a shop dialog owns the screen (HUD early-outs like garage). */
  draw(){
    this.drawFx()
    const shop=this.econ.shop
    this.shopEl.hidden=!shop
    if(!shop)return false
    const e=this.econ,g=this.g
    const sig=[shop,g.funds,ride0(g),[...e.inv.entries()].map(([k,v])=>k+v).sort().join('|'),
      e.safeCash,[...e.safeItems.entries()].map(([k,v])=>k+v).join('|'),
      [...e.homeOwned].join(','),Object.values(e.homePaid).join(','),e.listing?.item+e.listing?.price,
      g.combat.kit.saveOwned().join(',')].join('#')
    if(sig!==this.sig){this.sig=sig;this.renderShop()}
    return true
  }
  private renderShop(){
    const e=this.econ,g=this.g,shop=e.shop!
    const head=(title:string,sub:string)=>`<div class="ecoBar"><div><h2>${title}</h2><div class="sub">${sub}</div></div><div style="display:flex;gap:8px;align-items:center"><span class="ecoCash">${money(g.funds)}</span><button type="button" class="ecoBtn ghost" data-act="close">✕</button></div></div>`
    const row=(name:string,detail:string,btn:string)=>`<div class="ecoRow"><div class="grow"><div class="nm">${name}</div><div class="dt">${detail}</div></div>${btn}</div>`
    let html=''
    if(shop==='guns'){
      const shopName=GUN_SHOPS.reduce((a,s)=>dist(g.p,s)<dist(g.p,a)?s:a,GUN_SHOPS[0]).name
      html=head(shopName,'Licensed dealer · cash on the barrelhead')+equipment.filter(x=>x.price>0).map(x=>{
        const owned=g.combat.kit.owns(x.id)
        const note=x.cls==='sniper'?'One-tap chest/head · huge vehicle damage':x.id==='rpg'?'OP — handle with care'
          :x.cls==='mg'?'Very fast fire · light show included':x.cls==='shotgun'?'Spreads 7 pellets':x.cls
        return row(x.name,`${note} · ${x.capacity} rounds`,owned?'<span class="ecoBtn good" style="pointer-events:none">Owned</span>'
          :`<button type="button" class="ecoBtn" data-act="buyGun:${x.id}">Buy ${money(x.price)}</button>`)
      }).join('')
    }else if(shop==='dealer'){
      html=head(DEALERSHIP.name,'Across from Motor Works · tell him we sent you')
      html+='<div class="ecoNote">“Hi, how are you doing today? Looking for something fast, or just browsing the floor?”<br>New models land on the floor as they arrive — the current range below is ready to drive out today.</div>'
      html+=showroom.map(s=>{
        const owned=g.fleet.owned(g,s.kind),locked=g.fleet.locked(g,s.kind)
        const btn=locked?'<span class="ecoNote">Race unlock</span>'
          :owned?`<button type="button" class="ecoBtn" data-act="buyCar:${s.kind}">Take car</button>`
          :`<button type="button" class="ecoBtn" data-act="buyCar:${s.kind}">Buy ${money(s.price)}</button>`
        return row(models[s.kind].name,s.blurb,btn)
      }).join('')
    }else if(shop==='gas'){
      const car=g.ride
      const fuel=car?Math.round(car.fuel):0
      const gallons=Math.max(0,(100-fuel)/10)
      const cost=Math.ceil(gallons*4.2)
      const station=GAS_STATIONS.reduce((a,s)=>dist(g.p,s)<dist(g.p,a)?s:a,GAS_STATIONS[0])
      const flavors=e.slushyFlavors()
      html=head(station.name,'Fuel · mart · slushy machine')
      html+=`<div class="ecoRow"><div class="grow"><div class="nm">Fuel tank</div><div class="dt">${car?fuel+'% · '+gallons.toFixed(1)+' gal to full':'No car at the pump'}</div></div><button type="button" class="ecoBtn" data-act="fuel">Fill up ${money(cost)}</button></div>`
      html+='<div class="ecoSect">Mart</div>'
      html+=row('Crisps','Salty snack','<button type="button" class="ecoBtn" data-act="buyItem:chips:1">Buy $2</button>')
      html+=row('Candy bar','Sugar rush','<button type="button" class="ecoBtn" data-act="buyItem:candy:1">Buy $1.50</button>')
      html+=row('Cola','Ice cold','<button type="button" class="ecoBtn" data-act="buyItem:soda:1">Buy $2</button>')
      html+=row('Sprite 500ml','Fizzy — mixes well','<button type="button" class="ecoBtn" data-act="buyItem:sprite:1">Buy $2.50</button>')
      html+=row('Foam cups','Stack two for a double','<button type="button" class="ecoBtn" data-act="buyItem:cup:1">Buy $1</button>')
      for(const f of flavors)html+=row('Slushy · '+f,'Machine special today','<button type="button" class="ecoBtn" data-act="buyItem:slushy:'+f+':1">Buy $3.50</button>')
      html+='<div class="ecoSect">Shells &amp; wraps</div>'
      for(const c of SHELL_COMPANIES)html+=row(c.name+' wraps',c.flavors.join(' · '),`<button type="button" class="ecoBtn" data-act="buyItem:shell:${c.id}:1">Buy $${c.price}</button>`)
    }else if(shop.startsWith('safe:')){
      const home=HOMES.find(h=>h.id===shop.slice(5))!
      html=head('Safe · '+home.name,'Cash up to $750,000 · valuables stay put')
      html+=`<div class="ecoSect">Cash · ${money(e.safeCash)} in the safe</div>`
      html+='<div class="ecoRow"><div class="grow"><div class="nm">Deposit</div></div>'
      for(const n of [1000,10000,50000])html+=`<button type="button" class="ecoBtn" data-act="depCash:${n}">$${n/1000}k</button>`
      html+='<button type="button" class="ecoBtn" data-act="depCash:all">All</button></div>'
      html+='<div class="ecoRow"><div class="grow"><div class="nm">Withdraw</div></div>'
      for(const n of [1000,10000,50000])html+=`<button type="button" class="ecoBtn" data-act="wdCash:${n}">$${n/1000}k</button>`
      html+='<button type="button" class="ecoBtn" data-act="wdCash:all">All</button></div>'
      html+='<div class="ecoSect">In the safe</div>'
      const safeRows=[...e.safeItems.entries()]
      html+=safeRows.length?safeRows.map(([id,n])=>`<div class="ecoRow"><div class="grow"><div class="nm">${e.nameFor(id)}</div><div class="dt">×${n}</div></div><button type="button" class="ecoBtn" data-act="wdItem:${id}">Take out</button></div>`).join('')
        :'<div class="ecoNote">Nothing stored yet.</div>'
      html+='<div class="ecoSect">From your pockets</div>'
      const invRows=[...e.inv.entries()]
      html+=invRows.length?invRows.map(([id,n])=>`<div class="ecoRow"><div class="grow"><div class="nm">${e.nameFor(id)}</div><div class="dt">×${n}</div></div><button type="button" class="ecoBtn" data-act="depItem:${id}">Store</button></div>`).join('')
        :'<div class="ecoNote">Pockets are empty.</div>'
    }
    this.shopEl.innerHTML=`<div class="ecoCard">${html}</div>`
  }
  private shopClick=(act:string)=>{
    const [ns,arg]=act.split(/:(.*)/s).filter((x,i)=>i<2)
    const g=this.g,e=this.econ
    if(act==='close'){this.closeShop();return}
    if(ns==='buyGun'&&arg){
      const spec=equipment.find(x=>x.id===arg)
      if(spec&&e.spend(spec.price)&&g.combat.kit.buy(arg)){
        g.cue('cash');g.say('Purchased',spec.name+' added to your wheel',3)
        g.combat.kit.slot=equipment.indexOf(spec);g.combat.kit.reveal=1.64
      }
      return
    }
    if(ns==='buyCar'&&arg){e.buyDealershipCar(arg as never);return}
    if(ns==='fuel'){
      const car=g.ride
      if(!car){g.say('No car','Drive up to the pump first.');return}
      const gallons=Math.max(0,(100-car.fuel)/10),cost=Math.ceil(gallons*4.2)
      if(cost&&e.spend(cost)){car.fuel=100;e.fuelWarned=false;g.cue('splash');g.say('Filled up',gallons.toFixed(1)+' gallons',3)}
      return
    }
    if(ns==='buyItem'){
      const parts=act.split(':')
      const id=parts.slice(1,-1).join(':')||parts[1]
      const price=ITEMS[id]?.price??(id.startsWith('slushy:')?3.5:id.startsWith('shell:')?SHELL_COMPANIES.find(c=>'shell:'+c.id===id)?.price??0:0)
      if(price>0&&e.spend(Math.round(price*100)/100)){e.add(id,1);g.cue('cash');g.say('Bought',e.nameFor(id),2)}
      return
    }
    if(ns==='depCash'){e.depositCash(arg==='all'?1e9:Number(arg));return}
    if(ns==='wdCash'){e.withdrawCash(arg==='all'?1e9:Number(arg));return}
    if(ns==='depItem'&&e.take(arg,1)){e.safeItems.set(arg,(e.safeItems.get(arg)??0)+1);g.cue('latch');return}
    if(ns==='wdItem'){
      const n=e.safeItems.get(arg)??0
      if(n>0){if(n===1)e.safeItems.delete(arg);else e.safeItems.set(arg,n-1);e.add(arg,1);g.cue('latch')}
      return
    }
  }
  // ---- phone -------------------------------------------------------------------
  private renderPhone(){
    const g=this.g,e=this.econ
    const bar=`<div class="ecoBar"><div><h2>${this.app==='home'?'Phone':titleCase(this.app)}</h2><div class="sub">${clockOf(g)} · Vespera</div></div><span class="ecoCash">${money(g.funds)}</span></div>`
    let body=''
    if(this.app==='home'){
      body='<div class="ecoGrid">'
        +appBtn('jobs','▤','Jobs')+appBtn('market','⬢','Black Market')
        +appBtn('911','☎','911')+appBtn('garage','▣','Garage')+appBtn('homes','⌂','Homes')
        +(e.offer?'<span></span>':'')+'</div>'
      if(e.offer)body+=`<div class="ecoNote">Black market offer: ${money(e.offer!.price)} for your ${e.nameFor(e.offer!.item)} — check the Market app${e.offer?'<span class="ecoBadge">!</span>':''}</div>`
      body+='<div class="ecoNote">Z / Phone button toggles this. Pockets are on X.</div>'
    }else if(this.app==='jobs'){
      body=g.jobs.activities.map(a=>{
        const pay=payText[a.id]??('$'+a.reward.toLocaleString('en-US'))
        const active=g.jobs.current===a
        return `<div class="ecoRow"><div class="grow"><div class="nm">${a.title}</div><div class="dt">${pay}${active?' · active':''}</div></div>${active?'<span class="ecoNote">Working</span>':`<button type="button" class="ecoBtn" data-act="jobStart:${a.id}">Start</button>`}</div>`
      }).join('')
    }else if(this.app==='market'){
      body='<div class="ecoSect">Buy — link up with a dealer</div>'
      for(const p of WEED_PACKS)body+=`<div class="ecoRow"><div class="grow"><div class="nm">${ITEMS[p.id].name}</div><div class="dt">Dealer brings it to you</div></div><button type="button" class="ecoBtn" data-act="linkWeed:${p.id}">Link up · ${money(p.price)}</button></div>`
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">Cough syrup</div><div class="dt">The purple ingredient</div></div><button type="button" class="ecoBtn" data-act="linkItem:syrup:35">Link up · $35</button></div>`
      for(const s of STOLEN_GUNS){
        const spec=equipment.find(x=>x.id===s.gun)
        body+=`<div class="ecoRow"><div class="grow"><div class="nm">Stolen ${spec?.name??s.gun}</div><div class="dt">Hot — equip from pockets</div></div><button type="button" class="ecoBtn" data-act="linkItem:stolen:${s.gun}:${s.price}">Link up · ${money(s.price)}</button></div>`
      }
      body+='<div class="ecoSect">Sell — list from your pockets</div>'
      body+=e.listing?`<div class="ecoRow"><div class="grow"><div class="nm">Listed: ${e.nameFor(e.listing.item)}</div><div class="dt">Asking ${money(e.listing.price)}</div></div><button type="button" class="ecoBtn" data-act="unlist">Unlist</button></div>`
        :'<div class="ecoNote">Open Pockets (X) and list an item — buyers circle every 20–45s.</div>'
      if(e.offer)body+=`<div class="ecoRow"><div class="grow"><div class="nm">Offer from ${e.offer.from}</div><div class="dt">${money(e.offer.price)} for your ${e.nameFor(e.offer.item)}</div></div><button type="button" class="ecoBtn good" data-act="acceptOffer">Accept &amp; meet</button></div>`
      if(e.dealer.active)body+=`<div class="ecoNote">${e.dealer.name} is waiting at the link-up pin. Pay in person (Use).</div>`
      if(e.buyer.active)body+=`<div class="ecoNote">${e.buyer.name} is at the meet pin. Sell with Use — or pull iron and roll the dice.</div>`
    }else if(this.app==='911'){
      body=`<div class="ecoNote">Tell dispatch what's happening — type plain words and they'll work it out.</div>`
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
        const safeBtn=e.safeAccess(h)
          ?(nearHome?`<button type="button" class="ecoBtn" data-act="openSafe:${h.id}">Safe</button>`:'<span class="ecoNote">Safe is at the house</span>')
          :''
        return `<div class="ecoRow"><div class="grow"><div class="nm">${h.name}</div><div class="dt">${money(h.price)} · ${pct}${st.owned?'':` · next payment ${money(e.rentPayment(h))} (3%)`}</div></div>`
          +(st.owned?safeBtn:`<button type="button" class="ecoBtn" data-act="payHome:${h.id}">Pay 3%</button><button type="button" class="ecoBtn" data-act="buyHome:${h.id}">Buy</button>`)
          +`<button type="button" class="ecoBtn ghost" data-act="goHome:${h.id}">Visit</button></div>`
      }).join('')
    }
    const back=this.app==='home'?'':`<button type="button" class="ecoBtn ghost" data-act="back">◂ Apps</button>`
    this.phone.innerHTML=`<div class="ecoCard">${bar}${back}${body}</div>`
  }
  private phoneClick=(act:string)=>{
    const g=this.g,e=this.econ
    if(act==='back'){this.app='home';this.renderPhone();return}
    if(act.startsWith('app:')){this.app=act.slice(4);this.renderPhone();return}
    if(act.startsWith('jobStart:')){
      const job=g.jobs.activities.find(a=>a.id===act.slice(9))
      if(job){g.jobs.track(job);this.togglePhone();g.say(job.title,'GPS set — head to the start pin.',3)}
      return
    }
    if(act.startsWith('linkWeed:')){
      const p=WEED_PACKS.find(w=>w.id===act.slice(9))!
      e.linkUpDealer('weed',p.grams,p.price);this.renderPhone();return
    }
    if(act.startsWith('linkItem:')){
      const parts=act.split(':')
      const id=parts.slice(1,-1).join(':'),price=Number(parts[parts.length-1])
      e.linkUpDealer(id.startsWith('stolen:')?id:id,1,price);this.renderPhone();return
    }
    if(act==='unlist'){e.listing=null;g.say('Unlisted','Buyers will stop circling.',2);this.renderPhone();return}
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
    if(act.startsWith('openSafe:')){
      this.phone.hidden=true;this.controls.chatTyping=false
      e.openShop('safe:'+act.slice(9));return
    }
  }
  // ---- pockets -------------------------------------------------------------------
  private renderPockets(){
    const g=this.g,e=this.econ
    const rows=[...e.inv.entries()].sort((a,b)=>a[0].localeCompare(b[0]))
    let body=''
    if(!rows.length)body='<div class="ecoNote">Pockets are empty. Gas stations and the black market fix that.</div>'
    for(const [id,n] of rows){
      const qty=id==='weed'?`${(n/10).toFixed(1)}g`:'×'+n
      let btns=''
      const btn=(act:string,label:string,cls='')=>`<button type="button" class="ecoBtn ${cls}" data-act="${act}">${label}</button>`
      if(id.startsWith('rolled:'))btns+=btn('smoke:'+id,'Smoke','hot')
      if(id==='lean')btns+=btn('drinkLean','Drink','hot')
      if(id==='purple'&&e.count('cups2')>0)btns+=btn('pourLean','Pour into double cup','good')
      if(id==='sprite'&&e.count('syrup')>0)btns+=btn('mixPurple','Mix syrup in','good')
      if(id==='cup'&&n>=2)btns+=btn('stackCups','Stack double cup','good')
      if(id==='syrup'&&e.count('sprite')>0)btns+=btn('mixPurple','Mix into sprite','good')
      if(id.startsWith('stolen:'))btns+=btn('equip:'+id.slice(7),'Equip','good')
      if(['chips','candy','soda'].includes(id))btns+=btn('eat:'+id,'Use')
      if(id.startsWith('slushy:'))btns+=btn('eat:'+id,'Drink')
      if(e.listing?.item===id)btns+=btn('unlist','Unlist')
      else btns+=btn('list:'+id,'List for sale')
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">${e.nameFor(id)}</div><div class="dt">${qty}</div></div>${btns}</div>`
    }
    // rolling bench
    const ownedShells=SHELL_COMPANIES.filter(c=>e.count('shell:'+c.id)>0)
    if(e.count('weed')>0&&ownedShells.length){
      const comp=SHELL_COMPANIES.find(c=>c.id===this.rollCompany)??ownedShells[0]
      if(!comp.flavors.includes(this.rollFlavor))this.rollFlavor=comp.flavors[0]
      body+='<div class="ecoSect">Roll up</div>'
      body+='<div class="ecoRow"><div class="grow"><div class="nm">Wrap</div></div>'
      for(const c of ownedShells)body+=`<button type="button" class="ecoBtn ${c.id===comp.id?'good':''}" data-act="rollCo:${c.id}">${c.name} ×${e.count('shell:'+c.id)}</button>`
      body+='</div><div class="ecoRow"><div class="grow"><div class="nm">Flavour</div></div>'
      for(const f of comp.flavors)body+=`<button type="button" class="ecoBtn ${f===this.rollFlavor?'good':''}" data-act="rollFl:${f}">${f}</button>`
      body+='</div>'
      body+=`<div class="ecoRow"><div class="grow"><div class="nm">Weed · ${this.rollGrams}g (bank ${e.weedGrams().toFixed(1)}g)</div></div>`
      for(const gr of [.5,1,1.5,2,3.5])body+=`<button type="button" class="ecoBtn ${gr===this.rollGrams?'good':''}" data-act="rollG:${gr}">${gr}g</button>`
      body+='</div>'
      body+=`<div class="ecoRow"><button type="button" class="ecoBtn hot" data-act="doRoll">Roll it up</button></div>`
    }
    this.pockets.innerHTML=`<div class="ecoCard"><div class="ecoBar"><div><h2>Pockets</h2><div class="sub">Cash ${money(g.funds)} · X or Pack to close</div></div><button type="button" class="ecoBtn ghost" data-act="closePockets">✕</button></div>${body}</div>`
  }
  private pocketClick=(act:string)=>{
    const g=this.g,e=this.econ
    if(act==='closePockets'){this.togglePockets();return}
    if(act.startsWith('smoke:')){e.smokeRolled(act.slice(6));this.togglePockets();return}
    if(act==='drinkLean'){e.drinkLean();this.togglePockets();return}
    if(act==='mixPurple'){e.mixPurple();if(e.count('purple')<1&&e.count('sprite')===0){}this.renderPockets();return}
    if(act==='pourLean'){e.pourLean();this.renderPockets();return}
    if(act==='stackCups'){e.stackCups();this.renderPockets();return}
    if(act.startsWith('eat:')){
      const id=act.slice(4)
      if(e.take(id,1)){
        const heal=id==='slushy'||id.startsWith('slushy:')?20:id==='soda'?15:id==='chips'?12:8
        g.hero.health=clamp(g.hero.health+heal,0,100)
        if(id.startsWith('slushy:'))g.jobs.caffeine=Math.max(g.jobs.caffeine,20)
        g.cue('snap');g.say('Consumed',e.nameFor(id),2)
      }
      this.renderPockets();return
    }
    if(act.startsWith('equip:')){
      const gun=act.slice(6)
      if(e.take('stolen:'+gun,1)&&g.combat.kit.buy(gun)){
        g.combat.kit.slot=equipment.findIndex(x=>x.id===gun)
        g.cue('equip')
        g.say('Equipped',e.nameFor('stolen:'+gun)+' — serials filed off',3)
        if(Math.random()<.3)g.law.report(g,1)
      }
      this.renderPockets();return
    }
    if(act.startsWith('list:')){
      const id=act.slice(5)
      e.listing={item:id,price:e.sellValue(id)}
      g.say('Listed',`${e.nameFor(id)} at ${money(e.listing.price)} on the black market`,3)
      this.renderPockets();return
    }
    if(act==='unlist'){e.listing=null;this.renderPockets();return}
    if(act.startsWith('rollCo:')){this.rollCompany=act.slice(7);this.rollFlavor=SHELL_COMPANIES.find(c=>c.id===this.rollCompany)?.flavors[0]??'';this.renderPockets();return}
    if(act.startsWith('rollFl:')){this.rollFlavor=act.slice(7);this.renderPockets();return}
    if(act.startsWith('rollG:')){this.rollGrams=Number(act.slice(6));this.renderPockets();return}
    if(act==='doRoll'){e.roll(this.rollCompany,this.rollFlavor,this.rollGrams);this.renderPockets();return}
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
