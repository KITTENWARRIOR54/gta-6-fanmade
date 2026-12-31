// Ember Shores public-room server — authoritative relay.
//
// Holds rooms open 24/7 (listed public rooms + unlisted code rooms) and is
// the referee for everything clients claim about each other:
//   - movement: positions are speed-checked against each member's last
//     accepted anchor; teleports/speed hacks are clamped and corrected
//     back to the sender (legit respawns re-acquire after a few mutually
//     consistent snapshots).
//   - gunfire: clients report shot origin/aim point only. The server
//     ray-tests those against tracked victim positions and emits damage
//     itself, rate-limited per weapon. Client-claimed damage is ignored.
//   - time: every accepted snapshot is stamped with server time + tick,
//     which clients use for jitter-buffer interpolation.
// Clients still simulate their own bodies, cars and the local world (a
// full-simulation headless server is a separate, much larger project);
// this server makes the shared player layer trustworthy and in sync.
//
// Run anywhere Node >= 20 runs:  npm install && PORT=8080 node server.mjs
// Health check: GET /health

import { createServer } from 'http'
import { WebSocketServer } from 'ws'
import {
  createDealerMarket, deductDealerOffer, sanitizeTradeWire, MARKET_ROTATION_MS,
} from './dealer-market.mjs'

const PORT = Number(process.env.PORT || 8080)
const HOST = process.env.HOST || '0.0.0.0'
const MAX_PLAYERS = 12
const COLORS = [
  0xff5e7a, 0x37c8ff, 0xffb02e, 0x2fe6a8, 0xb47aff, 0xff8a3d,
  0x4dd0e1, 0xf2e14c, 0x7ee787, 0xff6b9d, 0x6ea8ff, 0xe8e3d3,
]
const MODES = new Set(['foot', 'car', 'bike', 'heli', 'surf'])
const ROOM_KINDS = new Set(['freeroam', 'cruise', 'race'])

const cleanName = (raw, fallback) => {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 18)
  return name || fallback
}
const cleanChat = raw => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 240)
const roomCodeOf = raw => String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
const slug = raw => String(raw ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24)
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const NUM_FIELDS = [
  'x', 'y', 'z', 'h', 'vx', 'vy', 'vz', 'speed', 'stride',
  'color', 'steer', 'wheel', 'roll', 'pitch', 'lean', 'bank', 'rotor', 'fan', 'rpm', 'spin', 'mph', 'clock',
  'helm', 'focus', 'turn', 'hp',
]
function sanitizeSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 1 || !MODES.has(raw.mode)) return null
  const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0)
  const snap = {
    v: 1, mode: raw.mode,
    x: num(raw.x, -500, 2000), y: num(raw.y, -20, 400), z: num(raw.z, -1000, 1200), h: num(raw.h, -20, 20),
    vx: num(raw.vx, -120, 120), vy: num(raw.vy, -80, 80), vz: num(raw.vz, -120, 120),
    speed: num(raw.speed, 0, 120), stride: num(raw.stride, -10000, 10000),
    swimming: raw.swimming === true, grounded: raw.grounded !== false, brake: raw.brake === true,
  }
  for (const f of NUM_FIELDS) {
    if (f in snap) continue
    if (typeof raw[f] === 'number' && Number.isFinite(raw[f])) snap[f] = num(raw[f], -10000, 10000)
  }
  if (typeof raw.kind === 'string') snap.kind = raw.kind.slice(0, 20)
  if (raw.bikeKind === 'cruiser' || raw.bikeKind === 'sport') snap.bikeKind = raw.bikeKind
  if (typeof raw.bikeColour === 'number') snap.bikeColour = Math.min(3, Math.max(0, Math.round(raw.bikeColour)))
  if (typeof raw.seq === 'number' && Number.isFinite(raw.seq)) snap.seq = Math.floor(num(raw.seq, 0, 2147483647))
  if (typeof raw.t === 'number' && Number.isFinite(raw.t)) snap.t = num(raw.t, 0, 1e9)
  snap.horn = raw.horn === true
  snap.female = raw.female === true
  if (typeof raw.item === 'string') snap.item = raw.item.slice(0, 16)
  if (typeof raw.top === 'string') snap.top = raw.top.slice(0, 16)
  if (typeof raw.shorts === 'string') snap.shorts = raw.shorts.slice(0, 16)
  if (typeof raw.pilotSide === 'number') snap.pilotSide = raw.pilotSide < 0 ? -1 : 1
  // Passenger seats: which seat (0 front right, 1.. rear bench) and the id
  // of the driver whose car this player is riding in.
  if (typeof raw.seat === 'number' && Number.isFinite(raw.seat)) snap.seat = Math.floor(num(raw.seat, 0, 7))
  if (typeof raw.rideBy === 'string' && raw.rideBy.length) snap.rideBy = raw.rideBy.slice(0, 80)
  if (typeof raw.fireSeq === 'number' && Number.isFinite(raw.fireSeq)) snap.fireSeq = Math.floor(num(raw.fireSeq, 0, 2147483647))
  for (const f of ['fx', 'ox']) if (typeof raw[f] === 'number') snap[f] = num(raw[f], -500, 2000)
  for (const f of ['fz', 'oz']) if (typeof raw[f] === 'number') snap[f] = num(raw[f], -1000, 1200)
  for (const f of ['fy', 'oy']) if (typeof raw[f] === 'number') snap[f] = num(raw[f], -20, 400)
  // NOTE: client-claimed damage (dmgId/dmgSeq/dmgAmt) is deliberately NOT
  // copied — the server computes damage itself from shot events below.
  return snap
}

const MAX_SPEED = { foot: 14, car: 68, bike: 58, heli: 52, surf: 34 }
const GUN_DMG = { revolver: 18, shotgun: 30, rifle: 11 }
const GUN_INTERVAL = { revolver: 420, shotgun: 860, rifle: 118 }
let serverTick = 0

const raySphere = (fx, fy, fz, tx, ty, tz, cx, cy, cz, r) => {
  const dx = tx - fx, dy = ty - fy, dz = tz - fz
  const a = dx * dx + dy * dy + dz * dz
  if (a < 1e-9) return Infinity
  const ox = fx - cx, oy = fy - cy, oz = fz - cz
  const b = 2 * (ox * dx + oy * dy + oz * dz), c = ox * ox + oy * oy + oz * oz - r * r
  const disc = b * b - 4 * a * c
  if (disc < 0) return Infinity
  return (-b - Math.sqrt(disc)) / (2 * a)
}

/** Speed-checked movement. Returns the snap to forward (possibly clamped
 * toward the anchor); a correction is sent to the sender when clamped. */
function validateMove(member, snap, now) {
  const a = member.anchor
  if (!a) {
    member.anchor = { snap, at: now }
    member.pending = null
    return snap
  }
  const dt = Math.max(.001, (now - a.at) / 1000)
  const maxStep = MAX_SPEED[snap.mode] * dt + 6 + (snap.mode !== a.snap.mode ? 30 : 0)
  const d = Math.hypot(snap.x - a.snap.x, snap.y - a.snap.y, snap.z - a.snap.z)
  if (d <= maxStep) {
    member.anchor = { snap, at: now }
    member.pending = null
    return snap
  }
  // Too far: is this a coherent new anchor (respawn/teleport-in) or a hack?
  const p = member.pending
  if (p) {
    const pdt = Math.max(.001, (now - p.at) / 1000)
    const pd = Math.hypot(snap.x - p.snap.x, snap.y - p.snap.y, snap.z - p.snap.z)
    const pMax = MAX_SPEED[snap.mode] * pdt + 6 + (snap.mode !== p.snap.mode ? 30 : 0)
    if (pd <= pMax) {
      member.pending = { snap, at: now, count: p.count + 1 }
      if (p.count + 1 >= 3) {
        member.anchor = { snap, at: now }
        member.pending = null
        return snap
      }
    } else member.pending = { snap, at: now, count: 1 }
  } else member.pending = { snap, at: now, count: 1 }
  const k = d > 0 ? maxStep / d : 0
  const clamped = {
    ...snap,
    x: a.snap.x + (snap.x - a.snap.x) * k,
    y: a.snap.y + (snap.y - a.snap.y) * k,
    z: a.snap.z + (snap.z - a.snap.z) * k,
  }
  if (now - member.lastCorrectAt > 100) {
    member.lastCorrectAt = now
    clamped.st = now
    clamped.tick = ++serverTick
    send(member.ws, { type: 'correct', snap: clamped })
  }
  return clamped
}

/** Server-side damage: recompute the hit from the reported shot event
 * against tracked victim positions, rate-limited per weapon. */
function validateShot(member, snap, now) {
  if (snap.fireSeq == null || snap.fireSeq <= member.lastFireSeq) return
  member.lastFireSeq = snap.fireSeq
  const gun = snap.item && GUN_DMG[snap.item] ? snap.item : null
  if (!gun) return // rpg/molotov projectiles and unknown items are not hitscan
  if (now - member.lastShotAt < GUN_INTERVAL[gun] * .75) return
  if (snap.fx == null || snap.fy == null || snap.fz == null) return
  member.lastShotAt = now
  const room = rooms.get(member.roomId)
  if (!room) return
  // Origin must plausibly be the shooter's gun (within 4m of their anchor).
  let ox = snap.ox, oy = snap.oy, oz = snap.oz
  const anchor = member.anchor?.snap
  if (ox == null || !anchor || Math.hypot(ox - anchor.x, oy - anchor.y, oz - anchor.z) > 4) {
    const base = anchor ?? snap
    ox = base.x; oy = base.y + 1.3; oz = base.z
  }
  for (const victim of room.members.values()) {
    if (victim === member || !victim.lastSnap) continue
    const v = victim.lastSnap
    const c = v.mode === 'car' ? { x: v.x, y: v.y + 1.02, z: v.z, r: .98 }
      : v.mode === 'heli' ? { x: v.x, y: v.y + 1.25, z: v.z, r: 2.3 }
      : v.mode === 'bike' ? { x: v.x, y: v.y + 1.05, z: v.z, r: .85 }
      : { x: v.x, y: v.y + 1.02, z: v.z, r: .62 }
    const t = raySphere(ox, oy, oz, snap.fx, snap.fy, snap.fz, c.x, c.y, c.z, c.r)
    if (!Number.isFinite(t) || t < 0) continue
    const glassZone = v.mode === 'car' && t > 1 && t <= 1.3
    if (t > 1 && !glassZone) continue
    const amt = Math.round(GUN_DMG[gun] * (glassZone ? .45 : 1))
    send(victim.ws, { type: 'damage', id: member.id, amt, ox, oy, oz })
  }
}

/** id -> {id, name, listed, kind, max, hostName, createdAt, members} */
const rooms = new Map()
/** clientId -> member {id, name, ws, roomId, color, lastSnap, stateAt[], friends: Map<lower,display>} */
const clients = new Map()

// ---- shared 60-dealer market --------------------------------------------------
// One rotation for everyone connected to this server. Clients receive the full
// market, buy through `market:buy`, and the server deducts stock so no two
// players can claim the same last brick. A paid client refresh rotates it for
// all players at once.
let marketState = null
let marketLastRefreshAt = 0
const MARKET_REFRESH_COOLDOWN_MS = 1500
let marketRefreshTimer = null
function rotateMarket(now = Date.now()) {
  const rotation = marketState ? marketState.rotation + 1 : Math.floor(now / MARKET_ROTATION_MS)
  marketState = createDealerMarket(rotation, now, now + MARKET_ROTATION_MS)
  return marketState
}
function rotateAndBroadcast(now = Date.now()) {
  marketLastRefreshAt = now
  const market = rotateMarket(now)
  broadcastAll({ type: 'market', market })
  return market
}
function ensureMarket(now = Date.now()) {
  if (!marketState) rotateMarket(now)
  else if (now >= marketState.nextRefreshAt) rotateMarket(now)
  return marketState
}
function broadcastAll(msg, exceptId = null) {
  for (const c of clients.values()) if (c.id !== exceptId) send(c.ws, msg)
}

const roomList = () => [...rooms.values()]
  .filter(r => r.listed)
  .map(r => ({
    id: r.id, name: r.name, players: r.members.size, max: r.max,
    kind: r.kind, hostName: r.hostName, createdAt: r.createdAt,
  }))
  .sort((a, b) => b.players - a.players || a.createdAt - b.createdAt)

function send(ws, msg) {
  try { if (ws.readyState === 1) ws.send(JSON.stringify(msg)) } catch { /* gone */ }
}
function broadcastRooms() {
  const list = roomList()
  for (const c of clients.values()) send(c.ws, { type: 'rooms', rooms: list })
}
function rosterOf(room) {
  return [...room.members.values()].map(m => ({
    id: m.id, name: m.name, color: m.color, host: m.id === room.hostId,
  }))
}
function broadcastRoster(room) {
  const roster = rosterOf(room)
  for (const m of room.members.values()) send(m.ws, { type: 'roster', roster })
  broadcastRooms()
}

/** Friends presence: tell each watcher where their friends are. */
function pushPresence(watcher) {
  const friends = []
  for (const [lower, display] of watcher.friends) {
    const target = [...clients.values()].find(c => c !== watcher && c.name.toLowerCase() === lower)
    if (!target) {
      friends.push({ name: display, online: false, roomId: null, roomName: null, kind: null })
    } else {
      const room = target.roomId ? rooms.get(target.roomId) : null
      friends.push({
        name: target.name, online: true, roomId: target.roomId,
        roomName: room?.name ?? null, kind: room?.kind ?? null,
      })
    }
  }
  send(watcher.ws, { type: 'presence', friends })
}
function refreshPresenceFor(lowerName) {
  for (const w of clients.values()) if (w.friends.has(lowerName)) pushPresence(w)
}
function detach(member) {
  if (!member.roomId) return
  const room = rooms.get(member.roomId)
  member.roomId = null
  member.color = COLORS[0]
  member.anchor = null
  member.pending = null
  member.lastSeq = -1
  member.lastFireSeq = 0
  member.lastShotAt = 0
  if (!room) return
  room.members.delete(member.id)
  if (!room.members.size) {
    rooms.delete(room.id)
  } else {
    if (room.hostId === member.id) room.hostId = room.members.keys().next().value
    broadcastRoster(room)
  }
  broadcastRooms()
  refreshPresenceFor(member.name.toLowerCase())
}

function joinRoom(member, room) {
  if (room.members.size >= room.max) {
    send(member.ws, { type: 'error', message: `That room is full (${room.max} players max).` })
    return false
  }
  detach(member)
  member.roomId = room.id
  member.color = COLORS[[...room.members.values()].length % COLORS.length]
  room.members.set(member.id, member)
  send(member.ws, {
    type: 'joined', roomId: room.id, roomName: room.name, listed: room.listed,
    you: { id: member.id, name: member.name, color: member.color }, roster: rosterOf(room),
  })
  // New arrivals pop in where everyone already is (restamped fresh).
  for (const other of room.members.values()) {
    if (other !== member && other.lastSnap) {
      send(member.ws, { type: 'state', id: other.id, name: other.name, color: other.color, snap: { ...other.lastSnap, st: Date.now(), tick: ++serverTick } })
    }
  }
  broadcastRoster(room)
  refreshPresenceFor(member.name.toLowerCase())
  return true
}

function createRoom(member, { listed, name, code, kind, max }) {
  detach(member)
  let id, roomName
  if (listed) {
    roomName = cleanName(name, '') || `Vespera Public ${rooms.size + 1}`
    id = 'pub-' + (slug(roomName) || 'room') + '-' + uid().slice(0, 4)
    while (rooms.has(id)) id += 'x'
  } else {
    id = roomCodeOf(code)
    if (!id) { send(member.ws, { type: 'error', message: 'Type a room code first.' }); return null }
    roomName = `Room ${id}`
    const existing = rooms.get(id)
    if (existing) {
      send(member.ws, { type: 'error', message: `Room ${id} already exists — join it instead.` })
      return null
    }
  }
  const room = {
    id, name: roomName, listed: !!listed, hostId: member.id,
    kind: ROOM_KINDS.has(kind) ? kind : 'freeroam',
    max: Math.min(MAX_PLAYERS, Math.max(2, Math.round(Number(max)) || MAX_PLAYERS)),
    hostName: member.name, createdAt: Date.now(), members: new Map(),
  }
  rooms.set(id, room)
  if (joinRoom(member, room)) return room
  rooms.delete(id)
  return null
}

function findJoinable(idOrCode) {
  const byId = rooms.get(String(idOrCode ?? ''))
  if (byId) return byId
  const code = roomCodeOf(idOrCode)
  return rooms.get(code) ?? null
}

function handle(member, msg) {
  switch (msg.type) {
    case 'hello': {
      member.name = cleanName(msg.name, member.name)
      refreshPresenceFor(member.name.toLowerCase())
      send(member.ws, { type: 'hello-ok', id: member.id })
      send(member.ws, { type: 'rooms', rooms: roomList() })
      send(member.ws, { type: 'market', market: ensureMarket() })
      break
    }
    case 'market:get':
      send(member.ws, { type: 'market', market: ensureMarket() })
      break
    case 'market:refresh': {
      const now = Date.now()
      // At most one paid refresh request per client per second; anything faster
      // is just a double-click / spam and only gets the current stock back.
      if (member.lastRefreshAt && now - member.lastRefreshAt < 1000) {
        send(member.ws, { type: 'market', market: ensureMarket(now) })
        break
      }
      member.lastRefreshAt = now
      if (now - marketLastRefreshAt >= MARKET_REFRESH_COOLDOWN_MS) {
        rotateAndBroadcast(now)
      } else {
        // Another player refreshed a moment ago. The payer still gets a fresh
        // rotation as soon as the global cooldown allows (one queued rotation
        // covers every request that lands inside this short window).
        send(member.ws, { type: 'market', market: ensureMarket(now) })
        if (!marketRefreshTimer) {
          const wait = Math.max(10, marketLastRefreshAt + MARKET_REFRESH_COOLDOWN_MS - now)
          marketRefreshTimer = setTimeout(() => {
            marketRefreshTimer = null
            rotateAndBroadcast()
          }, wait)
          if (marketRefreshTimer.unref) marketRefreshTimer.unref()
        }
      }
      break
    }
    case 'market:buy': {
      const reqId = String(msg.reqId ?? '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)
      const dealerId = String(msg.dealerId ?? '').slice(0, 40)
      const offerId = String(msg.offerId ?? '').slice(0, 40)
      const qty = Number.isInteger(msg.qty) ? msg.qty : 0
      const market = ensureMarket()
      const dealer = market.dealers.find(d => d.id === dealerId)
      const offer = dealer?.offers.find(o => o.id === offerId)
      let result
      if (!reqId) break
      if (!dealer || !offer) result = { reqId, ok: false, message: 'Sold out — that line is gone.' }
      else if (qty < 1 || qty > offer.qty) result = { reqId, ok: false, message: `Only ${offer.qty} left in stock.` }
      else if (!deductDealerOffer(market, dealerId, offerId, qty)) result = { reqId, ok: false, message: 'Stock changed — try again.' }
      else {
        result = { reqId, ok: true, dealerId, offerId, qty, price: offer.price * qty }
        // Everyone else sees the new stock; the buyer deducts locally when the
        // result lands so the two messages can never apply the same sale twice.
        broadcastAll({ type: 'market-update', dealerId, offers: dealer.offers }, member.id)
      }
      // A failed sale is usually stale stock: refresh the buyer's whole view
      // before the refund lands so the next attempt uses real numbers.
      if (!result.ok) send(member.ws, { type: 'market', market: ensureMarket() })
      send(member.ws, { type: 'market-buy-result', result })
      break
    }
    case 'trade': {
      if (!member.roomId) break
      const now = Date.now()
      member.tradeAt = (member.tradeAt ?? []).filter(t => now - t < 1000)
      if (member.tradeAt.length >= 20) break
      member.tradeAt.push(now)
      const wire = sanitizeTradeWire(msg.wire)
      if (!wire) break
      const room = rooms.get(member.roomId)
      const target = room?.members.get(String(msg.to ?? ''))
      if (!target || target === member) break
      send(target.ws, { type: 'trade', from: member.id, name: member.name, wire })
      break
    }
    case 'rooms':
      send(member.ws, { type: 'rooms', rooms: roomList() })
      break
    case 'create':
      createRoom(member, { listed: msg.listed === true, name: msg.roomName, code: msg.code, kind: msg.kind, max: msg.max })
      break
    case 'join': {
      const room = findJoinable(msg.roomId)
      if (!room) send(member.ws, { type: 'error', message: 'No such room on this server. It may have closed.' })
      else joinRoom(member, room)
      break
    }
    case 'rename': {
      const oldLower = member.name.toLowerCase()
      member.name = cleanName(msg.name, member.name)
      const room = member.roomId ? rooms.get(member.roomId) : null
      if (room) {
        if (room.hostId === member.id) room.hostName = member.name
        broadcastRoster(room)
      }
      refreshPresenceFor(oldLower)
      refreshPresenceFor(member.name.toLowerCase())
      break
    }
    case 'friends': {
      const names = Array.isArray(msg.names) ? msg.names.slice(0, 60) : []
      member.friends = new Map()
      for (const raw of names) {
        const display = cleanName(raw, '')
        if (display) member.friends.set(display.toLowerCase(), display)
      }
      pushPresence(member)
      break
    }
    case 'state': {
      if (!member.roomId) break
      const now = Date.now()
      member.stateAt = member.stateAt.filter(t => now - t < 1000)
      if (member.stateAt.length > 40) break
      member.stateAt.push(now)
      const raw = sanitizeSnapshot(msg.snap)
      if (!raw) break
      if (raw.seq != null) {
        if (raw.seq <= member.lastSeq) break
        member.lastSeq = raw.seq
      }
      const snap = validateMove(member, raw, now)
      snap.st = now
      snap.tick = ++serverTick
      member.lastSnap = snap
      validateShot(member, snap, now)
      const room = rooms.get(member.roomId)
      if (!room) break
      const out = { type: 'state', id: member.id, name: member.name, color: member.color, snap }
      for (const other of room.members.values()) if (other !== member) send(other.ws, out)
      break
    }
    case 'chat': {
      if (!member.roomId) break
      const text = cleanChat(msg.text)
      if (!text) break
      const cnow = Date.now()
      member.chatAt = member.chatAt.filter(t => cnow - t < 1000)
      if (member.chatAt.length >= 5) break
      member.chatAt.push(cnow)
      const room = rooms.get(member.roomId)
      if (!room) break
      const out = { type: 'chat', id: member.id, name: member.name, text }
      for (const other of room.members.values()) if (other !== member) send(other.ws, out)
      break
    }
    case 'leave':
      detach(member)
      send(member.ws, { type: 'left' })
      break
    case 'ping':
      send(member.ws, { type: 'pong' })
      break
    default:
      break
  }
}

const http = createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/health' || url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({
      ok: true, service: 'ember-shores-net-server',
      rooms: roomList(), players: clients.size,
      marketRotation: marketState?.rotation ?? null,
      marketDealers: marketState?.dealers.length ?? 0,
      marketNextRefreshAt: marketState?.nextRefreshAt ?? null,
    }))
    return
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ ok: false, error: 'not found — connect a game client over wss://' }))
})

const wss = new WebSocketServer({ noServer: true })
http.on('upgrade', (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req))
})

wss.on('connection', ws => {
  const member = {
    id: 'p' + uid(), name: 'Guest', ws, roomId: null,
    color: COLORS[0], lastSnap: null, stateAt: [], alive: true,
    friends: new Map(),
    anchor: null, pending: null, lastSeq: -1, lastFireSeq: 0, lastShotAt: 0, lastCorrectAt: 0, chatAt: [], tradeAt: [],
  }
  clients.set(member.id, member)
  ws.on('pong', () => { member.alive = true })
  ws.on('message', raw => {
    let msg
    try { msg = JSON.parse(String(raw)) } catch { return }
    if (msg && typeof msg === 'object' && typeof msg.type === 'string') handle(member, msg)
  })
  const drop = () => {
    if (!clients.has(member.id)) return
    clients.delete(member.id)
    detach(member)
  }
  ws.on('close', drop)
  ws.on('error', drop)
})

const heartbeat = setInterval(() => {
  for (const member of clients.values()) {
    if (!member.alive) { try { member.ws.terminate() } catch { /* gone */ } continue }
    member.alive = false
    try { member.ws.ping() } catch { /* gone */ }
  }
}, 30000)
heartbeat.unref()

// Rotate the shared dealer market every five minutes and push the new stock to
// everyone connected, whether or not they are in a room.
const marketTick = setInterval(() => {
  const previous = marketState?.rotation
  const market = ensureMarket()
  if (previous !== undefined && market.rotation !== previous) broadcastAll({ type: 'market', market })
}, 2000)
marketTick.unref()

http.listen(PORT, HOST, () => {
  console.log(`ember-shores net server listening on ws://${HOST}:${PORT} (rooms: ${rooms.size})`)
})

