// Protocol test for server/server.mjs with two raw WebSocket clients + the
// HTTP health endpoint. Starts its own server on a free port, exercises
// hello → list → create listed room → join → state/chat relay → leave,
// then shuts everything down. Exit code 0 = pass.
import { spawn } from 'child_process'
import { createServer } from 'http'

const wait = ms => new Promise(r => setTimeout(r, ms))
const freePort = async start => {
  for (let p = start; p < start + 60; p++) {
    const ok = await new Promise(res => {
      const s = createServer()
      s.once('error', () => res(false))
      s.listen(p, '127.0.0.1', () => s.close(() => res(true)))
    })
    if (ok) return p
  }
  throw new Error('no free port')
}

const PORT = await freePort(5419)
const srv = spawn(process.execPath, ['server.mjs'], {
  cwd: new URL('../server/', import.meta.url).pathname.replace(/^\//, ''),
  env: { ...process.env, PORT: String(PORT) },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let srvLog = ''
srv.stdout.on('data', d => { srvLog += d })
srv.stderr.on('data', d => { srvLog += d })

const client = name => new Promise((resolve, reject) => {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`)
  const inbox = []
  const waiters = []
  ws.onmessage = e => {
    const m = JSON.parse(String(e.data))
    const i = waiters.findIndex(w => w.pred(m))
    if (i >= 0) waiters.splice(i, 1)[0].res(m)
    else inbox.push(m)
  }
  ws.onerror = () => reject(new Error(name + ' ws error'))
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'hello', name }))
    resolve({
      ws, inbox,
      send: o => ws.send(JSON.stringify(o)),
      waitFor: (pred, label, ms = 8000) => new Promise((res, rej) => {
        const i = inbox.findIndex(pred)
        if (i >= 0) return res(inbox.splice(i, 1)[0])
        const t = setTimeout(() => rej(new Error(name + ' timeout waiting for ' + label)), ms)
        waiters.push({ pred, res: m => { clearTimeout(t); res(m) } })
      }),
    })
  }
})

let failed = false
const check = (label, ok, extra = '') => {
  console.log((ok ? 'ok  ' : 'FAIL') + ' ' + label + (extra ? ' — ' + extra : ''))
  if (!ok) failed = true
}

try {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/health`, { signal: AbortSignal.timeout(1000) })
      if (r.ok) break
    } catch { /* not up yet */ }
    await wait(250)
  }
  const health = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json()
  check('health endpoint', health.ok === true && health.service === 'ember-shores-net-server')

  const amy = await client('Amy')
  const bob = await client('Bob')
  const amyHello = await amy.waitFor(m => m.type === 'hello-ok', 'hello-ok')
  await bob.waitFor(m => m.type === 'hello-ok', 'hello-ok')
  check('hello-ok ids', !!amyHello.id)

  amy.send({ type: 'create', listed: true, roomName: 'Friday cruise', kind: 'cruise', max: 4 })
  const joined = await amy.waitFor(m => m.type === 'joined', 'joined')
  check('listed room created', joined.listed === true && !!joined.roomId, joined.roomId)
  check('creator in roster', joined.roster?.some(r => r.name === 'Amy'))

  bob.send({ type: 'rooms' })
  const list = await bob.waitFor(m => m.type === 'rooms' && m.rooms.length === 1, 'rooms list')
  check('room listed for others', list.rooms[0].name === 'Friday cruise' && list.rooms[0].players === 1, JSON.stringify(list.rooms[0]))
  check('room kind/max listed', list.rooms[0].kind === 'cruise' && list.rooms[0].max === 4, JSON.stringify(list.rooms[0]))

  bob.send({ type: 'join', roomId: joined.roomId })
  const bobJoined = await bob.waitFor(m => m.type === 'joined', 'bob joined')
  check('join works', bobJoined.roster.length === 2)
  const amyRoster = await amy.waitFor(m => m.type === 'roster' && m.roster.length === 2, 'amy roster update')
  check('host sees guest in roster', amyRoster.roster.some(r => r.name === 'Bob'))

  const snap = { v: 1, mode: 'car', kind: 'evsedan', x: 10, y: 0, z: -20, h: 0, vx: 0, vy: 0, vz: -5, speed: 5, stride: 0 }
  bob.send({ type: 'state', snap })
  const relayed = await amy.waitFor(m => m.type === 'state', 'state relay')
  check('state relayed with sender identity', relayed.name === 'Bob' && relayed.snap.x === 10 && relayed.snap.kind === 'evsedan')

  bob.send({ type: 'chat', text: 'hello from bob' })
  const chat = await amy.waitFor(m => m.type === 'chat', 'chat relay')
  check('chat relayed', chat.text === 'hello from bob' && chat.name === 'Bob')

  // Friends presence: Amy watches Bob, Bob watches Amy.
  amy.send({ type: 'friends', names: ['Bob', 'NobodyHere'] })
  const amyPresence = await amy.waitFor(m => m.type === 'presence' && m.friends.some(f => f.name === 'Bob' && f.online && f.roomId === joined.roomId), 'amy presence')
  check('presence: friend online in my room', amyPresence.friends.some(f => f.name === 'Bob' && f.roomName === 'Friday cruise'))
  check('presence: unknown friend offline', amyPresence.friends.some(f => f.name === 'NobodyHere' && !f.online))
  bob.send({ type: 'friends', names: ['Amy'] })
  const bobPresence = await bob.waitFor(m => m.type === 'presence' && m.friends.some(f => f.name === 'Amy' && f.online), 'bob presence')
  check('presence: mutual watch works', bobPresence.friends.length === 1)

  // Late joiner gets the last known positions immediately.
  const cid = await client('Cid')
  await cid.waitFor(m => m.type === 'hello-ok', 'cid hello')
  cid.send({ type: 'join', roomId: joined.roomId })
  await cid.waitFor(m => m.type === 'joined', 'cid joined')
  const lateState = await cid.waitFor(m => m.type === 'state', 'late state', 3000).catch(() => null)
  check('late joiner receives existing positions', !!lateState && lateState.name === 'Bob')

  bob.ws.close()
  const afterDrop = await amy.waitFor(m => m.type === 'roster' && m.roster.length === 2 && !m.roster.some(r => r.name === 'Bob'), 'roster after drop', 6000).catch(() => null)
  check('disconnect removes from roster', !!afterDrop)
  const bobGonePresence = await amy.waitFor(m => m.type === 'presence' && m.friends.some(f => f.name === 'Bob' && !f.online), 'bob offline presence', 6000).catch(() => null)
  check('presence: friend shows offline after disconnect', !!bobGonePresence)

  cid.send({ type: 'leave' })
  await cid.waitFor(m => m.type === 'left', 'left ack')
  const final = await amy.waitFor(m => m.type === 'roster' && m.roster.length === 1, 'roster after leave', 6000).catch(() => null)
  check('leave shrinks roster, room survives for host', !!final)

  cid.ws.close(); amy.ws.close()
} catch (e) {
  check('protocol run', false, e.message + ' server log: ' + srvLog.slice(0, 300))
} finally {
  srv.kill()
  await wait(300)
}
console.log(failed ? 'NET-SERVER-TEST FAILED' : 'NET-SERVER-TEST PASSED')
process.exit(failed ? 1 : 0)
