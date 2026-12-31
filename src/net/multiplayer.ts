import { NetSession, defaultName } from './session'
import type { NetStatus, PresenceEntry, PublicRoom, RosterEntry, SessionTransport } from './session'
import { ServerSession, normalizeServerUrl } from './server-session'
import type { Snapshot } from './protocol'
import type { DealerBuyResult, DealerMarket, DealerOffer, MarketMode } from '../sim/drugs'
import type { TradeWire } from '../sim/trade'

/**
 * One session object for the game/UI, whichever transport is underneath:
 * peer-to-peer rooms (default, no server needed) or a persistent public
 * server (see server/server.mjs). State is read live from the active
 * transport, and its callbacks are forwarded here, so swapping
 * transports never rewires the game.
 */
export class Multiplayer implements SessionTransport {
  onStatus: (status: NetStatus, message: string) => void = () => {}
  onRoster: () => void = () => {}
  onRooms: () => void = () => {}
  onChat: (id: string, name: string, text: string) => void = () => {}
  onJoin: (entry: RosterEntry) => void = () => {}
  onLeave: (id: string, name: string) => void = () => {}
  onPresence: (entries: PresenceEntry[]) => void = () => {}
  onRemoteState: (id: string, name: string, color: number, snap: Snapshot) => void = () => {}
  onRemoteGone: (id: string) => void = () => {}
  onDamage: (id: string, amt: number, from: { x: number; y: number; z: number }) => void = () => {}
  onCorrection: (snap: Snapshot) => void = () => {}
  onMarket: (market: DealerMarket) => void = () => {}
  onMarketUpdate: (dealerId: string, offers: DealerOffer[]) => void = () => {}
  onMarketBuyResult: (result: DealerBuyResult) => void = () => {}
  onTrade: (fromId: string, fromName: string, wire: unknown) => void = () => {}

  private transport: SessionTransport = new NetSession()

  constructor() {
    this.wire(this.transport)
  }

  get status() { return this.transport.status }
  get roomCode() { return this.transport.roomCode }
  get selfId() { return this.transport.selfId }
  get selfName() { return this.transport.selfName }
  set selfName(v: string) { this.transport.selfName = v }
  get selfColor() { return this.transport.selfColor }
  get roster() { return this.transport.roster }
  get isHost() { return this.transport.isHost }
  get rooms() { return this.transport.rooms }
  get serverConnected() { return this.transport.serverConnected }
  get serverUrl() { return this.transport.serverUrl }
  get marketMode(): MarketMode { return this.transport.marketMode }

  private wire(t: SessionTransport) {
    t.onStatus = (status, message) => this.onStatus(status, message)
    t.onRoster = () => this.onRoster()
    t.onRooms = () => this.onRooms()
    t.onChat = (...args) => this.onChat(...args)
    t.onJoin = entry => this.onJoin(entry)
    t.onLeave = (...args) => this.onLeave(...args)
    t.onPresence = entries => this.onPresence(entries)
    t.onRemoteState = (...args) => this.onRemoteState(...args)
    t.onRemoteGone = id => this.onRemoteGone(id)
    t.onDamage = (...args) => this.onDamage(...args)
    t.onCorrection = snap => this.onCorrection(snap)
    t.onMarket = market => this.onMarket(market)
    t.onMarketUpdate = (dealerId, offers) => this.onMarketUpdate(dealerId, offers)
    t.onMarketBuyResult = result => this.onMarketBuyResult(result)
    t.onTrade = (fromId, fromName, wire) => this.onTrade(fromId, fromName, wire)
  }

  marketRequest() { this.transport.marketRequest() }
  marketBuy(reqId: string, dealerId: string, offerId: string, qty: number) { this.transport.marketBuy(reqId, dealerId, offerId, qty) }
  marketRefresh() { this.transport.marketRefresh() }
  sendTrade(to: string, wire: TradeWire): boolean { return this.transport.sendTrade(to, wire) }

  get usingServer() { return this.transport instanceof ServerSession }

  private adopt(t: SessionTransport) {
    for (const entry of this.roster) if (entry.id !== this.selfId) this.onRemoteGone(entry.id)
    this.transport = t
    this.wire(t)
  }

  /** Switch to a public server (persisted so the next visit reconnects). */
  async connectServer(url: string, name = ''): Promise<void> {
    const clean = normalizeServerUrl(url)
    if (!clean) throw new Error('Type a server address first.')
    try { localStorage.setItem('breakwater.net.server', clean) } catch { /* private mode */ }
    const previous = this.transport
    const carryName = name || this.selfName
    try { previous.leave(true) } catch { /* already down */ }
    if (previous instanceof ServerSession) previous.disconnect()
    const next = new ServerSession()
    this.adopt(next)
    try {
      await next.connect(clean, carryName || defaultName())
    } catch (e) {
      this.adopt(previous)
      throw e
    }
  }

  disconnectServer() {
    try { localStorage.removeItem('breakwater.net.server') } catch { /* private mode */ }
    if (this.transport instanceof ServerSession) this.transport.disconnect()
    this.adopt(new NetSession())
    this.onStatus('offline', 'Peer-to-peer mode. Create or join a room — no server needed.')
    this.onRooms()
    this.onRoster()
  }

  configuredServer(): string {
    const fromQuery = new URLSearchParams(location.search).get('server')
    if (fromQuery) {
      const clean = normalizeServerUrl(fromQuery)
      try { localStorage.setItem('breakwater.net.server', clean) } catch { /* private mode */ }
      return clean
    }
    const fromBuild = import.meta.env.VITE_NET_SERVER as string | undefined
    if (fromBuild) return normalizeServerUrl(fromBuild)
    try { return normalizeServerUrl(localStorage.getItem('breakwater.net.server') ?? '') } catch { return '' }
  }

  createRoom(name: string, code?: string): Promise<string> {
    return this.transport.createRoom(name, code)
  }

  createPublicRoom(name: string, roomName = '', kind = 'freeroam', max = 12): Promise<string> {
    if (this.transport instanceof ServerSession) return this.transport.createPublicRoom(name, roomName, kind, max)
    throw new Error('Connect to a public server first — public rooms live there.')
  }

  rename(name: string) { this.transport.rename(name) }
  setFriends(names: string[]) { this.transport.setFriends(names) }

  joinRoom(name: string, code: string, quickPlay?: boolean): Promise<void> {
    return this.transport.joinRoom(name, code, quickPlay)
  }

  refreshRooms() {
    if (this.transport instanceof ServerSession) this.transport.refreshRooms()
  }

  sendState(snap: Snapshot) { this.transport.sendState(snap) }
  sendChat(text: string) { this.transport.sendChat(text) }

  leave(silent = false) {
    this.transport.leave(silent)
  }
}
