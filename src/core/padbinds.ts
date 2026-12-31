/**
 * Gamepad button mapping, per controller family. The standard mapping
 * indices never change meaning in the game code — `Controls` emits the
 * same virtual codes (`PadA`, `PadY`, …) — this layer only decides which
 * physical button produces each code, separately for Xbox-style pads,
 * PlayStation-style pads and everything else. Analog triggers follow
 * their LB/RB-style actions (`btnLT`/`btnRT`), so remapping a trigger
 * remaps its analog travel too.
 */

export type PadType = 'xbox' | 'playstation' | 'generic'

export interface PadAction {
  id: string
  label: string
  /** Virtual code the game has always understood for this action. */
  code: string
  /** Standard-mapping button index it ships on. */
  def: number
}

export const padActions: PadAction[] = [
  { id: 'btnLT', label: 'Aim · brake/reverse (analog)', code: 'PadLT', def: 6 },
  { id: 'btnLB', label: 'Lean out left', code: 'PadLB', def: 4 },
  { id: 'btnView', label: 'Map / pause (View / Share)', code: 'KeyM', def: 8 },
  { id: 'btnL3', label: 'Horn (click left stick)', code: 'KeyH', def: 10 },
  { id: 'btnUp', label: 'Camera mode', code: 'PadUp', def: 12 },
  { id: 'btnLeft', label: 'D-pad left', code: 'PadLeft', def: 14 },
  { id: 'btnDown', label: 'D-pad down', code: 'PadDown', def: 13 },
  { id: 'btnRight', label: 'D-pad right', code: 'PadRight', def: 15 },
  { id: 'btnRT', label: 'Accelerate (analog)', code: 'PadRT', def: 7 },
  { id: 'btnRB', label: 'Use / talk', code: 'PadRB', def: 5 },
  { id: 'btnMenu', label: 'Pause (Menu / Options)', code: 'Escape', def: 9 },
  { id: 'btnR3', label: 'Look back (click right stick)', code: 'KeyB', def: 11 },
  { id: 'btnY', label: 'Enter / exit vehicle', code: 'PadY', def: 3 },
  { id: 'btnX', label: 'Jump / vault · fly down', code: 'PadX', def: 2 },
  { id: 'btnB', label: 'Cancel / skip', code: 'PadB', def: 1 },
  { id: 'btnA', label: 'Handbrake / sprint', code: 'PadA', def: 0 },
]

const XBOX_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →']
const PS_NAMES = ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →']
const GENERIC_NAMES = ['South', 'East', 'West', 'North', 'L1', 'R1', 'L2', 'R2', 'Back', 'Start', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →']

export function padTypeLabel(type: PadType): string {
  return type === 'xbox' ? 'Xbox' : type === 'playstation' ? 'PlayStation' : 'Generic'
}

export function padTypeFor(gamepadId: string): PadType {
  if (/xbox/i.test(gamepadId)) return 'xbox'
  if (/wireless controller|dual(sense|shock)|playstation|sony/i.test(gamepadId)) return 'playstation'
  return 'generic'
}

const KEY = (type: PadType) => `breakwater.padbinds.${type}`
const SWAP_KEY = 'breakwater.padbinds.swapSticks'
const MAX_BUTTON = 31

export class PadBinds {
  private cache = new Map<PadType, Map<string, number>>()

  private load(type: PadType): Map<string, number> {
    const hit = this.cache.get(type)
    if (hit) return hit
    const map = new Map<string, number>(padActions.map(a => [a.id, a.def]))
    try {
      const raw = JSON.parse(localStorage.getItem(KEY(type)) ?? '{}') as Record<string, unknown>
      const taken = new Set<number>()
      for (const a of padActions) {
        const v = raw[a.id]
        if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_BUTTON && !taken.has(v)) {
          map.set(a.id, v)
          taken.add(v)
        }
      }
    } catch { /* defaults */ }
    this.cache.set(type, map)
    return map
  }

  indexFor(type: PadType, actionId: string): number {
    return this.load(type).get(actionId) ?? padActions.find(a => a.id === actionId)?.def ?? 0
  }

  /** Assign a physical button to an action; the button's previous owner takes this action's old button (swap). */
  set(type: PadType, actionId: string, index: number) {
    const map = this.load(type)
    const old = map.get(actionId)
    if (old === index) return
    for (const a of padActions) {
      if (a.id !== actionId && map.get(a.id) === index && old !== undefined) map.set(a.id, old)
    }
    map.set(actionId, index)
    this.save(type)
  }

  reset(type: PadType) {
    this.cache.delete(type)
    try { localStorage.removeItem(KEY(type)) } catch { /* private mode */ }
    this.load(type)
  }

  private save(type: PadType) {
    try {
      localStorage.setItem(KEY(type), JSON.stringify(Object.fromEntries(this.load(type))))
    } catch { /* private mode */ }
  }

  get swapSticks(): boolean {
    try { return localStorage.getItem(SWAP_KEY) === '1' } catch { return false }
  }

  set swapSticks(v: boolean) {
    try { localStorage.setItem(SWAP_KEY, v ? '1' : '0') } catch { /* private mode */ }
  }

  buttonName(type: PadType, index: number): string {
    const names = type === 'xbox' ? XBOX_NAMES : type === 'playstation' ? PS_NAMES : GENERIC_NAMES
    return names[index] ?? `Button ${index}`
  }
}

export const padBinds = new PadBinds()
