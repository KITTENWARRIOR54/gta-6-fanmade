// Server-side mirror of the deterministic dealer market in src/sim/drugs.ts.
// Kept in plain ESM so server/server.mjs runs without a bundler. Run
// tools/check-market-parity.mjs after editing either copy.

export const MARKET_ROTATION_MS = 5 * 60 * 1000
export const MARKET_REFRESH_COST = 5000
export const DEALER_COUNT = 60
export const FLOUR_PRICE = 1700
export const BRICK_PRICE = 3500

const AVES = [0, 90, 188, 296, 393, 584, 672, 780, 896, 1028]
const STS = [-548, -430, -322, -204, -90, 37, 161, 270, 376, 484, 612]

// Same order and ids as STRAINS in src/sim/drugs.ts.
const STRAINS = [
  { id: 'jack-herer', name: 'Jack Herer', type: 'Sativa', thc: 18, terpene: 'Terpinolene' },
  { id: 'the-original-z', name: 'The Original Z', type: 'Indica', thc: 20, terpene: 'Caryophyllene' },
  { id: 'durban-poison', name: 'Durban Poison', type: 'Sativa', thc: 19, terpene: 'Terpinolene' },
  { id: 'pineapple-express', name: 'Pineapple Express', type: 'Hybrid', thc: 20, terpene: 'Myrcene' },
  { id: 'sherbert', name: 'Sherbert', type: 'Hybrid', thc: 18, terpene: 'Caryophyllene' },
  { id: 'green-crack', name: 'Green Crack', type: 'Sativa', thc: 17, terpene: 'Myrcene' },
  { id: 'cherry-pie', name: 'Cherry Pie', type: 'Hybrid', thc: 16, terpene: 'Myrcene' },
  { id: 'pink-runtz', name: 'Pink Runtz', type: 'Hybrid', thc: 25, terpene: 'Limonene' },
  { id: 'gmo-cookies', name: 'GMO Cookies', type: 'Hybrid', thc: 28, terpene: 'Caryophyllene' },
  { id: 'blue-lobster', name: 'Blue Lobster', type: 'Hybrid', thc: 27, terpene: 'Limonene' },
  { id: 'rs11', name: 'RS11', type: 'Hybrid', thc: 24, terpene: 'Caryophyllene' },
  { id: 'white-runtz', name: 'White Runtz', type: 'Hybrid', thc: 18, terpene: 'Caryophyllene' },
  { id: 'mac-1', name: 'Mac 1', type: 'Hybrid', thc: 22, terpene: 'Limonene' },
  { id: 'dosidos', name: 'Dosidos', type: 'Hybrid', thc: 20, terpene: 'Limonene' },
  { id: 'purple-punch', name: 'Purple Punch', type: 'Hybrid', thc: 18, terpene: 'Caryophyllene' },
  { id: 'gumbo', name: 'Gumbo', type: 'Indica', thc: null, terpene: 'Not listed' },
  { id: 'glitter-bomb', name: 'Glitter Bomb', type: 'Hybrid', thc: 21, terpene: 'Myrcene' },
  { id: 'amnesia-haze', name: 'Amnesia Haze', type: 'Sativa', thc: 19, terpene: 'Myrcene' },
  { id: 'nightcap-og', name: 'Nightcap OG', type: 'Indica', thc: 26, terpene: 'Myrcene' },
  { id: 'solstice-haze', name: 'Solstice Haze', type: 'Sativa', thc: 22, terpene: 'Terpinolene' },
  { id: 'coral-runtz', name: 'Coral Runtz', type: 'Hybrid', thc: 23, terpene: 'Limonene' },
  { id: 'breakwater-fuel', name: 'Breakwater Fuel', type: 'Hybrid', thc: 29, terpene: 'Caryophyllene' },
  { id: 'palma-punch', name: 'Palma Punch', type: 'Hybrid', thc: 24, terpene: 'Myrcene' },
  { id: 'gilded-glue', name: 'Gilded Glue', type: 'Hybrid', thc: 25, terpene: 'Caryophyllene' },
]

const WEED_UNITS = [
  { id: 'eighth', name: '8th', short: '8th', grams: 3.5, price: 75 },
  { id: 'quarter', name: 'Quarter', short: 'Quarter', grams: 7, price: 140 },
  { id: 'half', name: 'Half', short: 'Half', grams: 14, price: 250 },
  { id: 'zip', name: 'Zip', short: 'Zip', grams: 28, price: 450 },
  { id: 'quarter-pound', name: 'Quarter pound', short: 'QP', grams: 113.5, price: 1800 },
  { id: 'half-pound', name: 'Half pound', short: 'HP', grams: 227, price: 3600 },
  { id: 'pound', name: 'Pound', short: 'LB', grams: 454, price: 7200 },
]

const DEALER_NAMES = [
  'Mook', 'Rico', 'Tally', 'Sable', 'Ocho', 'Vee', 'Dex', 'Nyla', 'Saint', 'Juno',
  'Kaze', 'Priya', 'Marlowe', 'Vance', 'Rook', 'Suki', 'Gio', 'Lux', 'Bram', 'Zuri',
  'Otis', 'Fable', 'Hana', 'Cruz', 'Mika', 'Dune', 'Remy', 'Sol', 'Tino', 'Wren',
  'Bishop', 'Kira', 'Flint', 'Noor', 'Cato', 'Ivy', 'Huck', 'Lena', 'Pax', 'Rhea',
  'Sly', 'Tess', 'Vik', 'Yara', 'Zeke', 'Ash', 'Bex', 'Cy', 'Dot', 'Eli',
  'Fay', 'Gus', 'Hal', 'Ines', 'Jax', 'Kit', 'Lou', 'Moss', 'Nico', 'Ora',
]

const DEALER_TAGLINES = [
  'Corner connect · open late',
  'No menu, no problem',
  'Flour, fire and flower',
  'Bodega back room',
  'The dockside hook-up',
  'Boulevard delivery',
  'Canal-side stockpile',
  'Down the alley, second door',
  'The early-shift plug',
  'Late-night carry-out',
  'Neighbourhood wholesale',
  'Park-bench pharmacy',
]

const WRAP_COMPANIES = [
  { id: 'backwoods', name: 'Backwoods', price: 1.99, flavors: 4 },
  { id: 'leafline', name: 'Leafline', price: 1.49, flavors: 4 },
  { id: 'kona', name: 'Kona Wraps', price: 2.49, flavors: 4 },
  { id: 'vaporleaf', name: 'VaporLeaf', price: 0.99, flavors: 4 },
]

function dealerPosition(index) {
  const i = (index * 3 + 1) % AVES.length
  const j = (index * 5 + 2) % STS.length
  return { x: AVES[i] + 11.6, z: STS[j] + 11.6 }
}

function rngFor(rotation, salt = 0) {
  let t = (Math.imul(rotation + 1, 0x9e3779b1) ^ Math.imul(salt + 17, 0x85ebca6b)) >>> 0
  return () => {
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
const int = (rng, n) => Math.floor(rng() * n)
const thcText = thc => (thc == null ? 'THC n/a' : `${thc}% THC`)

export function createDealerMarket(rotation, now, nextRefreshAt = now + MARKET_ROTATION_MS) {
  const rng = rngFor(rotation, 1)
  const dealers = []
  for (let d = 0; d < DEALER_COUNT; d++) {
    const pos = dealerPosition(d)
    const offers = []
    const used = new Set()
    const push = (kind, product, label, detail, qty, price, extra = {}) => {
      if (used.has(product)) return false
      used.add(product)
      offers.push({ id: `d${d + 1}-${offers.length}`, product, kind, label, detail, qty, price, ...extra })
      return true
    }
    const weedCount = 2 + (rng() < .6 ? 1 : 0) + (rng() < .25 ? 1 : 0)
    let tries = 0
    while (offers.filter(o => o.kind === 'weed').length < weedCount && tries++ < 18) {
      const strain = STRAINS[int(rng, STRAINS.length)]
      const roll = rng()
      const unit = roll < .05 ? WEED_UNITS[6] : roll < .13 ? WEED_UNITS[5] : roll < .26 ? WEED_UNITS[4]
        : roll < .58 ? WEED_UNITS[3] : roll < .78 ? WEED_UNITS[2] : roll < .92 ? WEED_UNITS[1] : WEED_UNITS[0]
      let qty = 1 + int(rng, 8)
      if (unit.id === 'quarter-pound') qty = 1 + int(rng, 3)
      else if (unit.id === 'half-pound') qty = 1 + int(rng, 2)
      else if (unit.id === 'pound') qty = 1 + int(rng, 2)
      push('weed', `weed:${strain.id}:${unit.id}`, `${strain.name} · ${unit.name}`,
        `${strain.type} · ${thcText(strain.thc)} · ${unit.grams}g · ${strain.terpene}`,
        qty, unit.price, { image: `strains/${strain.id}.svg`, strain: strain.id, unit: unit.id })
    }
    if (rng() < .46) push('flour', 'flour', 'Black-market flour', 'Makes 1 cocaine brick per bag', 2 + int(rng, 8), FLOUR_PRICE)
    if (rng() < .62) push('lighter', 'lighter', 'Lighter', 'Kitchen lighter · one per cook batch', 3 + int(rng, 12), 2 + int(rng, 2))
    if (rng() < .48) {
      const c = WRAP_COMPANIES[int(rng, WRAP_COMPANIES.length)]
      push('wrap', `wrap:${c.id}`, `${c.name} wraps`, `${c.flavors} flavours · gas-station rolling wrap`, 2 + int(rng, 8), c.price, { company: c.id })
    }
    if (rng() < .12) push('brick', 'brick', 'Cocaine brick', 'Wrapped white brick · street resale $3,500', 1 + int(rng, 2), BRICK_PRICE)
    if (rng() < .22) push('syrup', 'syrup', 'Cough syrup', 'The purple ingredient', 1 + int(rng, 3), 35)
    const filler = [
      () => push('flour', 'flour', 'Black-market flour', 'Makes 1 cocaine brick per bag', 2 + int(rng, 6), FLOUR_PRICE),
      () => push('lighter', 'lighter', 'Lighter', 'Kitchen lighter · one per cook batch', 4 + int(rng, 8), 3),
      () => {
        const c = WRAP_COMPANIES[int(rng, WRAP_COMPANIES.length)]
        return push('wrap', `wrap:${c.id}`, `${c.name} wraps`, `${c.flavors} flavours · gas-station rolling wrap`, 2 + int(rng, 6), c.price, { company: c.id })
      },
      () => push('syrup', 'syrup', 'Cough syrup', 'The purple ingredient', 1 + int(rng, 3), 35),
      () => {
        const strain = STRAINS[int(rng, STRAINS.length)]
        return push('weed', `weed:${strain.id}:${WEED_UNITS[0].id}`, `${strain.name} · 8th`,
          `${strain.type} · ${thcText(strain.thc)} · 3.5g · ${strain.terpene}`, 1 + int(rng, 5), WEED_UNITS[0].price,
          { image: `strains/${strain.id}.svg`, strain: strain.id, unit: WEED_UNITS[0].id })
      },
    ]
    let guard = 0
    while (offers.length < 4 && guard++ < 12) filler[int(rng, filler.length)]()
    dealers.push({
      id: `dealer-${String(d + 1).padStart(2, '0')}`, name: DEALER_NAMES[d],
      x: pos.x, z: pos.z, tagline: DEALER_TAGLINES[int(rng, DEALER_TAGLINES.length)],
      offers,
    })
  }
  return { rotation, updatedAt: now, nextRefreshAt, dealers }
}

export function deductDealerOffer(market, dealerId, offerId, qty) {
  const dealer = market.dealers.find(d => d.id === dealerId)
  const offer = dealer?.offers.find(o => o.id === offerId)
  if (!offer || !Number.isInteger(qty) || qty < 1 || qty > offer.qty) return false
  offer.qty -= qty
  if (offer.qty <= 0) dealer.offers = dealer.offers.filter(o => o.id !== offerId)
  return true
}

// ---- wire sanitizers ----------------------------------------------------------

const KINDS = new Set(['weed', 'flour', 'lighter', 'wrap', 'brick', 'syrup'])

export function sanitizeDealerMarket(raw) {
  if (!raw || typeof raw !== 'object') return null
  const m = raw
  const rotation = typeof m.rotation === 'number' && Number.isFinite(m.rotation) ? Math.floor(Math.max(0, m.rotation)) : 0
  const updatedAt = typeof m.updatedAt === 'number' && Number.isFinite(m.updatedAt) ? m.updatedAt : Date.now()
  const nextRefreshAt = typeof m.nextRefreshAt === 'number' && Number.isFinite(m.nextRefreshAt) ? m.nextRefreshAt : Date.now() + MARKET_ROTATION_MS
  if (!Array.isArray(m.dealers)) return null
  const dealers = []
  for (const rawDealer of m.dealers.slice(0, DEALER_COUNT)) {
    if (!rawDealer || typeof rawDealer !== 'object') continue
    const d = rawDealer
    if (typeof d.id !== 'string' || typeof d.name !== 'string' || typeof d.x !== 'number' || typeof d.z !== 'number' || !Array.isArray(d.offers)) continue
    const offers = []
    for (const rawOffer of d.offers.slice(0, 10)) {
      if (!rawOffer || typeof rawOffer !== 'object') continue
      const o = rawOffer
      if (typeof o.id !== 'string' || typeof o.product !== 'string' || !KINDS.has(o.kind)) continue
      if (typeof o.label !== 'string' || typeof o.detail !== 'string') continue
      const qty = typeof o.qty === 'number' && Number.isFinite(o.qty) ? Math.floor(o.qty) : 0
      const price = typeof o.price === 'number' && Number.isFinite(o.price) ? Math.round(o.price) : 0
      if (qty < 1 || price < 0) continue
      offers.push({
        id: o.id, product: o.product, kind: o.kind, label: o.label.slice(0, 80), detail: o.detail.slice(0, 160),
        qty: Math.min(qty, 999), price,
        ...(typeof o.image === 'string' ? { image: o.image.replace(/[^a-zA-Z0-9/._-]/g, '').slice(0, 80) } : {}),
        ...(typeof o.strain === 'string' ? { strain: o.strain.slice(0, 40) } : {}),
        ...(typeof o.unit === 'string' ? { unit: o.unit.slice(0, 40) } : {}),
        ...(typeof o.company === 'string' ? { company: o.company.slice(0, 40) } : {}),
      })
    }
    dealers.push({ id: d.id.slice(0, 40), name: d.name.slice(0, 40), x: d.x, z: d.z, tagline: typeof d.tagline === 'string' ? d.tagline.slice(0, 120) : 'Vespera connect', offers })
  }
  return dealers.length ? { rotation, updatedAt, nextRefreshAt, dealers } : null
}

export function sanitizeDealerBuyResult(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.reqId !== 'string' || !raw.reqId) return null
  const out = { reqId: raw.reqId.slice(0, 48), ok: raw.ok === true }
  if (typeof raw.message === 'string') out.message = raw.message.slice(0, 140)
  if (typeof raw.dealerId === 'string') out.dealerId = raw.dealerId.slice(0, 40)
  if (typeof raw.offerId === 'string') out.offerId = raw.offerId.slice(0, 40)
  if (typeof raw.qty === 'number' && Number.isFinite(raw.qty)) out.qty = Math.floor(raw.qty)
  if (typeof raw.price === 'number' && Number.isFinite(raw.price)) out.price = Math.round(raw.price)
  return out
}

const cleanId = v => (typeof v === 'string' ? v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '')
const cleanItem = v => (typeof v === 'string' ? v.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80) : '')
const finite = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null)
const trimQty = v => Math.round(v * 10) / 10

/** Clean trade message or null. Mirrors sanitizeTradeWire in src/sim/trade.ts. */
export function sanitizeTradeWire(raw) {
  if (!raw || typeof raw !== 'object') return null
  const m = raw
  const tradeId = cleanId(m.tradeId)
  if (!tradeId) return null
  const note = typeof m.note === 'string' ? m.note.replace(/\s+/g, ' ').trim().slice(0, 100) : undefined
  const reason = typeof m.reason === 'string' ? m.reason.replace(/\s+/g, ' ').trim().slice(0, 100) : undefined
  switch (m.kind) {
    case 'give-money':
    case 'request-money': {
      const amount = finite(m.amount, 1, 10_000_000)
      if (amount == null) return null
      return { kind: m.kind, tradeId, amount: Math.round(amount), ...(note ? { note } : {}) }
    }
    case 'give-item': {
      const item = cleanItem(m.item), qty = finite(m.qty, .1, 10_000)
      if (!item || qty == null) return null
      return { kind: 'give-item', tradeId, item, qty: trimQty(qty), ...(note ? { note } : {}) }
    }
    case 'sell-item': {
      const item = cleanItem(m.item), qty = finite(m.qty, .1, 10_000), price = finite(m.price, 1, 10_000_000)
      if (!item || qty == null || price == null) return null
      return { kind: 'sell-item', tradeId, item, qty: trimQty(qty), price: Math.round(price) }
    }
    case 'accept-sell':
      return { kind: 'accept-sell', tradeId }
    case 'cancel-sell':
      return { kind: 'cancel-sell', tradeId, ...(reason ? { reason } : {}) }
    case 'decline':
      return { kind: 'decline', tradeId, ...(reason ? { reason } : {}) }
    default:
      return null
  }
}
