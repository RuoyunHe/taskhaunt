// The TaskHaunt tab's side of the assistant bridge. Once the user allows it, the tab asks the local MCP
// server (127.0.0.1 only) for assistant requests, runs each one against My room, and posts the answer.
// The tab starts every exchange, so nothing can reach the room while TaskHaunt is closed or not paired.
//
// The assistant works with one My room at a time. Each browser profile has its own My room, so each
// sends its own random room id. The server hands requests only to the room the user chose, and a tab
// takes over only after the user agrees to switch from the room it was shown. A tab of another room
// holds a wait open, so the server knows that room is open while the chosen one is closed.
import {assistantTools, CommandError, runCommand} from './assistantCommands'

export interface Pairing { port: number; token: string }
const storageKey = 'taskhaunt:assistant'
const roomKey = 'taskhaunt:assistant-room'
const claimKey = 'taskhaunt:assistant-claim'
const roomPattern = /^[A-Za-z0-9_-]{16,64}$/

/** A pairing code is `<port>.<token>`, as printed by `npm run mcp:pair` or the connection_status tool. */
export function parsePairing(value: string | null | undefined): Pairing | null {
  const match = /^(\d{4,5})\.([A-Za-z0-9_-]{20,128})$/.exec(value ?? '')
  if (!match) return null
  const port = Number(match[1])
  return port >= 1024 && port <= 65535 ? {port, token: match[2]} : null
}
/** Pairing links carry the code in the fragment, which browsers never send to a server. */
export function pairingInLink(hash = location.hash): Pairing | null {
  return parsePairing(new URLSearchParams(hash.replace(/^#/, '')).get('assistant'))
}
export function savedPairing(): Pairing | null {
  try { return parsePairing(localStorage.getItem(storageKey)) } catch { return null }
}
export function savePairing(pairing: Pairing) {
  try { localStorage.setItem(storageKey, pairing.port + '.' + pairing.token) } catch { /* The bridge still runs for this visit. */ }
}
export function forgetPairing() {
  try { localStorage.removeItem(storageKey); localStorage.removeItem(claimKey) } catch { /* Nothing stored. */ }
}
export const samePairing = (a: Pairing | null, b: Pairing | null) => !!a && !!b && a.port === b.port && a.token === b.token

let roomForVisit: string | undefined
/** This browser profile's My room, as the assistant's server knows it: a random id kept with the page's storage. */
export function roomId(): string {
  let saved: string | null = null
  try { saved = localStorage.getItem(roomKey) } catch { /* Use an id for this visit. */ }
  if (saved && roomPattern.test(saved)) return saved
  roomForVisit ??= crypto.randomUUID()
  try { localStorage.setItem(roomKey, roomForVisit) } catch { /* Use an id for this visit. */ }
  return roomForVisit
}
/** The user allowed this room while no room was chosen, so the tab chooses it as soon as the server answers. */
export function claimed(): boolean {
  try { return localStorage.getItem(claimKey) === '1' } catch { return false }
}
export function setClaim(on: boolean) {
  try { if (on) localStorage.setItem(claimKey, '1'); else localStorage.removeItem(claimKey) } catch { /* Kept for this visit only. */ }
}
/** A short name for the browser, shown to the user's other browsers when they are asked to switch. */
export function browserName(agent = navigator.userAgent): string {
  return /Edg\//.test(agent) ? 'Microsoft Edge' : /OPR\//.test(agent) ? 'Opera' : /Firefox\//.test(agent) ? 'Firefox'
    : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : ''
}

/**
 * The oldest bridge this page works with. Protocol 2 added one My room at a time, and protocol 3 added the
 * wait that other rooms' tabs hold open. An older bridge is still running from before TaskHaunt was updated.
 */
export const minimumBridgeProtocol = 3

export type BridgeState = 'connecting' | 'connected' | 'offline' | 'rejected' | 'elsewhere' | 'unchosen' | 'outdated'
export interface ChosenRoom { key: string; browser: string; since: number }
/** Whether the assistant uses this room ('this'), another browser profile's room ('other') or none yet. */
export interface RoomInfo { room: 'this' | 'other' | 'none'; chosen: ChosenRoom | null }
/** Which choice the user agreed to replace: null when no room was chosen. */
export interface Intent { replace: string | null }
export interface BridgeActivity { tool: string; title?: string; planDate?: string; ok: boolean }
interface Command { id: string; tool: string; args?: unknown; delivery?: number }
interface Reply { id: string; ok: boolean; result?: unknown; error?: {code: string; message: string} }

export async function answer(command: Command): Promise<Reply> {
  if (!(assistantTools as readonly string[]).includes(command.tool))
    return {id:command.id, ok:false, error:{code:'invalid', message:`TaskHaunt does not know the tool ${JSON.stringify(command.tool)}.`}}
  try {
    return {id:command.id, ok:true, result:await runCommand(command.tool, command.args ?? {})}
  } catch (error) {
    if (error instanceof CommandError) return {id:command.id, ok:false, error:{code:error.code, message:error.message}}
    return {id:command.id, ok:false, error:{code:'storage', message:'TaskHaunt could not save the change in this browser. My room was left as it was.'}}
  }
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>(resolve => {
  const timer = setTimeout(resolve, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve() }, {once:true})
})
function readInfo(value: unknown): RoomInfo | null {
  const info = value as Partial<RoomInfo> | null
  if (!info || (info.room !== 'this' && info.room !== 'other' && info.room !== 'none')) return null
  const chosen = info.chosen
  return {room:info.room, chosen:chosen && typeof chosen.key === 'string' && typeof chosen.since === 'number'
    ? {key:chosen.key, browser:typeof chosen.browser === 'string' ? chosen.browser : '', since:chosen.since} : null}
}
const endpoint = (pairing: Pairing) => ({
  base:`http://127.0.0.1:${pairing.port}/bridge/`,
  headers:{Authorization:'Bearer ' + pairing.token, 'X-TaskHaunt-Room':roomId()},
})
/** A TaskHaunt bridge older than this page. Every version's hello names itself and its protocol. */
const tooOld = (hello: unknown) => {
  const h = hello as {name?: unknown; protocol?: unknown} | null
  return h?.name === 'taskhaunt-mcp' && !(typeof h.protocol === 'number' && h.protocol >= minimumBridgeProtocol)
}
/**
 * A bridge from before rooms does not accept the room header, so the browser blocks a hello that carries
 * it. This asks again without the header, to tell such a bridge from one that is not running.
 */
async function plainHello(pairing: Pairing, signal?: AbortSignal): Promise<'outdated' | 'rejected' | null> {
  try {
    const response = await fetch(`http://127.0.0.1:${pairing.port}/bridge/hello`, {headers:{Authorization:'Bearer ' + pairing.token}, cache:'no-store', signal})
    if (response.status === 401) return 'rejected'
    return response.ok && tooOld(await response.json()) ? 'outdated' : null
  } catch { return null }
}

/** Asks the server which room it uses. null: the server is not running or did not answer. */
export async function checkRoom(pairing: Pairing, signal?: AbortSignal): Promise<RoomInfo | 'rejected' | 'outdated' | null> {
  const {base, headers} = endpoint(pairing)
  try {
    const response = await fetch(base + 'hello', {headers, cache:'no-store', signal})
    if (response.status === 401) return 'rejected'
    if (!response.ok) return null
    const hello = await response.json()
    return tooOld(hello) ? 'outdated' : readInfo(hello)
  } catch { return signal?.aborted ? null : await plainHello(pairing, signal) }
}
/** Chooses this room, replacing exactly the choice the user saw. Returns the server's answer either way. */
async function bindRoom(pairing: Pairing, replace: string | null, signal: AbortSignal): Promise<RoomInfo | null> {
  const {base, headers} = endpoint(pairing)
  const response = await fetch(base + 'bind', {method:'POST', headers:{...headers, 'Content-Type':'application/json'},
    body:JSON.stringify({browser:browserName(), replace}), signal})
  if (response.status !== 200 && response.status !== 409) throw new Error('bridge ' + response.status)
  return readInfo(await response.json())
}
/** Tells the server the user disconnected, so it stops waiting for this room straight away. */
export function releaseRoom(pairing: Pairing) {
  const {base, headers} = endpoint(pairing)
  void fetch(base + 'release', {method:'POST', headers, cache:'no-store'}).catch(() => { /* The server is not running. */ })
}

/** Runs the bridge until the returned function is called. */
export function runBridge(pairing: Pairing, on: {
  state: (state: BridgeState, info?: RoomInfo) => void
  activity: (activity: BridgeActivity) => void
  /** What the user agreed to, if this tab may choose its room. */
  intent: () => Intent | null
  chose: () => void
}): () => void {
  const controller = new AbortController(), signal = controller.signal
  const {base, headers} = endpoint(pairing)
  void (async () => {
    let delay = 1000, greeted = false
    on.state('connecting')
    while (!signal.aborted) {
      try {
        // A hello confirms the server and the token, and says which room the assistant uses.
        if (!greeted) {
          let hello: Response
          try { hello = await fetch(base + 'hello', {headers, cache:'no-store', signal}) }
          catch (error) {
            if (signal.aborted) throw error
            const plain = await plainHello(pairing, signal)
            if (plain) { on.state(plain); return }
            throw error
          }
          if (hello.status === 401) { on.state('rejected'); return }
          if (!hello.ok) throw new Error('bridge ' + hello.status)
          const body = await hello.json()
          // An older bridge cannot keep the assistant to one room, so it gets no work from this page. The
          // page stops here and keeps one message until the bridge is restarted and the page refreshed.
          if (tooOld(body)) { on.state('outdated'); return }
          let info = readInfo(body)
          if (!info) throw new Error('bridge protocol')
          const intent = on.intent()
          // Choose this room only as the user agreed: when no room is chosen, or to replace the one they saw.
          if (intent && (info.room === 'none' || (info.room === 'other' && info.chosen?.key === intent.replace))) {
            info = await bindRoom(pairing, intent.replace, signal) ?? info
          }
          if (info.room === 'this') on.chose()
          if (info.room !== 'this') {
            on.state(info.room === 'other' ? 'elsewhere' : 'unchosen', info)
            // Wait until the choice changes. While this request is open, the server knows this room is open,
            // so the assistant can tell the user to choose Use this room here. It needs no timer, which
            // browsers slow down in background tabs.
            const waited = await fetch(base + 'wait?seen=' + encodeURIComponent(info.chosen?.key ?? ''), {headers, cache:'no-store', signal})
            if (waited.status === 401) { on.state('rejected'); return }
            if (waited.status !== 200 && waited.status !== 204) throw new Error('bridge ' + waited.status)
            delay = 1000
            continue
          }
          greeted = true
          on.state('connected', info)
          delay = 1000
        }
        // The server holds this request open until a command arrives, or answers 204 after about 25 s.
        const response = await fetch(base + 'next', {headers, cache:'no-store', signal})
        if (response.status === 401) { on.state('rejected'); return }
        // Another room was chosen, or the user disconnected in another tab.
        if (response.status === 409) { greeted = false; continue }
        if (response.status !== 200 && response.status !== 204) throw new Error('bridge ' + response.status)
        delay = 1000
        if (response.status === 204) continue
        const command = await response.json() as Command
        if (typeof command?.id !== 'string' || typeof command.tool !== 'string') continue
        // Confirm before running. The server may have handed the request to another tab of this room.
        const ack = await fetch(base + 'ack', {method:'POST', headers:{...headers, 'Content-Type':'application/json'},
          body:JSON.stringify({id:command.id, delivery:command.delivery}), signal})
        if (ack.status !== 200) continue
        const reply = await answer(command)
        // Report what happened even if the user disconnects meanwhile: the change is already saved.
        await fetch(base + 'result', {method:'POST', headers:{...headers, 'Content-Type':'application/json'}, body:JSON.stringify(reply)})
        const task = (reply.result as {task?: {title?: string; plan_date?: string}} | undefined)?.task
        if (!signal.aborted) on.activity({tool:command.tool, ok:reply.ok, title:task?.title, planDate:task?.plan_date})
      } catch {
        if (signal.aborted) return
        greeted = false
        on.state('offline')
        await wait(delay, signal)
        delay = Math.min(delay * 2, 30_000)
      }
    }
  })()
  return () => controller.abort()
}
