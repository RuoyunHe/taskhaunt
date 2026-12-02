// The loopback bridge between the MCP server and the TaskHaunt tab.
//
// TaskHaunt keeps My room in the browser's IndexedDB, so a tab is the only place that can change it.
// The tab long-polls GET /bridge/next for assistant requests, confirms each one with POST /bridge/ack
// before running it, and posts the answer to /bridge/result. Every request needs the pairing token.
// Requests must name this server as their Host (no DNS rebinding), and browser requests must come from
// a loopback origin or one listed in TASKHAUNT_ORIGINS.
//
// One My room at a time. Each browser profile sends its own random room id. The bridge remembers the
// room the user chose (in roomFile, so restarts keep it) and hands requests only to that room's tabs.
// Another profile can take over only with POST /bridge/bind naming the choice it replaces, which the
// page sends after the user agrees to switch. Disconnecting releases the room with POST /bridge/release.
// Paired tabs of rooms that are not chosen hold GET /bridge/wait open until the choice changes. While one
// is open, the assistant is told that TaskHaunt is open elsewhere and where the user can switch.
//
// Codex and Claude Code may each start their own copy of this server. The first one to bind the port
// is the hub. A later copy relays its requests to the hub through POST /bridge/call, and takes over the
// port if the hub goes away.
import http from 'node:http'
import {randomUUID, timingSafeEqual} from 'node:crypto'
import {mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs'
import {dirname} from 'node:path'

export class BridgeError extends Error {
  constructor(code, message) { super(message); this.code = code }
}

const loopbackOrigin = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/
export function originAllowed(origin, extra = []) {
  return loopbackOrigin.test(origin) || extra.includes(origin)
}
const roomPattern = /^[A-Za-z0-9_-]{16,64}$/
const roomHeader = 'x-taskhaunt-room'
const browserLabel = value => String(value ?? '').replace(/[^\p{L}\p{N} .()-]/gu, '').trim().slice(0, 40)

function readJson(req, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > limit) { reject(new BridgeError('too-large', 'Request body is too large.')); req.destroy() } else chunks.push(chunk)
    })
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')) }
      catch { reject(new BridgeError('invalid', 'Request body is not JSON.')) }
    })
    req.on('error', reject)
  })
}

export function createBridge({port, token, origins = [], pairingLink = '', roomFile = null,
  pollMs = 25_000, connectWaitMs = 3_000, ackMs = 3_000, resultMs = 20_000, otherMs = 12_000, log = () => {}}) {
  const secret = Buffer.from(token)
  const queue = []          // requests waiting for a tab of the chosen room
  const polls = new Set()   // open long-polls from the chosen room's tabs: {res, room, timer}
  const watchers = new Set() // paired tabs of other rooms, waiting for the choice to change: {res, room, timer}
  const pending = new Map() // request id -> {command, resolve, reject, timer, room, delivery, acked}
  let chosen = null         // {room, key, browser, since}: the one My room the assistant uses
  let lastPoll = 0          // when a tab of the chosen room last asked for work
  let otherSeen = 0         // when a tab of another room was last between two waits
  let released = false      // the user disconnected the last chosen room
  let server = null, mode = 'idle', blocked = ''

  const link = pairingLink ? ` (this link opens it: ${pairingLink})` : ''
  const errors = {
    unpaired: () => new BridgeError('not-connected', 'TaskHaunt is not connected to a My room yet. Ask the user to open TaskHaunt in their browser'
      + (pairingLink ? ` with this link and allow assistant access: ${pairingLink}` : ' and allow assistant access') + '. Then try again.'),
    closed: () => new BridgeError('not-connected', 'TaskHaunt is not connected: the My room the user chose is not open. Ask the user to open TaskHaunt in that browser'
      + link + ', then try again.'
      + (otherRoomOpen() ? ' TaskHaunt is open in another browser or browser profile, but requests only go to the room the user chose. The user can choose Use this room there to switch.' : '')),
    released: () => new BridgeError('not-connected', 'TaskHaunt is not connected: the user disconnected the assistant. Nothing was changed. If the user wants to continue, ask them to allow access again' + link + '.'),
    switched: () => new BridgeError('room-changed', 'The user switched the assistant to a different My room before this request ran, so nothing was changed. Call list_tasks to see the tasks in the room now chosen.'),
    timeout: () => new BridgeError('timeout', 'TaskHaunt did not answer in time. The change may or may not have been saved; call list_tasks to check.'),
  }

  function loadChoice() {
    if (!roomFile) return
    try {
      const saved = JSON.parse(readFileSync(roomFile, 'utf8'))
      chosen = saved && roomPattern.test(saved.room ?? '') && typeof saved.key === 'string' && Number.isFinite(saved.since)
        ? {room: saved.room, key: saved.key, browser: browserLabel(saved.browser), since: saved.since} : null
      released = !chosen && saved?.released === true
    } catch { chosen = null; released = false }
  }
  function saveChoice() {
    if (!roomFile) return
    try {
      mkdirSync(dirname(roomFile), {recursive: true, mode: 0o700})
      const draft = `${roomFile}.${process.pid}.tmp`
      writeFileSync(draft, JSON.stringify(chosen ?? {room: null, released}) + '\n', {mode: 0o600})
      renameSync(draft, roomFile)
    } catch (error) { log(`TaskHaunt could not remember the chosen room: ${error.message}`) }
  }
  /** What a tab of `room` is told about the choice. The chosen room's id is never shown to other rooms. */
  function roomState(room) {
    if (!chosen) return {room: 'none', chosen: null}
    if (chosen.room === room) return {room: 'this', chosen: {key: chosen.key, browser: chosen.browser, since: chosen.since}}
    return {room: 'other', chosen: {key: chosen.key, browser: chosen.browser, since: chosen.since}}
  }
  const tabConnected = () => !!chosen && ([...polls].some(p => p.room === chosen.room) || Date.now() - lastPoll < pollMs + 5_000)
  // A paired tab of another room is open while it holds a wait. otherMs only covers the moment between two waits.
  const otherWaiting = () => [...watchers].some(w => w.room !== chosen?.room)
  function otherRoomOpen() { return otherWaiting() || Date.now() - otherSeen < otherMs }

  function authorized(req) {
    const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.headers.authorization ?? '')
    if (!match) return false
    const given = Buffer.from(match[1])
    return given.length === secret.length && timingSafeEqual(given, secret)
  }
  function send(res, status, body) {
    if (res.writableEnded) return
    res.statusCode = status
    res.setHeader('Cache-Control', 'no-store')
    if (body === undefined) return void res.end()
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(body))
  }
  function fail(id, error) {
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    clearTimeout(entry.timer)
    const i = queue.indexOf(entry)
    if (i >= 0) queue.splice(i, 1)
    entry.reject(error)
  }
  function takePoll(room) {
    for (const open of polls) {
      if (open.room !== room) continue
      polls.delete(open)
      clearTimeout(open.timer)
      return open
    }
    return null
  }
  // Hands a request to an open poll. The tab must confirm it within ackMs before it runs it. A tab that
  // was closing or disconnecting never confirms, and the request goes to the next poll instead, so a
  // request can never be lost in a dropped connection, and never runs twice.
  function deliver(entry, open) {
    clearTimeout(entry.timer)
    lastPoll = Date.now()
    entry.room = open.room
    entry.delivery += 1
    entry.acked = false
    send(open.res, 200, {...entry.command, delivery: entry.delivery})
    entry.timer = setTimeout(() => {
      if (pending.get(entry.command.id) !== entry || entry.acked) return
      entry.room = null
      // The tab is gone or going. Wait only briefly for it (or another of its tabs) to come back.
      if (![...polls].some(p => p.room === chosen?.room)) lastPoll = 0
      enqueue(entry, connectWaitMs)
    }, ackMs)
  }
  const noRoom = () => released ? errors.released() : errors.unpaired()
  function enqueue(entry, wait) {
    if (!chosen) return fail(entry.command.id, noRoom())
    const open = takePoll(chosen.room)
    if (open) return deliver(entry, open)
    queue.push(entry)
    entry.timer = setTimeout(() => fail(entry.command.id, errors.closed()), wait)
  }
  function dispatch(tool, args) {
    return new Promise((resolve, reject) => {
      if (!chosen) return reject(noRoom())
      const entry = {command: {id: randomUUID(), tool, args: args ?? {}}, resolve, reject, timer: null, room: null, delivery: 0, acked: false}
      pending.set(entry.command.id, entry)
      // A tab between two polls picks the request up within a moment. Without one, fail fast.
      enqueue(entry, tabConnected() ? resultMs : connectWaitMs)
    })
  }
  function poll(res, room) {
    if (chosen?.room !== room) {
      otherSeen = Date.now()
      return send(res, 409, roomState(room))
    }
    lastPoll = Date.now()
    const open = {res, room, timer: null}
    const next = queue.shift()
    if (next) return deliver(next, open)
    open.timer = setTimeout(() => { polls.delete(open); lastPoll = Date.now(); send(res, 204) }, pollMs)
    polls.add(open)
    res.on('close', () => {
      polls.delete(open)
      clearTimeout(open.timer)
      // The tab dropped the poll (closed, reloaded or disconnected), so do not wait for it.
      if (!res.writableEnded && ![...polls].some(p => p.room === chosen?.room)) lastPoll = 0
    })
  }
  // A tab whose room is not chosen waits here until the choice changes, or answers 204 after pollMs and asks again.
  function watch(res, room, seen) {
    // Answer at once if this room is chosen, or if the choice changed since the tab last looked.
    if (chosen?.room === room || (chosen?.key ?? '') !== seen) return send(res, 200, roomState(room))
    const open = {res, room, timer: null}
    open.timer = setTimeout(() => { watchers.delete(open); otherSeen = Date.now(); send(res, 204) }, pollMs)
    watchers.add(open)
    res.on('close', () => {
      watchers.delete(open)
      clearTimeout(open.timer)
      // The tab closed or disconnected. Stop saying it is open, unless another room's tab still waits.
      if (!res.writableEnded && !otherWaiting()) otherSeen = 0
    })
  }
  /** Tells every waiting tab that the choice changed, so each asks again which room is chosen. */
  function notifyWatchers() {
    if (otherWaiting()) otherSeen = Date.now()
    for (const open of [...watchers]) { watchers.delete(open); clearTimeout(open.timer); send(open.res, 200, roomState(open.room)) }
  }
  /** Ends what belonged to the previous choice: other rooms' polls, and requests that have not started. */
  function settleChoice(error) {
    for (const open of [...polls]) {
      if (open.room === chosen?.room) continue
      polls.delete(open)
      clearTimeout(open.timer)
      send(open.res, 409, roomState(open.room))
    }
    for (const entry of [...pending.values()]) if (!entry.acked) fail(entry.command.id, error())
  }
  function bind(room, body) {
    const current = chosen?.key ?? null
    if (chosen?.room === room) return roomState(room)
    // The page names the choice it was shown. If the choice changed meanwhile, the user is asked again.
    if ((typeof body.replace === 'string' ? body.replace : null) !== current) return null
    const switching = !!chosen
    chosen = {room, key: randomUUID(), browser: browserLabel(body.browser), since: Date.now()}
    released = false
    saveChoice()
    lastPoll = Date.now()
    settleChoice(errors.switched)
    notifyWatchers()
    log(switching ? 'TaskHaunt switched the assistant to another My room.' : 'TaskHaunt connected the assistant to a My room.')
    return roomState(room)
  }
  function release(room) {
    if (chosen?.room !== room) return
    chosen = null
    released = true
    saveChoice()
    lastPoll = 0
    for (const open of [...polls]) { polls.delete(open); clearTimeout(open.timer); send(open.res, 409, roomState(open.room)) }
    // A request the tab already confirmed is running there, and its answer still arrives.
    for (const entry of [...pending.values()]) if (!entry.acked) fail(entry.command.id, errors.released())
    notifyWatchers()
    log('TaskHaunt disconnected the assistant from My room.')
  }

  async function handle(req, res) {
    const host = req.headers.host
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return send(res, 403, {error: 'host'})
    const origin = req.headers.origin
    if (origin !== undefined) {
      if (!originAllowed(origin, origins)) return send(res, 403, {error: 'origin'})
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-TaskHaunt-Room')
      res.setHeader('Access-Control-Max-Age', '600')
      if (req.headers['access-control-request-private-network'] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true')
      return send(res, 204)
    }
    if (!authorized(req)) return send(res, 401, {error: 'token'})
    const url = new URL(req.url ?? '/', 'http://127.0.0.1'), path = url.pathname
    const room = req.headers[roomHeader]
    const tabRoute = ['/bridge/next', '/bridge/wait', '/bridge/ack', '/bridge/result', '/bridge/bind', '/bridge/release'].includes(path)
    if (tabRoute && (typeof room !== 'string' || !roomPattern.test(room))) return send(res, 400, {error: 'room'})
    try {
      if (req.method === 'GET' && path === '/bridge/hello') {
        const hello = {name: 'taskhaunt-mcp', protocol: 3}
        return send(res, 200, typeof room === 'string' && roomPattern.test(room) ? {...hello, ...roomState(room)} : hello)
      }
      if (req.method === 'GET' && path === '/bridge/status') return send(res, 200, hubStatus())
      if (req.method === 'GET' && path === '/bridge/next') return poll(res, room)
      if (req.method === 'GET' && path === '/bridge/wait') return watch(res, room, url.searchParams.get('seen') ?? '')
      if (req.method === 'POST' && path === '/bridge/ack') {
        const {id, delivery} = await readJson(req)
        const entry = pending.get(id)
        if (!entry || entry.acked || entry.room !== room || entry.delivery !== delivery || chosen?.room !== room) return send(res, 409, {run: false})
        entry.acked = true
        clearTimeout(entry.timer)
        entry.timer = setTimeout(() => fail(id, errors.timeout()), resultMs)
        return send(res, 200, {run: true})
      }
      if (req.method === 'POST' && path === '/bridge/result') {
        const {id, ok, result, error} = await readJson(req)
        const entry = pending.get(id)
        if (entry && entry.acked && entry.room === room) {
          pending.delete(id)
          clearTimeout(entry.timer)
          if (ok) entry.resolve(result ?? {})
          else entry.reject(new BridgeError(error?.code ?? 'error', error?.message ?? 'TaskHaunt could not complete the request.'))
        }
        return send(res, 204)
      }
      if (req.method === 'POST' && path === '/bridge/bind') {
        const state = bind(room, await readJson(req))
        return state ? send(res, 200, state) : send(res, 409, {error: 'changed', ...roomState(room)})
      }
      if (req.method === 'POST' && path === '/bridge/release') { release(room); return send(res, 204) }
      // Another copy of this server relays here. Browsers may not use this route.
      if (req.method === 'POST' && path === '/bridge/call') {
        if (origin !== undefined) return send(res, 403, {error: 'origin'})
        const {tool, args} = await readJson(req)
        try { return send(res, 200, {ok: true, result: await dispatch(tool, args)}) }
        catch (error) { return send(res, 200, {ok: false, error: {code: error.code ?? 'error', message: error.message}}) }
      }
      return send(res, 404, {error: 'not-found'})
    } catch (error) {
      return send(res, 400, {error: error.code ?? 'invalid'})
    }
  }

  function hubStatus() {
    return {connected: tabConnected(), room_chosen: !!chosen, other_room_open: otherRoomOpen(),
      ...(chosen ? {chosen: {browser: chosen.browser, since: chosen.since}} : {})}
  }
  async function hubAnswers() {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers: {Authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(2_000)})
      return response.ok && (await response.json()).name === 'taskhaunt-mcp'
    } catch { return false }
  }
  // Becomes the hub if the port is free, a relay if another TaskHaunt server holds it.
  async function start() {
    if (mode === 'hub') return mode
    const candidate = http.createServer((req, res) => void handle(req, res))
    candidate.requestTimeout = 0
    candidate.headersTimeout = 10_000
    const bound = await new Promise(resolve => {
      candidate.once('error', error => resolve(error))
      candidate.listen(port, '127.0.0.1', () => resolve(true))
    })
    if (bound === true) {
      server = candidate; mode = 'hub'; blocked = ''
      loadChoice()
      log(`TaskHaunt bridge listening on 127.0.0.1:${port}`)
    } else if (bound?.code === 'EADDRINUSE' && await hubAnswers()) {
      mode = 'relay'; blocked = ''
      log(`TaskHaunt bridge relaying to the server already on 127.0.0.1:${port}`)
    } else {
      mode = 'blocked'
      blocked = bound?.code === 'EADDRINUSE'
        ? `Port ${port} is used by another program. Set TASKHAUNT_BRIDGE_PORT to a free port in the MCP server settings and pair TaskHaunt again.`
        : `The TaskHaunt bridge could not start on 127.0.0.1:${port} (${bound?.code ?? bound}).`
      log(blocked)
    }
    return mode
  }
  async function relay(path, init) {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {...init, headers: {...init?.headers, Authorization: 'Bearer ' + token}})
    if (!response.ok) throw new BridgeError('relay', `The TaskHaunt server on port ${port} refused the request (${response.status}).`)
    return response.json()
  }
  return {
    start,
    get mode() { return mode },
    /** Sends one request to a tab of the chosen My room and resolves with its answer. */
    async request(tool, args, retry = true) {
      if (mode !== 'hub' && mode !== 'relay') await start()
      if (mode === 'hub') return dispatch(tool, args)
      if (mode === 'relay') {
        try {
          const reply = await relay('/bridge/call', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({tool, args})})
          if (reply.ok) return reply.result
          throw new BridgeError(reply.error?.code ?? 'error', reply.error?.message ?? 'TaskHaunt could not complete the request.')
        } catch (error) {
          if (error instanceof BridgeError || !retry) throw error instanceof BridgeError ? error
            : new BridgeError('relay', `The TaskHaunt server on port ${port} stopped answering.`)
          // The hub went away. Take the port over, or relay to whoever did, and try once more.
          mode = 'idle'
          return this.request(tool, args, false)
        }
      }
      throw new BridgeError('blocked', blocked)
    },
    async status(retry = true) {
      if (mode !== 'hub' && mode !== 'relay') await start()
      if (mode === 'hub') return {...hubStatus(), mode}
      if (mode === 'relay') {
        try {
          const hub = await relay('/bridge/status')
          return {connected: hub.connected === true, room_chosen: hub.room_chosen === true, other_room_open: hub.other_room_open === true,
            ...(hub.chosen ? {chosen: hub.chosen} : {}), mode}
        } catch {
          mode = 'idle'
          return retry ? this.status(false) : {connected: false, room_chosen: false, other_room_open: false, mode, problem: `The TaskHaunt server on port ${port} stopped answering.`}
        }
      }
      return {connected: false, room_chosen: false, other_room_open: false, mode, problem: blocked}
    },
    async close() {
      for (const open of [...polls, ...watchers]) { clearTimeout(open.timer); send(open.res, 204) }
      polls.clear()
      watchers.clear()
      for (const id of [...pending.keys()]) fail(id, new BridgeError('closed', 'The TaskHaunt MCP server is shutting down.'))
      queue.length = 0
      if (server) {
        const closing = server
        server = null
        await new Promise(resolve => { closing.close(() => resolve()); closing.closeAllConnections?.() })
      }
      mode = 'idle'
    },
  }
}
