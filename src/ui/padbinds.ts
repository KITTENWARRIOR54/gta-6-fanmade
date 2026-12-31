import './padbinds.css'
import { padActions, padBinds, padTypeFor, padTypeLabel } from '../core/padbinds'
import type { PadType } from '../core/padbinds'
import type { Controls } from '../core/input'
import { el } from './hud'

/**
 * FiveM-style controller mapping screen (Settings → Controller): a drawn
 * pad for the controller family you're using, with clickable labels.
 * Click one, press the real button, done — saved per controller type.
 * The connected pad lights up its own buttons live while you browse.
 */

const LEFT = ['btnLT', 'btnLB', 'btnView', 'btnL3', 'btnUp', 'btnLeft', 'btnDown', 'btnRight']
const RIGHT = ['btnRT', 'btnRB', 'btnMenu', 'btnR3', 'btnY', 'btnX', 'btnB', 'btnA']

const btn = (id: string, inner: string) => `<g id="padbtn-${id}">${inner}</g>`
const faceBtn = (id: string, cx: number, cy: number, label: string, stroke: string) =>
  btn(id, `<circle cx="${cx}" cy="${cy}" r="17" fill="#232a31" stroke="${stroke}" stroke-width="2.5"/><text x="${cx}" y="${cy + 6}" text-anchor="middle" font-size="16" font-weight="700" fill="${stroke}" font-family="Arial,sans-serif">${label}</text>`)
const roundBtn = (id: string, cx: number, cy: number, r: number, fill = '#39424d') =>
  btn(id, `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#14181d" stroke-width="2"/>`)
const stick = (id: string, cx: number, cy: number) =>
  `<circle cx="${cx}" cy="${cy}" r="30" fill="#14181d" stroke="#39424d" stroke-width="3"/>` +
  btn(id, `<circle cx="${cx}" cy="${cy}" r="19" fill="#2b323b" stroke="#4a5563" stroke-width="2"/>`)

function xboxSVG(): string {
  return `<svg viewBox="0 0 560 320" role="img" aria-label="Xbox controller">
  <path d="M170 70 H390 C435 70 462 98 478 148 L500 225 C506 252 484 272 456 262 L415 246 C395 238 388 222 365 218 H195 C172 222 165 238 145 246 L104 262 C76 272 54 252 60 225 L82 148 C98 98 125 70 170 70 Z" fill="#20262e" stroke="#46505d" stroke-width="3"/>
  ${btn('btnLT', '<rect x="105" y="24" width="92" height="26" rx="11" fill="#39424d" stroke="#14181d" stroke-width="2"/><text x="151" y="42" text-anchor="middle" font-size="13" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">LT</text>')}
  ${btn('btnRT', '<rect x="363" y="24" width="92" height="26" rx="11" fill="#39424d" stroke="#14181d" stroke-width="2"/><text x="409" y="42" text-anchor="middle" font-size="13" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">RT</text>')}
  ${btn('btnLB', '<rect x="92" y="56" width="118" height="24" rx="10" fill="#2b323b" stroke="#4a5563" stroke-width="2"/><text x="151" y="73" text-anchor="middle" font-size="13" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">LB</text>')}
  ${btn('btnRB', '<rect x="350" y="56" width="118" height="24" rx="10" fill="#2b323b" stroke="#4a5563" stroke-width="2"/><text x="409" y="73" text-anchor="middle" font-size="13" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">RB</text>')}
  ${stick('btnL3', 175, 138)}
  ${stick('btnR3', 318, 202)}
  ${btn('btnUp', '<rect x="230" y="156" width="22" height="26" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnDown', '<rect x="230" y="190" width="22" height="26" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnLeft', '<rect x="206" y="175" width="26" height="22" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnRight', '<rect x="250" y="175" width="26" height="22" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  <circle cx="280" cy="98" r="16" fill="#1c2126" stroke="#52b043" stroke-width="2.5"/>
  <text x="280" y="105" text-anchor="middle" font-size="16" font-weight="700" fill="#7dd87d" font-family="Arial,sans-serif">X</text>
  ${roundBtn('btnView', 243, 112, 8)}
  ${roundBtn('btnMenu', 317, 112, 8)}
  <circle cx="280" cy="132" r="7" fill="#39424d" stroke="#14181d" stroke-width="2"/>
  ${faceBtn('btnY', 408, 92, 'Y', '#e8c84c')}
  ${faceBtn('btnX', 374, 126, 'X', '#6ea8ff')}
  ${faceBtn('btnB', 442, 126, 'B', '#ff7a7a')}
  ${faceBtn('btnA', 408, 160, 'A', '#7dd87d')}
</svg>`
}

function playstationSVG(): string {
  const sym = (id: string, inner: string) => btn(id, inner)
  return `<svg viewBox="0 0 560 320" role="img" aria-label="PlayStation controller">
  <path d="M155 72 H405 C445 72 470 98 478 145 L492 230 C496 258 470 275 445 262 L405 240 C388 231 382 218 360 214 H200 C178 218 172 231 155 240 L115 262 C90 275 64 258 68 230 L82 145 C90 98 115 72 155 72 Z" fill="#20262e" stroke="#46505d" stroke-width="3"/>
  ${btn('btnLT', '<rect x="105" y="20" width="92" height="24" rx="10" fill="#39424d" stroke="#14181d" stroke-width="2"/><text x="151" y="37" text-anchor="middle" font-size="12" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">L2</text>')}
  ${btn('btnRT', '<rect x="363" y="20" width="92" height="24" rx="10" fill="#39424d" stroke="#14181d" stroke-width="2"/><text x="409" y="37" text-anchor="middle" font-size="12" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">R2</text>')}
  ${btn('btnLB', '<rect x="95" y="50" width="112" height="22" rx="9" fill="#2b323b" stroke="#4a5563" stroke-width="2"/><text x="151" y="66" text-anchor="middle" font-size="12" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">L1</text>')}
  ${btn('btnRB', '<rect x="353" y="50" width="112" height="22" rx="9" fill="#2b323b" stroke="#4a5563" stroke-width="2"/><text x="409" y="66" text-anchor="middle" font-size="12" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">R1</text>')}
  <rect x="215" y="78" width="130" height="48" rx="10" fill="#14181d" stroke="#39424d" stroke-width="2.5"/>
  ${roundBtn('btnView', 198, 102, 7)}
  ${roundBtn('btnMenu', 362, 102, 7)}
  ${btn('btnUp', '<rect x="130" y="104" width="22" height="26" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnDown', '<rect x="130" y="140" width="22" height="26" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnLeft', '<rect x="104" y="123" width="26" height="22" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${btn('btnRight', '<rect x="152" y="123" width="26" height="22" rx="4" fill="#39424d" stroke="#14181d" stroke-width="2"/>')}
  ${sym('btnY', '<polygon points="420,90 438,122 402,122" fill="none" stroke="#7ee787" stroke-width="2.5" stroke-linejoin="round"/>')}
  ${sym('btnB', '<circle cx="454" cy="130" r="16" fill="none" stroke="#ff7a7a" stroke-width="2.5"/>')}
  ${sym('btnA', '<path d="M410 160 L430 180 M430 160 L410 180" stroke="#6ea8ff" stroke-width="2.5" stroke-linecap="round"/>')}
  ${sym('btnX', '<rect x="370" y="114" width="32" height="32" rx="3" fill="none" stroke="#ff9ecf" stroke-width="2.5"/>')}
  ${stick('btnL3', 218, 208)}
  ${stick('btnR3', 342, 208)}
  <circle cx="280" cy="238" r="13" fill="#39424d" stroke="#14181d" stroke-width="2"/>
  <text x="280" y="243" text-anchor="middle" font-size="10" font-weight="700" fill="#dfe6ee" font-family="Arial,sans-serif">PS</text>
</svg>`
}

export class Padbinds {
  private stage = el('padStage')
  private colL = el('padColL')
  private colR = el('padColR')
  private statusEl = el('padStatus')
  private noteEl = el('padNote')
  private swapEl = el<HTMLInputElement>('padSwap')
  private viewType: PadType = 'xbox'
  private manualType = false
  private capturing: string | null = null
  private statusText = ''
  private noteTimer = 0

  constructor(private readonly controls: Controls) {
    this.swapEl.checked = padBinds.swapSticks
    this.swapEl.onchange = () => { padBinds.swapSticks = this.swapEl.checked }
    el('padTabXbox').onclick = () => this.select('xbox')
    el('padTabPlaystation').onclick = () => this.select('playstation')
    el('padTabGeneric').onclick = () => this.select('generic')
    el('padReset').onclick = () => {
      padBinds.reset(this.viewType)
      this.render()
      this.write(`${padTypeLabel(this.viewType)} mapping back to defaults.`)
    }
    window.addEventListener('keydown', this.captureKeys, true)
    this.render()
    window.setInterval(() => this.tick(), 120)
  }

  private select(type: PadType) {
    this.manualType = true
    this.viewType = type
    this.stopCapture()
    this.render()
  }

  private captureKeys = (e: KeyboardEvent) => {
    if (!this.capturing || e.key !== 'Escape') return
    e.preventDefault(); e.stopPropagation()
    this.stopCapture()
    this.write('Mapping cancelled.')
  }

  private startCapture(actionId: string) {
    if (this.capturing === actionId) { this.stopCapture(); return }
    this.capturing = actionId
    this.controls.padCapture = true
    this.write('Press a button on your controller… (Esc cancels)')
    this.render()
  }

  private stopCapture() {
    this.capturing = null
    this.controls.padCapture = false
  }

  private write(text: string) {
    this.noteEl.textContent = text
    window.clearTimeout(this.noteTimer)
    this.noteTimer = window.setTimeout(() => {
      if (this.noteEl.textContent === text) {
        this.noteEl.textContent = 'Click a labelled button, then press it on your controller. Triggers stay analog, and your mapping is saved separately for each controller type. Left stick steers/walks, right stick looks — unless swapped.'
      }
    }, 4500)
  }

  private render() {
    this.stage.innerHTML = this.viewType === 'playstation' ? playstationSVG() : xboxSVG()
    for (const [id, type] of [['padTabXbox', 'xbox'], ['padTabPlaystation', 'playstation'], ['padTabGeneric', 'generic']] as const) {
      el(id).classList.toggle('on', this.viewType === type)
    }
    const chip = (actionId: string) => {
      const action = padActions.find(a => a.id === actionId)!
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'padChip' + (this.capturing === actionId ? ' capturing' : '')
      b.dataset.action = actionId
      b.innerHTML = this.capturing === actionId
        ? '<span>press a button…</span>'
        : `<b>${escapeHtml(padBinds.buttonName(this.viewType, padBinds.indexFor(this.viewType, actionId)))}</b><span>${escapeHtml(action.label)}</span>`
      b.onclick = () => this.startCapture(actionId)
      return b
    }
    this.colL.replaceChildren(...LEFT.map(chip))
    this.colR.replaceChildren(...RIGHT.map(chip))
  }

  private tick() {
    const page = el('pageSettings')
    if (!page || !page.offsetParent) return
    const pad = [...(navigator.getGamepads?.() ?? [])].find(p => p?.connected)
    let text: string
    if (!pad) {
      text = 'No controller detected — press any button on your pad.'
    } else {
      const type = padTypeFor(pad.id)
      text = `Connected: ${pad.id.slice(0, 64)} — shown and mapped as ${padTypeLabel(type)}.`
      if (!this.manualType && type !== this.viewType) {
        this.viewType = type
        this.render()
      }
      if (this.capturing) {
        const idx = pad.buttons.findIndex(b => b?.pressed)
        if (idx >= 0) {
          const actionId = this.capturing
          padBinds.set(this.viewType, actionId, idx)
          const label = padActions.find(a => a.id === actionId)?.label ?? actionId
          this.stopCapture()
          this.render()
          this.write(`${label} → ${padBinds.buttonName(this.viewType, idx)} on ${padTypeLabel(this.viewType)}.`)
        }
      }
      // Light up whichever buttons are physically down right now.
      for (const chip of this.stage.parentElement?.querySelectorAll('.padChip') ?? []) {
        const actionId = (chip as HTMLElement).dataset.action!
        const idx = padBinds.indexFor(this.viewType, actionId)
        chip.classList.toggle('pressed', !!pad.buttons[idx]?.pressed)
      }
      for (const a of padActions) {
        const g = this.stage.querySelector(`#padbtn-${a.id}`)
        if (g) g.classList.toggle('padpressed', !!pad.buttons[padBinds.indexFor(this.viewType, a.id)]?.pressed)
      }
    }
    if (text !== this.statusText) {
      this.statusText = text
      this.statusEl.textContent = text
    }
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
}
