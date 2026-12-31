import { AVES, STS } from '../world/roads'

/** The drug trade: named cannabis strains, weight tiers, kitchen chemistry,
 * gang orders and the shared 60-dealer market. Data + deterministic generators
 * live here so the offline game, the public server and the HUD all read the
 * same catalogue. */

export type StrainType = 'Sativa' | 'Indica' | 'Hybrid'
export interface Strain {
  id: string
  name: string
  type: StrainType
  thc: number | null
  cbd: number | null
  /** Some menu cards show a range (e.g. 0–1% CBD) rather than a single number. */
  cbdLabel?: string
  terpene: string
  image: string
  tagline: string
  accent: string
}

const strainImage = (id: string) => `strains/${id}.svg`

/** 18 strains from the Leafly shelf reference plus 6 original Vespera cuts. */
export const STRAINS: readonly Strain[] = [
  { id: 'jack-herer', name: 'Jack Herer', type: 'Sativa', thc: 18, cbd: 1, terpene: 'Terpinolene', image: strainImage('jack-herer'), tagline: 'The classic clear-headed daytime sativa.', accent: '#f0a43a' },
  { id: 'the-original-z', name: 'The Original Z', type: 'Indica', thc: 20, cbd: 1, terpene: 'Caryophyllene', image: strainImage('the-original-z'), tagline: 'Candy-gas indica with a cult following.', accent: '#8a6cf0' },
  { id: 'durban-poison', name: 'Durban Poison', type: 'Sativa', thc: 19, cbd: 1, terpene: 'Terpinolene', image: strainImage('durban-poison'), tagline: 'Sweet anise energy from the old landrace line.', accent: '#e1b93b' },
  { id: 'pineapple-express', name: 'Pineapple Express', type: 'Hybrid', thc: 20, cbd: 1, terpene: 'Myrcene', image: strainImage('pineapple-express'), tagline: 'Tropical pineapple with a mellow, bright lift.', accent: '#f3c43c' },
  { id: 'sherbert', name: 'Sherbert', type: 'Hybrid', thc: 18, cbd: 1, terpene: 'Caryophyllene', image: strainImage('sherbert'), tagline: 'Sherbet-sweet dessert smoke with balanced legs.', accent: '#ef7d83' },
  { id: 'green-crack', name: 'Green Crack', type: 'Sativa', thc: 17, cbd: 1, terpene: 'Myrcene', image: strainImage('green-crack'), tagline: 'Sharp citrus focus — a get-up-and-go sativa.', accent: '#6bcf63' },
  { id: 'cherry-pie', name: 'Cherry Pie', type: 'Hybrid', thc: 16, cbd: 1, terpene: 'Myrcene', image: strainImage('cherry-pie'), tagline: 'Baked cherry tart with a warm, even finish.', accent: '#c94c67' },
  { id: 'pink-runtz', name: 'Pink Runtz', type: 'Hybrid', thc: 25, cbd: 1, terpene: 'Limonene', image: strainImage('pink-runtz'), tagline: 'Candy-fruit Runtz cut with a heavy, glossy frost.', accent: '#ff7eb6' },
  { id: 'gmo-cookies', name: 'GMO Cookies', type: 'Hybrid', thc: 28, cbd: 1, terpene: 'Caryophyllene', image: strainImage('gmo-cookies'), tagline: 'Funky garlic-cookie gas that hits like a couch.', accent: '#8a9d4f' },
  { id: 'blue-lobster', name: 'Blue Lobster', type: 'Hybrid', thc: 27, cbd: 1, cbdLabel: '0–1%', terpene: 'Limonene', image: strainImage('blue-lobster'), tagline: 'Rare blueberry-lemon pheno with serious punch.', accent: '#4b8ee8' },
  { id: 'rs11', name: 'RS11', type: 'Hybrid', thc: 24, cbd: 1, terpene: 'Caryophyllene', image: strainImage('rs11'), tagline: 'Rainbow Sherbet x OZK — creamy gas and colour.', accent: '#c86de0' },
  { id: 'white-runtz', name: 'White Runtz', type: 'Hybrid', thc: 18, cbd: 0, terpene: 'Caryophyllene', image: strainImage('white-runtz'), tagline: 'Powdery white frosting over sweet fruit gas.', accent: '#dfe7ee' },
  { id: 'mac-1', name: 'Mac 1', type: 'Hybrid', thc: 22, cbd: 1, terpene: 'Limonene', image: strainImage('mac-1'), tagline: 'Alien Cookies x Colombian x Starfighter — balanced heat.', accent: '#e3a94b' },
  { id: 'dosidos', name: 'Dosidos', type: 'Hybrid', thc: 20, cbd: 1, terpene: 'Limonene', image: strainImage('dosidos'), tagline: 'Face Off OG x Girl Scout Cookies — sweet, doughy chill.', accent: '#b37d4d' },
  { id: 'purple-punch', name: 'Purple Punch', type: 'Hybrid', thc: 18, cbd: 0, terpene: 'Caryophyllene', image: strainImage('purple-punch'), tagline: 'Grape candy and blueberry muffin sedation.', accent: '#7d59c9' },
  { id: 'gumbo', name: 'Gumbo', type: 'Indica', thc: null, cbd: null, terpene: 'Not listed', image: strainImage('gumbo'), tagline: 'Deep bayou indica — potency left off the menu.', accent: '#a3643f' },
  { id: 'glitter-bomb', name: 'Glitter Bomb', type: 'Hybrid', thc: 21, cbd: 1, terpene: 'Myrcene', image: strainImage('glitter-bomb'), tagline: 'GG4 x Bubba Kush x NORML like a dusting of gold.', accent: '#e0b84b' },
  { id: 'amnesia-haze', name: 'Amnesia Haze', type: 'Sativa', thc: 19, cbd: 1, terpene: 'Myrcene', image: strainImage('amnesia-haze'), tagline: 'Citrus-haze sativa that makes you forget the last hour.', accent: '#e6d06d' },
  { id: 'nightcap-og', name: 'Nightcap OG', type: 'Indica', thc: 26, cbd: 1, terpene: 'Myrcene', image: strainImage('nightcap-og'), tagline: 'Vespera original — a heavy, sleepy OG for late shifts.', accent: '#5f5b9b' },
  { id: 'solstice-haze', name: 'Solstice Haze', type: 'Sativa', thc: 22, cbd: 1, terpene: 'Terpinolene', image: strainImage('solstice-haze'), tagline: 'Long-day sativa with pine, citrus and a clean finish.', accent: '#f0c24e' },
  { id: 'coral-runtz', name: 'Coral Runtz', type: 'Hybrid', thc: 23, cbd: 1, terpene: 'Limonene', image: strainImage('coral-runtz'), tagline: 'A beachfront Runtz cross with pink guava and gas.', accent: '#ff8a7a' },
  { id: 'breakwater-fuel', name: 'Breakwater Fuel', type: 'Hybrid', thc: 29, cbd: 0, terpene: 'Caryophyllene', image: strainImage('breakwater-fuel'), tagline: 'The loudest cut on the docks — diesel, pepper, heat.', accent: '#4fa7b8' },
  { id: 'palma-punch', name: 'Palma Punch', type: 'Hybrid', thc: 24, cbd: 1, terpene: 'Myrcene', image: strainImage('palma-punch'), tagline: 'Tropical punch bowl with a soft, fuzzy landing.', accent: '#ee9e52' },
  { id: 'gilded-glue', name: 'Gilded Glue', type: 'Hybrid', thc: 25, cbd: 1, terpene: 'Caryophyllene', image: strainImage('gilded-glue'), tagline: 'GG4 backcross rolled in resin — sticky and loud.', accent: '#d7b35a' },
] as const

export const STRAIN_BY_ID = new Map(STRAINS.map(s => [s.id, s]))
export const DEFAULT_STRAIN = 'jack-herer'

export interface WeedUnit {
  id: string
  name: string
  short: string
  grams: number
  price: number
}

/** Selling amounts. A pound is 454 g and costs exactly $7,200. */
export const WEED_UNITS: readonly WeedUnit[] = [
  { id: 'eighth', name: '8th', short: '8th', grams: 3.5, price: 75 },
  { id: 'quarter', name: 'Quarter', short: 'Quarter', grams: 7, price: 140 },
  { id: 'half', name: 'Half', short: 'Half', grams: 14, price: 250 },
  { id: 'zip', name: 'Zip', short: 'Zip', grams: 28, price: 450 },
  { id: 'quarter-pound', name: 'Quarter pound', short: 'QP', grams: 113.5, price: 1800 },
  { id: 'half-pound', name: 'Half pound', short: 'HP', grams: 227, price: 3600 },
  { id: 'pound', name: 'Pound', short: 'LB', grams: 454, price: 7200 },
] as const

export const WEED_UNIT_BY_ID = new Map(WEED_UNITS.map(u => [u.id, u]))
export const WEED_PRICE_LB = 7200
export const WEED_GRAMS_LB = 454

export const FLOUR_PRICE = 1700
export const BRICK_PRICE = 3500
export const LIGHTER_PRICE = 3
export const COOK_SECONDS = 120
export const POUR_SECONDS = 45
export const WRAP_SECONDS = 10
/** Index 0 is the base stove (1 brick); tier 6 cooks 6 at a time. */
export const STOVE_CAPACITIES = [1, 2, 3, 4, 5, 6] as const
/** Upgrade costs from tier 1→2 ($2,500), 2→3 ($4,000), 3→4 ($6,000), then
 * the pattern keeps widening by $500: $8,500 and $11,500. */
export const STOVE_UPGRADE_COSTS = [2500, 4000, 6000, 8500, 11500] as const
export const MAX_CARRY_WEED_GRAMS = WEED_GRAMS_LB * 3
export const MAX_TRUNK_WEIGHT = 12000
export const TRUNK_BRICK_WEIGHT = 500
export const TRUNK_FLOUR_WEIGHT = 380

export const MARKET_ROTATION_MS = 5 * 60 * 1000
export const MARKET_REFRESH_COST = 5000
export const GANG_OFFER_COUNT = 5
export const GANG_ORDER_TTL_MS = 30 * 60 * 1000
export const MAX_ACCEPTED_GANG_ORDERS = 1

/** Where the dealer market's authority lives. */
export type MarketMode = 'offline' | 'server' | 'host' | 'guest'

// ---- shared dealer market ----------------------------------------------------

export const DEALER_COUNT = 60
export const DEALER_NAMES: readonly string[] = [
  'Mook', 'Rico', 'Tally', 'Sable', 'Ocho', 'Vee', 'Dex', 'Nyla', 'Saint', 'Juno',
  'Kaze', 'Priya', 'Marlowe', 'Vance', 'Rook', 'Suki', 'Gio', 'Lux', 'Bram', 'Zuri',
  'Otis', 'Fable', 'Hana', 'Cruz', 'Mika', 'Dune', 'Remy', 'Sol', 'Tino', 'Wren',
  'Bishop', 'Kira', 'Flint', 'Noor', 'Cato', 'Ivy', 'Huck', 'Lena', 'Pax', 'Rhea',
  'Sly', 'Tess', 'Vik', 'Yara', 'Zeke', 'Ash', 'Bex', 'Cy', 'Dot', 'Eli',
  'Fay', 'Gus', 'Hal', 'Ines', 'Jax', 'Kit', 'Lou', 'Moss', 'Nico', 'Ora',
] as const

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
] as const

export const WRAP_COMPANIES = [
  { id: 'backwoods', name: 'Backwoods', price: 1.99, flavors: 4 },
  { id: 'leafline', name: 'Leafline', price: 1.49, flavors: 4 },
  { id: 'kona', name: 'Kona Wraps', price: 2.49, flavors: 4 },
  { id: 'vaporleaf', name: 'VaporLeaf', price: 0.99, flavors: 4 },
] as const

export type DealerOfferKind = 'weed' | 'flour' | 'lighter' | 'wrap' | 'brick' | 'syrup'
export interface DealerOffer {
  id: string
  product: string
  kind: DealerOfferKind
  label: string
  detail: string
  qty: number
  price: number
  image?: string
  strain?: string
  unit?: string
  company?: string
}
export interface DealerStock {
  id: string
  name: string
  x: number
  z: number
  tagline: string
  offers: DealerOffer[]
}
export interface DealerMarket {
  rotation: number
  updatedAt: number
  nextRefreshAt: number
  dealers: DealerStock[]
}
export interface DealerBuyResult {
  reqId: string
  ok: boolean
  message?: string
  dealerId?: string
  offerId?: string
  qty?: number
  price?: number
}

/** Deterministic dealer spot: every second/third junction across both islands. */
export function dealerPosition(index: number) {
  const i = (index * 3 + 1) % AVES.length
  const j = (index * 5 + 2) % STS.length
  return { x: AVES[i] + 11.6, z: STS[j] + 11.6 }
}

function rngFor(rotation: number, salt = 0) {
  let t = (Math.imul(rotation + 1, 0x9e3779b1) ^ Math.imul(salt + 17, 0x85ebca6b)) >>> 0
  return () => {
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}
const int = (rng: () => number, n: number) => Math.floor(rng() * n)
const thcText = (thc: number | null) => thc == null ? 'THC n/a' : `${thc}% THC`

/**
 * Generate the complete 60-dealer rotation from its rotation number alone.
 * The public server runs the same algorithm (server/dealer-market.mjs), so
 * every player sees identical stock; purchases are deducted server-side.
 */
export function createDealerMarket(rotation: number, now: number, nextRefreshAt = now + MARKET_ROTATION_MS): DealerMarket {
  const rng = rngFor(rotation, 1)
  const dealers: DealerStock[] = []
  for (let d = 0; d < DEALER_COUNT; d++) {
    const pos = dealerPosition(d)
    const offers: DealerOffer[] = []
    const used = new Set<string>()
    const push = (kind: DealerOfferKind, product: string, label: string, detail: string, qty: number, price: number, extra: Partial<DealerOffer> = {}) => {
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
        qty, unit.price, { image: strain.image, strain: strain.id, unit: unit.id })
    }
    if (rng() < .46) push('flour', 'flour', 'Black-market flour', 'Makes 1 cocaine brick per bag', 2 + int(rng, 8), FLOUR_PRICE)
    if (rng() < .62) push('lighter', 'lighter', 'Lighter', 'Kitchen lighter · one per cook batch', 3 + int(rng, 12), 2 + int(rng, 2))
    if (rng() < .48) {
      const c = WRAP_COMPANIES[int(rng, WRAP_COMPANIES.length)]
      push('wrap', `wrap:${c.id}`, `${c.name} wraps`, `${c.flavors} flavours · gas-station rolling wrap`, 2 + int(rng, 8), c.price, { company: c.id })
    }
    if (rng() < .12) push('brick', 'brick', 'Cocaine brick', 'Wrapped white brick · street resale $3,500', 1 + int(rng, 2), BRICK_PRICE)
    if (rng() < .22) push('syrup', 'syrup', 'Cough syrup', 'The purple ingredient', 1 + int(rng, 3), 35)
    // No empty counter: every rotation guarantees at least four lines per dealer.
    const filler: Array<() => boolean> = [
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
          { image: strain.image, strain: strain.id, unit: WEED_UNITS[0].id })
      },
    ]
    let guard = 0
    while (offers.length < 4 && guard++ < 12) filler[int(rng, filler.length)]()
    dealers.push({
      id: `dealer-${String(d + 1).padStart(2, '0')}`,
      name: DEALER_NAMES[d], x: pos.x, z: pos.z,
      tagline: DEALER_TAGLINES[int(rng, DEALER_TAGLINES.length)],
      offers,
    })
  }
  return { rotation, updatedAt: now, nextRefreshAt, dealers }
}

/** Remove up to `qty` from one offer. Returns false if stock is short. */
export function deductDealerOffer(market: DealerMarket, dealerId: string, offerId: string, qty: number): boolean {
  const dealer = market.dealers.find(d => d.id === dealerId)
  const offer = dealer?.offers.find(o => o.id === offerId)
  if (!offer || !Number.isInteger(qty) || qty < 1 || qty > offer.qty) return false
  offer.qty -= qty
  if (offer.qty <= 0) dealer!.offers = dealer!.offers.filter(o => o.id !== offerId)
  return true
}

/** Accept market blobs from the server or a save, keeping only sane fields. */
export function sanitizeDealerMarket(raw: unknown): DealerMarket | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
  const rotation = typeof m.rotation === 'number' && Number.isFinite(m.rotation) ? Math.floor(Math.max(0, m.rotation)) : 0
  const updatedAt = typeof m.updatedAt === 'number' && Number.isFinite(m.updatedAt) ? m.updatedAt : Date.now()
  const nextRefreshAt = typeof m.nextRefreshAt === 'number' && Number.isFinite(m.nextRefreshAt) ? m.nextRefreshAt : Date.now() + MARKET_ROTATION_MS
  if (!Array.isArray(m.dealers)) return null
  const kinds: DealerOfferKind[] = ['weed', 'flour', 'lighter', 'wrap', 'brick', 'syrup']
  const dealers: DealerStock[] = []
  for (const rawDealer of m.dealers.slice(0, DEALER_COUNT)) {
    if (!rawDealer || typeof rawDealer !== 'object') continue
    const d = rawDealer as Record<string, unknown>
    if (typeof d.id !== 'string' || typeof d.name !== 'string' || typeof d.x !== 'number' || typeof d.z !== 'number' || !Array.isArray(d.offers)) continue
    const offers: DealerOffer[] = []
    for (const rawOffer of d.offers.slice(0, 10)) {
      if (!rawOffer || typeof rawOffer !== 'object') continue
      const o = rawOffer as Record<string, unknown>
      if (typeof o.id !== 'string' || typeof o.product !== 'string' || !kinds.includes(o.kind as DealerOfferKind)) continue
      if (typeof o.label !== 'string' || typeof o.detail !== 'string') continue
      const qty = typeof o.qty === 'number' && Number.isFinite(o.qty) ? Math.floor(o.qty) : 0
      const price = typeof o.price === 'number' && Number.isFinite(o.price) ? Math.round(o.price) : 0
      if (qty < 1 || price < 0) continue
      offers.push({
        id: o.id, product: o.product, kind: o.kind as DealerOfferKind,
        label: o.label.slice(0, 80), detail: o.detail.slice(0, 160), qty: Math.min(qty, 999), price,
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

/** Validate a server/host buy result before it reaches the economy. */
export function sanitizeDealerBuyResult(raw: unknown): DealerBuyResult | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.reqId !== 'string' || !r.reqId) return null
  const ok = r.ok === true
  const out: DealerBuyResult = { reqId: r.reqId.slice(0, 48), ok }
  if (typeof r.message === 'string') out.message = r.message.slice(0, 140)
  if (typeof r.dealerId === 'string') out.dealerId = r.dealerId.slice(0, 40)
  if (typeof r.offerId === 'string') out.offerId = r.offerId.slice(0, 40)
  if (typeof r.qty === 'number' && Number.isFinite(r.qty)) out.qty = Math.floor(r.qty)
  if (typeof r.price === 'number' && Number.isFinite(r.price)) out.price = Math.round(r.price)
  return out
}

// ---- gang orders -------------------------------------------------------------

export interface Gang {
  id: string
  name: string
  spot: number
  motto: string
}
export const GANGS: readonly Gang[] = [
  { id: 'cala-lume-kings', name: 'Cala Lume Kings', spot: 0, motto: 'Beachfront money, old-school rules.' },
  { id: 'barrio-sal', name: 'Barrio Sal', spot: 1, motto: 'Palmera corners, no short counts.' },
  { id: 'the-tideborn', name: 'The Tideborn', spot: 2, motto: 'They move when the tide turns.' },
  { id: 'palma-firm', name: 'Palma Firm', spot: 3, motto: 'Quiet money on Harbour Quay.' },
  { id: 'lantern-row', name: 'Lantern Row', spot: 4, motto: 'Theatre district wholesalers.' },
  { id: 'gulls-end-rooks', name: "Gull's End Rooks", spot: 5, motto: 'Boatyard boys with deep pockets.' },
  { id: 'porto-lume-crew', name: 'Porto Lume Crew', spot: 6, motto: 'Dock shifts, cash only.' },
  { id: 'canyon-88', name: 'Canyon 88', spot: 7, motto: 'Glass towers, blunt appetites.' },
  { id: 'kestrel-syndicate', name: 'Kestrel Syndicate', spot: 8, motto: 'North-shore supply line.' },
  { id: 'heights-circle', name: 'Heights Circle', spot: 9, motto: 'Villa money wants the cleanest brick.' },
  { id: 'ironworks-union', name: 'Ironworks Union', spot: 10, motto: 'Foundry foremen buying in bulk.' },
  { id: 'dockhouse-twelve', name: 'Dockhouse Twelve', spot: 11, motto: 'Twelve hands, one ledger.' },
] as const

export const GANG_SPOTS: readonly { name: string; x: number; z: number }[] = [
  { i: 0, j: 5, sx: 1, sz: 1, name: 'Lume boardwalk' },
  { i: 1, j: 5, sx: 1, sz: 1, name: 'Palmera plaza' },
  { i: 2, j: 3, sx: 1, sz: -1, name: 'Bastion steps' },
  { i: 3, j: 4, sx: 1, sz: 1, name: 'Harbour Quay clock' },
  { i: 2, j: 7, sx: -1, sz: 1, name: 'Vespera theatre alley' },
  { i: 1, j: 9, sx: 1, sz: 1, name: "Gull's End boatyard" },
  { i: 3, j: 9, sx: 1, sz: 1, name: 'Porto Lume docks' },
  { i: 6, j: 5, sx: 1, sz: 1, name: 'Canyon Avenue corner' },
  { i: 7, j: 3, sx: 1, sz: 1, name: 'Regent Street arcade' },
  { i: 8, j: 2, sx: 1, sz: 1, name: 'Heights gates' },
  { i: 9, j: 6, sx: -1, sz: 1, name: 'Ironworks yard' },
  { i: 5, j: 8, sx: 1, sz: 1, name: 'Dockside cut' },
].map(s => ({ name: s.name, x: AVES[s.i] + s.sx * 11.6, z: STS[s.j] + s.sz * 11.6 }))

export interface GangOrder {
  id: string
  gangId: string
  gang: string
  qty: number
  pricePerBrick: number
  total: number
  meetName: string
  x: number
  z: number
  expiresAt: number
  accepted: boolean
  acceptedAt?: number
}

/** Fresh laptop leads: one reliable 3-brick/$4,000 order plus four market
 * orders of 3–15 bricks. Most pay $3,800–$4,200/brick; roughly one in seven
 * pays $4,600–$5,000. */
export function createGangOrders(rotation: number, now: number, nextAt = now + MARKET_ROTATION_MS): GangOrder[] {
  const rng = rngFor(rotation, 99)
  const orders: GangOrder[] = []
  const make = (index: number, gangIndex: number, qty: number, price: number) => {
    const gang = GANGS[gangIndex % GANGS.length]
    const spot = GANG_SPOTS[gang.spot]
    orders.push({
      id: `gang-${rotation}-${index}`, gangId: gang.id, gang: gang.name,
      qty, pricePerBrick: price, total: qty * price,
      meetName: spot.name, x: spot.x, z: spot.z,
      expiresAt: nextAt, accepted: false,
    })
  }
  // The opening lead is the classic example: three bricks at $4,000 each.
  make(0, int(rng, GANGS.length), 3, 4000)
  for (let k = 1; k < GANG_OFFER_COUNT; k++) {
    const gangIndex = int(rng, GANGS.length)
    const qty = 3 + int(rng, 13)
    const rare = rng() < .14
    const price = rare ? 4600 + int(rng, 5) * 100 : 3800 + int(rng, 5) * 100
    make(k, gangIndex, qty, price)
  }
  return orders
}

// ---- product helpers ---------------------------------------------------------

export interface ParsedWeedProduct { strain: string; unit: string }
export function parseWeedProduct(product: string): ParsedWeedProduct | null {
  if (!product.startsWith('weed:')) return null
  const [, strain, unit] = product.split(':')
  return strain && STRAIN_BY_ID.has(strain) && unit && WEED_UNIT_BY_ID.has(unit) ? { strain, unit } : null
}

export function strainThc(s: Strain) { return s.thc == null ? 'THC not listed' : `${s.thc}% THC` }
export function strainCbd(s: Strain) {
  if (s.cbdLabel) return `${s.cbdLabel} CBD`
  return s.cbd == null ? 'CBD not listed' : `${s.cbd}% CBD`
}
export function unitByGrams(grams: number) {
  return WEED_UNITS.find(u => Math.abs(u.grams - grams) < .01) ?? WEED_UNITS[0]
}
