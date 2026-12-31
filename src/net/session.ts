import { Peer } from 'peerjs'
import type { DataConnection } from 'peerjs'
import { MAX_PLAYERS, PLAYER_COLORS, sanitizeSnapshot } from './protocol'
import type { Snapshot } from './protocol'
import {
  MARKET_ROTATION_MS, createDealerMarket, deductDealerOffer, sanitizeDealerBuyResult, sanitizeDealerMarket,
} from '../sim/drugs'
import type { DealerBuyResult, DealerMarket, DealerOffer, MarketMode } from '../sim/drugs'
import { sanitizeTradeWire } from '../sim/trade'
import type { TradeWire } from '../sim/trade'

/**
 * Peer-to-peer room session over WebRTC (PeerJS).
 *
 * Why not a server? GitHub Pages only serves static files — it cannot run a
 * game server, open sockets or hold state between visitors. So the browser
 * build talks peer-to-peer: PeerJS's public broker only introduces players
 * to each other (signalling), then voice-like data channels carry gameplay
 * straight between browsers. No account, no key, no hosting bill.
 *
 * Topology is a star: the room creator ("host") relays snapshots and chat
 * between guests like a tiny switchboard, so rooms need just one
 * well-known PeerJS id per room code. Fine for the target of ~12 players;
 * if the host leaves, the room closes and anyone can host a fresh one.
 */

export type NetStatus = 'offline' | 'connecting' | 'hosting' | 'connected' | 'error' | 'server'

export interface RosterEntry { id: string; name: string; color: number; host?: boolean }

/** A room listed by a public server (see src/net/server-session.ts). */
export interface PublicRoom {
  id: string; name: string; players: number; max: number; hostName: string; createdAt: number
  kind?: string
}

/** Where a friend currently is, as reported by the public server. */
export interface PresenceEntry {
  name: string; online: boolean; roomId: string | null; roomName: string | null; kind: string | null
}

/** The surface the UI and main loop drive, whichever transport is active. */
export interface SessionTransport {
  status: NetStatus
  roomCode: string
  selfId: string
  selfName: string
  selfColor: number
  roster: RosterEntry[]
  isHost: boolean
  /** Public-server lobby state (empty/false on the peer-to-peer transport). */
  rooms: PublicRoom[]
  serverConnected: boolean
  serverUrl: string
  onStatus: (status: NetStatus, message: string) => void
  onRoster: () => void
  onRooms: () => void
  onChat: (id: string, name: string, text: string) => void
  onJoin: (entry: RosterEntry) => void
  onLeave: (id: string, name: string) => void
  onPresence: (entries: PresenceEntry[]) => void
  onRemoteState: (id: string, name: string, color: number, snap: Snapshot) => void
  onRemoteGone: (id: string) => void
  /** Server-validated damage from another player (public-server transport). */
  onDamage: (id: string, amt: number, from: { x: number; y: number; z: number }) => void
  /** Server movement correction for our own claimed position. */
  onCorrection: (snap: Snapshot) => void
  /** Where the shared dealer market is authoritative right now. */
  readonly marketMode: MarketMode
  onMarket: (market: DealerMarket) => void
  onMarketUpdate: (dealerId: string, offers: DealerOffer[]) => void
  onMarketBuyResult: (result: DealerBuyResult) => void
  onTrade: (fromId: string, fromName: string, wire: unknown) => void
  marketRequest(): void
  marketBuy(reqId: string, dealerId: string, offerId: string, qty: number): void
  marketRefresh(): void
  /** Relay a trade message; false when the target is not in the room. */
  sendTrade(to: string, wire: TradeWire): boolean
  createRoom(name: string, code?: string): Promise<string>
  joinRoom(name: string, code: string, quickPlay?: boolean): Promise<void>
  sendState(snap: Snapshot): void
  sendChat(text: string): void
  rename(name: string): void
  setFriends(names: string[]): void
  leave(silent?: boolean): void
}

type Wire =
  | { t: 'hello'; name: string }
  | { t: 'welcome'; id: string; roster: RosterEntry[]; market?: DealerMarket }
  | { t: 'roster'; roster: RosterEntry[] }
  | { t: 'state'; id: string; name: string; color: number; snap: Snapshot }
  | { t: 'chat'; id: string; name: string; text: string }
  | { t: 'leave'; id: string }
  | { t: 'full' }
  | { t: 'market'; market: DealerMarket }
  | { t: 'market:req' }
  | { t: 'market:buy'; reqId: string; dealerId: string; offerId: string; qty: number }
  | { t: 'market:buy-result'; result: DealerBuyResult }
  | { t: 'market:refresh' }
  | { t: 'trade'; to?: string; from?: string; name?: string; wire: TradeWire }

const PREFIX = 'ember-shores-vespera-v1'
export const PUBLIC_CODE = 'PUBLIC'

export function roomCodeOf(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

export function hostIdFor(code: string): string {
  return `${PREFIX}-h-${roomCodeOf(code).toLowerCase()}`
}

export function randomRoomCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)]
  return code
}

export function cleanName(raw: string, fallback: string): string {
  const name = raw.replace(/\s+/g, ' ').trim().slice(0, 18)
  return name || fallback
}

/** Chat text: same whitespace hygiene, but room to actually say something. */
export function cleanChat(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 240)
}

export function defaultName(): string {
  const saved = (() => { try { return localStorage.getItem('breakwater.net.name') } catch { return null } })()
  if (saved) return saved
  const birds = ['Marlin', 'Puffin', 'Tern', 'Gull', 'Kite', 'Orca', 'Sloop', 'Reef']
  return birds[Math.floor(Math.random() * birds.length)] + '-' + Math.floor(10 + Math.random() * 89)
}

export class NetSession implements SessionTransport {
  status: NetStatus = 'offline'
  roomCode = ''
  selfId = ''
  selfName = ''
  selfColor = 0xff5e7a
  roster: RosterEntry[] = []
  isHost = false
  rooms: PublicRoom[] = []
  serverConnected = false
  serverUrl = ''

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
  onMarketUpdate: (_dealerId: string, _offers: DealerOffer[]) => void = () => {}
  onMarketBuyResult: (_result: DealerBuyResult) => void = () => {}
  onTrade: (_fromId: string, _fromName: string, _wire: unknown) => void = () => {}

  /** Hosts run the room's market on this machine; guests follow the host. */
  get marketMode(): MarketMode {
    if (this.status === 'hosting' && this.isHost) return 'host'
    if (this.status === 'connected') return 'guest'
    return 'offline'
  }

  private peer: Peer | null = null
  private guests = new Map<string, DataConnection>()
  private hostConn: DataConnection | null = null
  private joinTimer = 0
  private settleJoin: (() => void) | null = null
  private failJoin: ((message: string) => void) | null = null
  private hostMarket: DealerMarket | null = null
  private marketTimer = 0
  private lastHostRefresh = 0
  private refreshTimer = 0

  private setStatus(status: NetStatus, message = '') {
    this.status = status
    this.onStatus(status, message)
  }

  private colorAt(index: number): number {
    return PLAYER_COLORS[index % PLAYER_COLORS.length]
  }

  /** Host a new room (the creator's browser is the relay). */
  async createRoom(name: string, code = randomRoomCode()): Promise<string> {
    this.leave(true)
    const clean = roomCodeOf(code) || randomRoomCode()
    this.roomCode = clean
    this.selfName = cleanName(name, defaultName())
    this.selfColor = this.colorAt(0)
    this.isHost = true
    this.setStatus('connecting', `Hosting room ${clean}…`)
    const peer = new Peer(hostIdFor(clean), { debug: 0 })
    this.peer = peer
    try {
      await new Promise<void>((resolve, reject) => {
        peer.on('open', id => { this.selfId = id; resolve() })
        peer.on('error', err => reject(new Error(describeError(err, clean))))
      })
    } catch (e) {
      this.leave(true)
      this.setStatus('error', e instanceof Error ? e.message : 'Could not host the room.')
      throw e
    }
    this.roster = [{ id: this.selfId, name: this.selfName, color: this.selfColor, host: true }]
    peer.on('connection', conn => this.acceptGuest(conn))
    peer.on('error', err => this.setStatus('error', describeError(err, clean)))
    peer.on('disconnected', () => peer.reconnect())
    // The host owns the room's shared dealer market: create it before announcing
    // the room so the status callback can already read it.
    this.ensureHostMarket()
    this.setStatus('hosting', `Room ${clean} is open — share the code or invite link.`)
    this.onMarket(this.hostMarket!)
    window.clearInterval(this.marketTimer)
    this.marketTimer = window.setInterval(() => {
      if (!this.isHost || this.status !== 'hosting' || !this.hostMarket) return
      if (Date.now() >= this.hostMarket.nextRefreshAt) {
        this.rotateHostMarket()
        this.publishHostMarket()
      }
    }, 1000)
    this.onRoster()
    return clean
  }

  // ---- host-side shared dealer market ------------------------------------------
  private ensureHostMarket(): DealerMarket {
    const now = Date.now()
    if (!this.hostMarket || now >= this.hostMarket.nextRefreshAt) {
      const rotation = this.hostMarket ? this.hostMarket.rotation + 1 : Math.floor(now / MARKET_ROTATION_MS)
      this.hostMarket = createDealerMarket(rotation, now, now + MARKET_ROTATION_MS)
    }
    return this.hostMarket
  }
  private rotateHostMarket(): DealerMarket {
    const now = Date.now()
    const rotation = (this.hostMarket?.rotation ?? Math.floor(now / MARKET_ROTATION_MS)) + 1
    this.hostMarket = createDealerMarket(rotation, now, now + MARKET_ROTATION_MS)
    return this.hostMarket
  }
  /** Push the host's market to our own economy and every guest. */
  private publishHostMarket() {
    if (!this.hostMarket) return
    this.broadcast({ t: 'market', market: this.hostMarket })
    this.onMarket(this.hostMarket)
  }
  private hostMarketBuy(reqId: string, dealerId: string, offerId: string, qty: number): DealerBuyResult {
    const market = this.ensureHostMarket()
    const dealer = market.dealers.find(d => d.id === dealerId)
    const offer = dealer?.offers.find(o => o.id === offerId)
    let result: DealerBuyResult
    if (!dealer || !offer) result = { reqId, ok: false, message: 'Sold out — that line is gone.' }
    else if (!Number.isInteger(qty) || qty < 1 || qty > offer.qty) result = { reqId, ok: false, message: `Only ${offer.qty} left in stock.` }
    else if (!deductDealerOffer(market, dealerId, offerId, qty)) result = { reqId, ok: false, message: 'Stock changed — try again.' }
    else result = { reqId, ok: true, dealerId, offerId, qty, price: offer.price * qty }
    return result
  }
  marketRequest() {
    if (this.status === 'hosting' && this.isHost) {
      this.onMarket(this.ensureHostMarket())
    } else if (this.status === 'connected' && this.hostConn) {
      this.send(this.hostConn, { t: 'market:req' })
    }
  }
  marketBuy(reqId: string, dealerId: string, offerId: string, qty: number) {
    if (this.status === 'hosting' && this.isHost) {
      const result = this.hostMarketBuy(reqId, dealerId, offerId, qty)
      if (result.ok) {
        // Guests see the new stock; our own economy applies the result below.
        this.broadcast({ t: 'market', market: this.hostMarket! })
      }
      this.onMarketBuyResult(result)
    } else if (this.status === 'connected' && this.hostConn) {
      this.send(this.hostConn, { t: 'market:buy', reqId, dealerId, offerId, qty })
    }
  }
  marketRefresh() {
    if (this.status === 'hosting' && this.isHost) this.hostRefresh()
    else if (this.status === 'connected' && this.hostConn) {
      this.send(this.hostConn, { t: 'market:refresh' })
    }
  }
  /** Rotate the shared market now, or as soon as the short cooldown allows. */
  private hostRefresh() {
    const run = () => {
      this.refreshTimer = 0
      this.lastHostRefresh = Date.now()
      this.rotateHostMarket()
      this.publishHostMarket()
    }
    const wait = this.lastHostRefresh + 1500 - Date.now()
    if (wait <= 0) run()
    else if (!this.refreshTimer) this.refreshTimer = window.setTimeout(run, wait)
  }
  sendTrade(to: string, wire: TradeWire): boolean {
    const clean = sanitizeTradeWire(wire)
    if (!clean || !to || to === this.selfId) return false
    if (this.status === 'hosting' && this.isHost) {
      const conn = this.guests.get(to)
      if (!conn) return false
      this.send(conn, { t: 'trade', from: this.selfId, name: this.selfName, wire: clean })
      return true
    }
    if (this.status === 'connected' && this.hostConn) {
      if (!this.roster.some(r => r.id === to)) return false
      this.send(this.hostConn, { t: 'trade', to, wire: clean })
      return true
    }
    return false
  }

  /** Join a room by code; `PUBLIC` first tries to join, then hosts if empty. */
  async joinRoom(name: string, code: string, quickPlay = false): Promise<void> {
    this.leave(true)
    const clean = roomCodeOf(code)
    if (!clean) throw new Error('Type a room code first.')
    this.roomCode = clean
    this.selfName = cleanName(name, defaultName())
    this.isHost = false
    this.setStatus('connecting', quickPlay ? 'Looking for an open room…' : `Joining room ${clean}…`)
    const peer = new Peer({ debug: 0 })
    this.peer = peer
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('Timed out reaching the room host.')), 9000)
        peer.on('open', id => { this.selfId = id; window.clearTimeout(timer); resolve() })
        peer.on('error', err => { window.clearTimeout(timer); reject(new Error(describeError(err, clean))) })
      })
      await this.connectToHost(peer, clean)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not join the room.'
      if (quickPlay && clean === PUBLIC_CODE && /no such room|not found|unavailable|timed out/i.test(message)) {
        return void (await this.createRoom(this.selfName, PUBLIC_CODE))
      }
      this.leave(true)
      this.setStatus('error', message)
      throw e
    }
  }

  private connectToHost(peer: Peer, code: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const conn = peer.connect(hostIdFor(code), { reliable: true })
      this.hostConn = conn
      this.failJoin = message => reject(new Error(message))
      this.settleJoin = () => resolve()
      this.joinTimer = window.setTimeout(() => {
        if (this.failJoin) { const fail = this.failJoin; this.clearJoinWait(); fail('No host answered — that room code may not be open yet.') }
      }, 9000)
      conn.on('open', () => this.send(conn, { t: 'hello', name: this.selfName }))
      conn.on('data', raw => this.onWire(raw, conn))
      conn.on('close', () => this.onHostClosed())
      conn.on('error', () => {
        if (this.failJoin) { const fail = this.failJoin; this.clearJoinWait(); fail(`No host answered — room ${code} is not open.`) }
      })
      peer.on('error', err => {
        const type = (err as { type?: string }).type ?? ''
        if (type === 'peer-unavailable' && this.failJoin) {
          const fail = this.failJoin; this.clearJoinWait(); fail(`No host answered — room ${code} is not open.`)
        }
      })
    })
  }

  private clearJoinWait() {
    window.clearTimeout(this.joinTimer)
    this.settleJoin = null
    this.failJoin = null
  }

  private acceptGuest(conn: DataConnection) {
    conn.on('data', raw => this.onWire(raw, conn))
    conn.on('close', () => this.dropGuest(conn.peer))
    conn.on('error', () => this.dropGuest(conn.peer))
    conn.on('open', () => {
      if (this.roster.length >= MAX_PLAYERS) {
        this.send(conn, { t: 'full' })
        window.setTimeout(() => conn.close(), 300)
      }
    })
  }

  private dropGuest(id: string) {
    const entry = this.roster.find(r => r.id === id)
    this.guests.delete(id)
    if (!entry) return
    this.roster = this.roster.filter(r => r.id !== id)
    this.broadcast({ t: 'leave', id })
    this.broadcastRoster()
    this.onRemoteGone(id)
    this.onLeave(id, entry.name)
  }

  private onHostClosed() {
    if (this.isHost || this.status === 'offline') return
    const fail = this.failJoin
    this.clearJoinWait()
    this.leave(true)
    if (fail) fail('The room host left, so the room closed.')
    else this.setStatus('error', 'The room host left — create a new room to keep playing together.')
  }

  private onWire(raw: unknown, from: DataConnection) {
    if (!raw || typeof raw !== 'object' || !('t' in raw)) return
    const msg = raw as Wire
    if (this.isHost) {
      if (from === undefined) return
      const guestId = from.peer
      if (msg.t === 'hello') {
        this.guests.set(guestId, from)
        const prior = this.roster.find(r => r.id === guestId)
        if (!prior && this.roster.length >= MAX_PLAYERS) { this.send(from, { t: 'full' }); return }
        const entry: RosterEntry = {
          id: guestId, name: cleanName(msg.name, 'Guest'),
          color: prior?.color ?? this.colorAt(this.roster.length),
        }
        this.roster = [...this.roster.filter(r => r.id !== guestId), entry]
        if (guestId === this.selfId) this.selfColor = entry.color
        this.send(from, { t: 'welcome', id: guestId, roster: this.roster, market: this.ensureHostMarket() })
        this.broadcastRoster(except(from))
        this.onJoin(entry)
        this.onRoster()
        return
      }
      const known = this.roster.find(r => r.id === guestId)
      if (!known) return
      if (msg.t === 'state') {
        const snap = sanitizeSnapshot(msg.snap)
        if (!snap) return
        this.onRemoteState(guestId, known.name, known.color, snap)
        this.broadcast({ t: 'state', id: guestId, name: known.name, color: known.color, snap }, except(from))
      } else if (msg.t === 'chat') {
        const text = cleanChat(String(msg.text ?? ''))
        if (!text) return
        this.onChat(guestId, known.name, text)
        this.broadcast({ t: 'chat', id: guestId, name: known.name, text }, except(from))
      } else if (msg.t === 'market:req') {
        this.send(from, { t: 'market', market: this.ensureHostMarket() })
      } else if (msg.t === 'market:buy') {
        const reqId = String(msg.reqId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
        if (!reqId) return
        const result = this.hostMarketBuy(reqId, String(msg.dealerId ?? ''), String(msg.offerId ?? ''), Number(msg.qty))
        // Keep the host's own economy in step, tell the other guests, and send
        // the buyer just the result (it deducts the same stock locally). On a
        // failed sale the buyer also gets the fresh stock before the result.
        this.onMarket(this.hostMarket!)
        this.broadcast({ t: 'market', market: this.hostMarket! }, result.ok ? except(from) : undefined)
        this.send(from, { t: 'market:buy-result', result })
      } else if (msg.t === 'market:refresh') {
        const now = Date.now()
        // Acknowledge straight away so the payer sees the request landed; if the
        // cooldown is active the fresh rotation follows when it expires.
        if (now - this.lastHostRefresh < 1500) this.send(from, { t: 'market', market: this.ensureHostMarket() })
        this.hostRefresh()
      } else if (msg.t === 'trade') {
        const wire = sanitizeTradeWire(msg.wire)
        if (!wire) return
        const to = typeof msg.to === 'string' ? msg.to : ''
        if (to === this.selfId) {
          this.onTrade(guestId, known.name, wire)
        } else {
          const conn = this.guests.get(to)
          if (conn) this.send(conn, { t: 'trade', from: guestId, name: known.name, wire })
        }
      }
      return
    }
    // Guest side: everything arrives from the host connection.
    if (msg.t === 'welcome') {
      this.selfId = msg.id
      this.selfColor = this.rosterColor(msg.id)
      this.roster = msg.roster
      this.setStatus('connected', `Connected to room ${this.roomCode}.`)
      const market = sanitizeDealerMarket(msg.market)
      if (market) this.onMarket(market)
      this.onRoster()
      const settle = this.settleJoin
      this.clearJoinWait()
      settle?.()
    } else if (msg.t === 'market') {
      const market = sanitizeDealerMarket(msg.market)
      if (market) this.onMarket(market)
    } else if (msg.t === 'market:buy-result') {
      const result = sanitizeDealerBuyResult(msg.result)
      if (result) this.onMarketBuyResult(result)
    } else if (msg.t === 'trade') {
      if (typeof msg.from === 'string' && msg.from !== this.selfId)
        this.onTrade(msg.from, cleanName(String(msg.name ?? ''), 'Player'), msg.wire)
    } else if (msg.t === 'roster') {
      this.roster = msg.roster
      this.onRoster()
    } else if (msg.t === 'state') {
      const snap = sanitizeSnapshot(msg.snap)
      if (!snap || msg.id === this.selfId) return
      if (!this.roster.some(r => r.id === msg.id)) {
        this.roster = [...this.roster, { id: msg.id, name: cleanName(msg.name, 'Guest'), color: msg.color }]
        this.onRoster()
      }
      this.onRemoteState(msg.id, cleanName(msg.name, 'Guest'), msg.color, snap)
    } else if (msg.t === 'chat') {
      this.onChat(msg.id, cleanName(msg.name, 'Guest'), String(msg.text ?? '').slice(0, 240))
    } else if (msg.t === 'leave') {
      this.roster = this.roster.filter(r => r.id !== msg.id)
      this.onRemoteGone(msg.id)
      this.onRoster()
    } else if (msg.t === 'full') {
      const fail = this.failJoin
      this.clearJoinWait()
      this.leave(true)
      if (fail) fail('That room is full (12 players max).')
      else this.setStatus('error', 'That room is full (12 players max).')
    }
  }

  private rosterColor(id: string): number {
    return this.roster.find(r => r.id === id)?.color ?? this.selfColor
  }

  private send(conn: DataConnection, msg: Wire) {
    try { if (conn.open) conn.send(msg) } catch { /* peer vanished mid-send */ }
  }

  private broadcast(msg: Wire, skip?: DataConnection) {
    for (const conn of this.guests.values()) if (conn !== skip) this.send(conn, msg)
  }

  private broadcastRoster(skip?: DataConnection) {
    this.broadcast({ t: 'roster', roster: this.roster }, skip)
  }

  /** Stream this player's snapshot. Guests send it to the host; the host relays. */
  sendState(snap: Snapshot) {
    if (this.status !== 'hosting' && this.status !== 'connected') return
    if (this.isHost) this.broadcast({ t: 'state', id: this.selfId, name: this.selfName, color: this.selfColor, snap })
    else if (this.hostConn) this.send(this.hostConn, { t: 'state', id: this.selfId, name: this.selfName, color: this.selfColor, snap })
  }

  /** Peer rooms have no presence service; friends are matched in-room. */
  setFriends(_names: string[]) {}

  rename(name: string) {
    const clean = cleanName(name, this.selfName)
    this.selfName = clean
    if (this.isHost) {
      this.roster = this.roster.map(r => r.id === this.selfId ? { ...r, name: clean } : r)
      this.broadcastRoster()
      this.onRoster()
    } else if (this.hostConn) {
      this.send(this.hostConn, { t: 'hello', name: clean })
    }
  }

  sendChat(text: string) {
    const clean = cleanChat(text)
    if (!clean || this.status === 'offline' || this.status === 'connecting') return
    this.onChat(this.selfId, this.selfName, clean)
    if (this.isHost) this.broadcast({ t: 'chat', id: this.selfId, name: this.selfName, text: clean })
    else if (this.hostConn) this.send(this.hostConn, { t: 'chat', id: this.selfId, name: this.selfName, text: clean })
  }

  leave(silent = false) {
    window.clearTimeout(this.joinTimer)
    this.clearJoinWait()
    try {
      if (this.isHost) this.broadcast({ t: 'leave', id: this.selfId })
      else if (this.hostConn) this.send(this.hostConn, { t: 'leave', id: this.selfId })
    } catch { /* socket already down */ }
    for (const conn of this.guests.values()) { try { conn.close() } catch { /* already closed */ } }
    try { this.hostConn?.close() } catch { /* already closed */ }
    try { this.peer?.destroy() } catch { /* already destroyed */ }
    this.peer = null
    this.hostConn = null
    this.guests.clear()
    this.roster = []
    this.roomCode = ''
    this.isHost = false
    this.hostMarket = null
    window.clearInterval(this.marketTimer)
    this.marketTimer = 0
    window.clearTimeout(this.refreshTimer)
    this.refreshTimer = 0
    this.lastHostRefresh = 0
    if (!silent) this.setStatus('offline', 'Left the room.')
    else this.status = 'offline'
  }
}

/** The connection a relayed broadcast must not bounce back to. */
function except(conn: DataConnection): DataConnection {
  return conn
}

function describeError(err: unknown, code: string): string {
  const type = (err as { type?: string })?.type ?? ''
  if (type === 'unavailable-id') return `Room ${code} is already hosted by someone else — join it instead.`
  if (type === 'peer-unavailable') return `No host answered — room ${code} is not open.`
  if (type === 'network' || type === 'server-error') return 'Could not reach the signalling server. Check your connection and try again.'
  if (type === 'browser-incompatible') return 'This browser cannot do WebRTC multiplayer.'
  return err instanceof Error ? err.message : 'Multiplayer connection failed.'
}
