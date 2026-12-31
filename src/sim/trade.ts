/**
 * Wire shape for player-to-player trades. Kept separate from economy.ts so the
 * net layer, the HUD and the simulation all agree on one small, sanitizable
 * message format.
 */
export type TradeWire =
  | { kind: 'give-money'; tradeId: string; amount: number; note?: string }
  | { kind: 'request-money'; tradeId: string; amount: number; note?: string }
  | { kind: 'give-item'; tradeId: string; item: string; qty: number; note?: string }
  | { kind: 'sell-item'; tradeId: string; item: string; qty: number; price: number }
  | { kind: 'accept-sell'; tradeId: string }
  | { kind: 'cancel-sell'; tradeId: string; reason?: string }
  | { kind: 'decline'; tradeId: string; reason?: string }

const cleanId = (v: unknown) => typeof v === 'string' ? v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : ''
const cleanItem = (v: unknown) => typeof v === 'string' ? v.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 80) : ''
const finite = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null
/** Trade quantities are whole items, or tenths of a gram for weed. */
const trimQty = (v: number) => Math.round(v * 10) / 10

/** Returns a clean trade message, or null for anything malformed. */
export function sanitizeTradeWire(raw: unknown): TradeWire | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as Record<string, unknown>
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
