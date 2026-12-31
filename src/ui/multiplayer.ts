import './multiplayer.css'
import type { Controls } from '../core/input'
import { PUBLIC_CODE, cleanName, defaultName, roomCodeOf } from '../net/session'
import type { PresenceEntry } from '../net/session'
import type { Multiplayer } from '../net/multiplayer'
import { el } from './hud'

const FRIENDS_KEY = 'breakwater.net.friends'
const KIND_LABELS: Record<string, string> = { freeroam: 'Free roam', cruise: 'Cruise', race: 'Race night' }

export interface MultiplayerHooks {
  openPage: (id: string) => void
  backToMenu: () => void
}

/**
 * Multiplayer lives in the pause menu (Online tile → page), FiveM-style:
 * your profile/username, public-server room browser, private code rooms,
 * a friends list with live presence, the room roster and chat. The
 * in-game Online button and Enter open the same page; T opens a quick
 * chat bar without pausing. Transports: peer-to-peer rooms (no server)
 * or a persistent public server (see net/server-session.ts + server/).
 */
export class MultiplayerUI {
  private statusEl: HTMLElement
  private youEl: HTMLElement
  private nameInput: HTMLInputElement
  private codeInput: HTMLInputElement
  private inviteEl: HTMLElement
  private playersEl: HTMLUListElement
  private friendsEl: HTMLUListElement
  private friendInput: HTMLInputElement
  private logEl: HTMLElement
  private chatInput: HTMLInputElement
  private sendBtn: HTMLButtonElement
  private leaveBtn: HTMLButtonElement
  private copyBtn: HTMLButtonElement
  private createBtn: HTMLButtonElement
  private joinBtn: HTMLButtonElement
  private quickBtn: HTMLButtonElement
  private serverInput: HTMLInputElement
  private serverBtn: HTMLButtonElement
  private roomsEl: HTMLUListElement
  private hostPublicBtn: HTMLButtonElement
  private refreshRoomsBtn: HTMLButtonElement
  private roomNameInput: HTMLInputElement
  private kindSelect: HTMLSelectElement
  private maxSelect: HTMLSelectElement
  private btn: HTMLButtonElement
  private chatBtn: HTMLButtonElement
  private toast: HTMLElement
  private quickBar: HTMLElement
  private quickInput: HTMLInputElement
  private friends: string[] = []
  private presence = new Map<string, PresenceEntry>()

  constructor(
    private readonly session: Multiplayer,
    private readonly controls: Controls,
    private readonly isPaused: () => boolean,
    private readonly say: (title: string, sub?: string, life?: number) => void,
    private readonly hooks?: MultiplayerHooks,
  ) {
    const host = el('bottomLeft')
    this.btn = document.createElement('button')
    this.btn.id = 'netBtn'
    this.btn.innerHTML = '<span class="dot"></span><span>Online</span>'
    this.btn.onclick = () => this.open()
    host.prepend(this.btn)

    this.toast = document.createElement('div')
    this.toast.id = 'netToast'
    el('interface').append(this.toast)

    // T quick-chat bar (in-game, no pause).
    this.quickBar = document.createElement('div')
    this.quickBar.id = 'netChatBar'
    this.quickBar.hidden = true
    this.quickBar.innerHTML = `
      <span class="netChatTag">CHAT</span>
      <input type="text" id="netChatQuick" maxlength="240" autocomplete="off" spellcheck="false" placeholder="Message your room…">
      <button type="button" id="netChatSend">Send</button>
      <button type="button" id="netChatCancel" aria-label="Cancel chat">×</button>
      <span class="netChatHint">Enter send · Esc cancel</span>`
    el('interface').append(this.quickBar)
    this.quickInput = this.quickBar.querySelector<HTMLInputElement>('#netChatQuick')!
    this.quickBar.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.closeQuickChat(true) }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.closeQuickChat(false) }
    }, true)
    // Touch has no Enter/Esc to lean on, so the bar carries its own buttons.
    this.quickBar.querySelector('#netChatSend')!.addEventListener('click', () => this.closeQuickChat(true))
    this.quickBar.querySelector('#netChatCancel')!.addEventListener('click', () => this.closeQuickChat(false))

    // Touch twin of the T key, living in the HUD utility row. refresh()
    // shows it only while in a room, exactly when T would open the bar.
    this.chatBtn = document.createElement('button')
    this.chatBtn.type = 'button'
    this.chatBtn.className = 'auxBtn'
    this.chatBtn.id = 'chatBtn'
    this.chatBtn.textContent = 'Chat'
    this.chatBtn.setAttribute('aria-label', 'Open quick chat')
    this.chatBtn.hidden = true
    this.chatBtn.onclick = () => {
      if (this.session.status === 'hosting' || this.session.status === 'connected') this.openQuickChat()
      else this.open()
    }
    document.getElementById('auxBar')?.append(this.chatBtn)

    // The pause-menu Online page.
    const card = document.createElement('div')
    card.id = 'netCard'
    card.innerHTML = `
      <header><h1>Online <span>Vespera</span></h1><button id="netClose" aria-label="Back">×</button></header>
      <p id="netStatus" role="status">Play together — no sign-up.</p>
      <label for="netName">Your username</label>
      <input type="text" id="netName" maxlength="18" autocomplete="off" spellcheck="false">
      <p id="netYou" class="netYou"></p>
      <label for="netServer">Public server (optional — persistent rooms)</label>
      <input type="text" id="netServer" autocomplete="off" spellcheck="false" placeholder="wss://your-server.example.com">
      <div class="netRow"><button id="netServerBtn" class="secondary">Connect server</button></div>
      <label>Public rooms</label>
      <ul id="netRooms"></ul>
      <label for="netRoomName">New public room</label>
      <input type="text" id="netRoomName" maxlength="18" autocomplete="off" spellcheck="false" placeholder="e.g. Friday cruise">
      <div class="netRow netKindRow">
        <select id="netKind" aria-label="Room type">
          <option value="freeroam">Free roam</option>
          <option value="cruise">Cruise</option>
          <option value="race">Race night</option>
        </select>
        <select id="netMax" aria-label="Max players">
          <option value="4">Max 4</option>
          <option value="8">Max 8</option>
          <option value="12" selected>Max 12</option>
        </select>
        <button id="netHostPublic" class="secondary" disabled>Host public room</button>
        <button id="netRefreshRooms" class="secondary" disabled>Refresh rooms</button>
      </div>
      <label for="netCode">Private room code</label>
      <input type="text" id="netCode" maxlength="12" autocomplete="off" spellcheck="false" placeholder="e.g. WAVE">
      <div class="netRow">
        <button id="netCreate">Create room</button>
        <button id="netJoin" class="secondary">Join room</button>
        <button id="netQuick" class="secondary">Quick play</button>
        <button id="netLeave" class="secondary" disabled>Leave</button>
      </div>
      <div class="netRow">
        <button id="netCopy" class="secondary" disabled>Copy invite link</button>
      </div>
      <p id="netInvite"></p>
      <label>Friends</label>
      <ul id="netFriends"></ul>
      <div id="netFriendRow">
        <input type="text" id="netFriendName" maxlength="18" autocomplete="off" spellcheck="false" placeholder="Add friend by username…">
        <button id="netFriendAdd" class="secondary">Add friend</button>
      </div>
      <label>Players in this room</label>
      <ul id="netPlayers"></ul>
      <label>Vespera chat</label>
      <div id="netLog" aria-live="polite"></div>
      <div id="netChatRow">
        <input type="text" id="netChat" maxlength="240" autocomplete="off" spellcheck="false" placeholder="Message… (Enter to send)" disabled>
        <button id="netSend" disabled>Send</button>
      </div>
      <p id="netHint"><b>In-game:</b> press <b>T</b> (or tap <b>Chat</b>) to chat without pausing, <b>Enter</b> opens this page.
      <b>Private rooms</b> are peer-to-peer (the creator relays positions, no server needed).
      <b>Public servers</b> (<span class="mono">server/</span>) stay online around the clock and list rooms above.</p>`
    el('netPageHost').append(card)
    const q = <E extends HTMLElement>(id: string) => card.querySelector<E>('#' + id)!
    this.statusEl = q('netStatus')
    this.youEl = q('netYou')
    this.nameInput = q<HTMLInputElement>('netName')
    this.codeInput = q<HTMLInputElement>('netCode')
    this.inviteEl = q('netInvite')
    this.playersEl = q<HTMLUListElement>('netPlayers')
    this.friendsEl = q<HTMLUListElement>('netFriends')
    this.friendInput = q<HTMLInputElement>('netFriendName')
    this.logEl = q('netLog')
    this.chatInput = q<HTMLInputElement>('netChat')
    this.sendBtn = q<HTMLButtonElement>('netSend')
    this.leaveBtn = q<HTMLButtonElement>('netLeave')
    this.copyBtn = q<HTMLButtonElement>('netCopy')
    this.createBtn = q<HTMLButtonElement>('netCreate')
    this.joinBtn = q<HTMLButtonElement>('netJoin')
    this.quickBtn = q<HTMLButtonElement>('netQuick')
    this.serverInput = q<HTMLInputElement>('netServer')
    this.serverBtn = q<HTMLButtonElement>('netServerBtn')
    this.roomsEl = q<HTMLUListElement>('netRooms')
    this.hostPublicBtn = q<HTMLButtonElement>('netHostPublic')
    this.refreshRoomsBtn = q<HTMLButtonElement>('netRefreshRooms')
    this.roomNameInput = q<HTMLInputElement>('netRoomName')
    this.kindSelect = q<HTMLSelectElement>('netKind')
    this.maxSelect = q<HTMLSelectElement>('netMax')
    this.nameInput.value = defaultName()
    this.serverInput.value = session.serverUrl || session.configuredServer()
    this.friends = loadFriends()

    const invite = new URLSearchParams(location.search).get('room')
    if (invite && roomCodeOf(invite)) {
      this.codeInput.value = roomCodeOf(invite)
      this.statusEl.textContent = `Invite for room ${roomCodeOf(invite)} — press “Join room”.`
    }

    q('netClose').onclick = () => this.close()
    card.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
    }, true)
    this.createBtn.onclick = () => void this.create()
    this.joinBtn.onclick = () => void this.join(roomCodeOf(this.codeInput.value))
    this.quickBtn.onclick = () => void this.join(PUBLIC_CODE, true)
    this.leaveBtn.onclick = () => { this.session.leave(); this.say('Left the room', 'Vespera is yours again', 2) }
    this.serverBtn.onclick = () => void this.toggleServer()
    this.hostPublicBtn.onclick = () => void this.hostPublic()
    this.refreshRoomsBtn.onclick = () => this.session.refreshRooms()
    this.copyBtn.onclick = () => void this.copyInvite()
    this.nameInput.onchange = () => this.rememberName(true)
    this.codeInput.oninput = () => { this.codeInput.value = roomCodeOf(this.codeInput.value) }
    this.sendBtn.onclick = () => this.sendChat()
    this.chatInput.onkeydown = e => {
      if (e.key !== 'Enter') return
      e.preventDefault(); e.stopPropagation()
      this.sendChat()
    }
    q('netFriendAdd').onclick = () => this.addFriend(this.friendInput.value)
    this.friendInput.onkeydown = e => {
      if (e.key !== 'Enter') return
      e.preventDefault(); e.stopPropagation()
      this.addFriend(this.friendInput.value)
    }
    card.addEventListener('focusin', () => { this.controls.chatTyping = true })
    card.addEventListener('focusout', () => {
      window.setTimeout(() => {
        if (!card.contains(document.activeElement) && !this.isPaused()) this.controls.chatTyping = false
      }, 0)
    })

    // Enter opens the Online page; T opens quick chat (in a room only —
    // solo, T still toggles the weather like before).
    window.addEventListener('keydown', e => {
      if (e.code !== 'Enter' || this.isPaused()) return
      const t = e.target as HTMLElement | null
      if (t instanceof HTMLInputElement || t instanceof HTMLButtonElement || t instanceof HTMLTextAreaElement) return
      if (document.querySelector('dialog[open]')) return
      if (this.session.status !== 'hosting' && this.session.status !== 'connected') return
      e.preventDefault()
      this.open(true)
    })
    window.addEventListener('keydown', e => {
      if (e.code !== 'KeyT' || e.repeat || this.isPaused()) return
      if (this.session.status !== 'hosting' && this.session.status !== 'connected') return
      const t = e.target as HTMLElement | null
      if (t instanceof HTMLInputElement || t instanceof HTMLButtonElement || t instanceof HTMLTextAreaElement) return
      if (document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      this.openQuickChat()
    }, true)

    session.onStatus = (status, message) => {
      this.statusEl.textContent = message || defaultStatus(status)
      if (message) this.say('Online', message, 3)
      this.refresh()
    }
    session.onRoster = () => this.refresh()
    session.onRooms = () => this.refresh()
    session.onPresence = entries => {
      this.presence = new Map(entries.map(f => [f.name.toLowerCase(), f]))
      this.renderFriends()
      this.refreshTile()
    }
    session.onChat = (id, name, text) => {
      const color = session.roster.find(r => r.id === id)?.color
      this.log(`<b${color !== undefined ? ` style="color:#${color.toString(16).padStart(6, '0')}"` : ''}>${escapeHtml(name)}</b>: ${escapeHtml(text)}`)
      this.showToast(`<b>${escapeHtml(name)}:</b> ${escapeHtml(text)}`)
    }
    session.onJoin = entry => {
      this.log(`<span class="sys">${escapeHtml(entry.name)} joined Vespera.</span>`)
      this.showToast(`<b>${escapeHtml(entry.name)}</b> joined Vespera`)
    }
    session.onLeave = (_id, name) => {
      this.log(`<span class="sys">${escapeHtml(name)} left the room.</span>`)
    }
    session.setFriends(this.friends)
    this.refresh()
  }

  private rememberName(renameLive = false) {
    const clean = cleanName(this.nameInput.value, this.session.selfName || defaultName())
    try { localStorage.setItem('breakwater.net.name', clean) } catch { /* private mode */ }
    this.session.selfName = clean
    this.nameInput.value = clean
    if (renameLive) this.session.rename(clean)
    this.refresh()
  }

  private saveFriends() {
    try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(this.friends)) } catch { /* private mode */ }
    this.session.setFriends(this.friends)
  }

  private isFriend(name: string) {
    return this.friends.some(f => f.toLowerCase() === name.toLowerCase())
  }

  private addFriend(raw: string) {
    const name = cleanName(raw, '')
    this.friendInput.value = ''
    if (!name) return
    if (name.toLowerCase() === this.session.selfName.toLowerCase()) {
      this.statusEl.textContent = 'That is you — pick a friend’s username instead.'
      return
    }
    if (this.isFriend(name)) {
      this.statusEl.textContent = `${name} is already your friend.`
      return
    }
    this.friends.push(name)
    this.saveFriends()
    this.say('Friend added', name, 2.5)
    this.log(`<span class="sys">${escapeHtml(name)} added to friends.</span>`)
    this.renderFriends()
  }

  private removeFriend(name: string) {
    this.friends = this.friends.filter(f => f.toLowerCase() !== name.toLowerCase())
    this.saveFriends()
    this.renderFriends()
  }

  private friendState(name: string): { label: string; cls: string; roomId: string | null } {
    const s = this.session
    const lower = name.toLowerCase()
    if (s.roster.some(r => r.id !== s.selfId && r.name.toLowerCase() === lower)) {
      return { label: 'In your room', cls: 'inroom', roomId: null }
    }
    const p = this.presence.get(lower)
    if (p?.online) {
      return p.roomId
        ? { label: `In ${p.roomName ?? 'a room'}`, cls: 'online', roomId: p.roomId }
        : { label: 'Online · lobby', cls: 'online', roomId: null }
    }
    return { label: s.usingServer ? 'Offline' : 'Not in room', cls: 'offline', roomId: null }
  }

  private renderFriends() {
    this.friendsEl.innerHTML = ''
    if (!this.friends.length) {
      const li = document.createElement('li')
      li.className = 'netHintRow'
      li.textContent = 'No friends yet — add a username above, or tap + next to a player.'
      this.friendsEl.append(li)
      return
    }
    for (const name of this.friends) {
      const st = this.friendState(name)
      const li = document.createElement('li')
      const dot = document.createElement('span')
      dot.className = 'fdot ' + st.cls
      const label = document.createElement('span')
      label.textContent = name
      const state = document.createElement('span')
      state.className = 'fstate ' + st.cls
      state.textContent = st.label
      li.append(dot, label, state)
      if (st.roomId) {
        const join = document.createElement('button')
        join.className = 'secondary mini'
        join.textContent = 'Join'
        join.onclick = () => void this.join(st.roomId!)
        li.append(join)
      }
      const remove = document.createElement('button')
      remove.className = 'secondary mini'
      remove.textContent = '×'
      remove.title = `Remove ${name}`
      remove.setAttribute('aria-label', `Remove ${name}`)
      remove.onclick = () => this.removeFriend(name)
      li.append(remove)
      this.friendsEl.append(li)
    }
  }

  private async create() {
    this.rememberName()
    try {
      const code = await this.session.createRoom(this.nameInput.value, roomCodeOf(this.codeInput.value))
      this.codeInput.value = code
      this.say('Room ' + code, 'Share the code or invite link', 3)
    } catch { /* status already reported */ }
    this.refresh()
  }

  private async join(code: string, quick = false) {
    this.rememberName()
    if (!code) { this.statusEl.textContent = 'Type a room code first — or press Quick play.'; return }
    try {
      await this.session.joinRoom(this.nameInput.value, code, quick)
      this.codeInput.value = this.session.roomCode
      this.say('Room ' + this.session.roomCode, this.session.roster.length + ' player(s) in Vespera', 3)
    } catch { /* status already reported */ }
    this.refresh()
  }

  private async toggleServer() {
    this.rememberName()
    if (this.session.usingServer) {
      this.session.disconnectServer()
      this.say('Server disconnected', 'Back to peer-to-peer rooms', 2.5)
      this.refresh()
      return
    }
    try {
      await this.session.connectServer(this.serverInput.value, this.nameInput.value)
      this.serverInput.value = this.session.serverUrl
      this.session.setFriends(this.friends)
      this.say('Connected to server', 'Pick a public room or host your own', 3)
    } catch { /* status already reported; the session keeps retrying */ }
    this.refresh()
  }

  private async hostPublic() {
    this.rememberName()
    try {
      const id = await this.session.createPublicRoom(
        this.nameInput.value, cleanName(this.roomNameInput.value, ''),
        this.kindSelect.value, Number(this.maxSelect.value) || 12,
      )
      this.codeInput.value = id
      this.say('Public room open', 'Anyone on this server can join', 3)
    } catch { /* status already reported */ }
    this.refresh()
  }

  private async copyInvite() {
    if (!this.session.roomCode) return
    const url = inviteUrl(this.session.roomCode, this.session.usingServer ? this.session.serverUrl : '')
    this.inviteEl.textContent = url
    try {
      await navigator.clipboard.writeText(url)
      this.statusEl.textContent = 'Invite link copied — send it to a friend.'
    } catch {
      this.statusEl.textContent = 'Copy the invite link below.'
    }
  }

  private sendChat() {
    const text = this.chatInput.value.trim()
    if (!text) return
    this.chatInput.value = ''
    this.session.sendChat(text)
    this.chatInput.focus({ preventScroll: true })
  }

  private openQuickChat() {
    this.quickBar.hidden = false
    this.controls.chatTyping = true
    this.controls.setPlaying(false)
    window.setTimeout(() => this.quickInput.focus({ preventScroll: true }), 20)
  }

  private closeQuickChat(send: boolean) {
    if (send) {
      const text = this.quickInput.value.trim()
      if (text) this.session.sendChat(text)
    }
    this.quickInput.value = ''
    this.quickBar.hidden = true
    this.controls.chatTyping = false
    this.quickInput.blur()
  }

  open(focusChat = false) {
    this.refresh()
    this.hooks?.openPage('online')
    window.setTimeout(() => (focusChat ? this.chatInput : this.nameInput).focus({ preventScroll: true }), 60)
  }

  close() {
    this.controls.chatTyping = false
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    this.hooks?.backToMenu()
  }

  private log(html: string) {
    const line = document.createElement('div')
    line.innerHTML = html
    this.logEl.append(line)
    while (this.logEl.children.length > 80) this.logEl.firstElementChild?.remove()
    this.logEl.scrollTop = this.logEl.scrollHeight
  }

  private showToast(html: string) {
    if (this.isPaused() || !this.quickBar.hidden) return
    const line = document.createElement('div')
    line.innerHTML = html
    this.toast.append(line)
    window.setTimeout(() => line.classList.add('out'), 5200)
    window.setTimeout(() => line.remove(), 6000)
    while (this.toast.children.length > 4) this.toast.firstElementChild?.remove()
  }

  private renderRooms() {
    const s = this.session
    this.roomsEl.innerHTML = ''
    const hint = document.createElement('li')
    if (!s.serverConnected) {
      hint.textContent = s.usingServer
        ? 'Connecting to the server…'
        : 'Connect a public server to browse rooms — or use a private peer-to-peer room below.'
      this.roomsEl.append(hint)
      return
    }
    if (!s.rooms.length) {
      hint.textContent = 'No public rooms yet — host the first one!'
      this.roomsEl.append(hint)
      return
    }
    const inRoom = s.status === 'hosting' || s.status === 'connected'
    for (const room of s.rooms) {
      const li = document.createElement('li')
      const info = document.createElement('span')
      const kind = KIND_LABELS[room.kind ?? ''] ?? 'Public'
      info.textContent = `${room.name} · ${kind} · ${room.players}/${room.max}`
      info.title = `Hosted by ${room.hostName}`
      const join = document.createElement('button')
      join.className = 'secondary'
      join.textContent = room.id === s.roomCode ? 'Inside' : 'Join'
      join.disabled = inRoom || room.players >= room.max
      join.onclick = () => void this.join(room.id)
      li.append(info, join)
      this.roomsEl.append(li)
    }
  }

  private refreshTile() {
    const s = this.session
    const inRoom = s.status === 'hosting' || s.status === 'connected'
    const stateEl = document.getElementById('pvNetState')
    const roomEl = document.getElementById('pvNetRoom')
    const playersEl = document.getElementById('pvNetPlayers')
    const subEl = document.getElementById('onlineSub')
    if (stateEl) stateEl.textContent = inRoom ? (s.isHost ? 'Hosting' : 'In room') : s.serverConnected ? 'Server lobby' : s.status === 'connecting' ? 'Connecting…' : 'Offline'
    if (roomEl) roomEl.textContent = inRoom ? s.roomCode : '—'
    if (playersEl) playersEl.textContent = inRoom ? `${s.roster.length}` : '—'
    if (subEl) subEl.textContent = inRoom ? `Room ${s.roomCode} · ${s.roster.length} playing` : 'Rooms · friends · chat'
  }

  private refresh() {
    this.renderRooms()
    this.renderFriends()
    this.refreshTile()
    const s = this.session
    const inRoom = s.status === 'hosting' || s.status === 'connected'
    const busy = s.status === 'connecting'
    this.btn.classList.toggle('on', inRoom || s.serverConnected)
    this.btn.classList.toggle('busy', busy)
    this.chatBtn.hidden = !inRoom
    const label = this.btn.querySelector('span:last-child')
    if (label) label.textContent = inRoom ? `Online · ${s.roster.length}` : busy ? 'Online…' : s.serverConnected ? 'Online · server' : 'Online'
    this.createBtn.disabled = busy || inRoom || (s.usingServer && !s.serverConnected)
    this.joinBtn.disabled = busy || inRoom || (s.usingServer && !s.serverConnected)
    this.quickBtn.disabled = busy || inRoom || (s.usingServer && !s.serverConnected)
    this.leaveBtn.disabled = !inRoom && !busy
    this.copyBtn.disabled = !inRoom
    this.sendBtn.disabled = !inRoom
    this.chatInput.disabled = !inRoom
    this.serverBtn.textContent = s.usingServer ? 'Disconnect server' : 'Connect server'
    this.serverBtn.disabled = busy && !s.usingServer
    this.hostPublicBtn.disabled = !s.serverConnected || inRoom || busy
    this.refreshRoomsBtn.disabled = !s.serverConnected || busy
    if (document.activeElement !== this.serverInput && s.serverUrl) this.serverInput.value = s.serverUrl
    this.nameInput.value = s.selfName || this.nameInput.value
    this.youEl.textContent = s.selfName
      ? `You are ${s.selfName}${s.selfId ? ` · #${s.selfId.slice(-6)}` : ''}${inRoom ? ` · in ${s.roomCode}` : s.serverConnected ? ' · in the server lobby' : ''} — friends add you by this username.`
      : ''
    if (inRoom && s.roomCode) {
      this.codeInput.value = s.roomCode
      this.inviteEl.textContent = inviteUrl(s.roomCode, s.usingServer ? s.serverUrl : '')
    }
    this.playersEl.innerHTML = ''
    if (!s.roster.length) {
      const li = document.createElement('li')
      li.textContent = inRoom ? 'Just you so far — invite a friend.' : 'Nobody yet. Create a room or hit Quick play.'
      this.playersEl.append(li)
      return
    }
    for (const entry of s.roster) {
      const li = document.createElement('li')
      const swatch = document.createElement('span')
      swatch.className = 'swatch'
      swatch.style.background = '#' + entry.color.toString(16).padStart(6, '0')
      const name = document.createElement('span')
      name.textContent = entry.name
      const tag = document.createElement('span')
      tag.className = 'tag'
      const isSelf = entry.id === s.selfId
      tag.textContent = isSelf ? 'You' : entry.host ? 'Host' : ''
      li.append(swatch, name, tag)
      if (!isSelf && !this.isFriend(entry.name)) {
        const add = document.createElement('button')
        add.className = 'secondary mini'
        add.textContent = '+ Friend'
        add.title = `Add ${entry.name} as friend`
        add.onclick = () => this.addFriend(entry.name)
        li.append(add)
      }
      this.playersEl.append(li)
    }
  }
}

function loadFriends(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FRIENDS_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((n): n is string => typeof n === 'string').map(n => cleanName(n, '')).filter(Boolean).slice(0, 60) : []
  } catch { return [] }
}

function defaultStatus(status: string): string {
  if (status === 'hosting') return 'Room is open.'
  if (status === 'connected') return 'Connected.'
  if (status === 'connecting') return 'Connecting…'
  if (status === 'server') return 'Connected to the public server — pick a room or host one.'
  if (status === 'error') return 'Connection problem — try again.'
  return 'Play together — no sign-up.'
}

export function inviteUrl(code: string, server = ''): string {
  const url = new URL(location.href)
  url.search = ''
  url.hash = ''
  url.searchParams.set('room', code)
  if (server) url.searchParams.set('server', server)
  return url.toString()
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string))
}
