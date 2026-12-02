// Settings for the TaskHaunt MCP server, from environment variables with safe defaults.
import {randomBytes} from 'node:crypto'
import {chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

export const defaultPort = 47821
const tokenPattern = /^[A-Za-z0-9_-]{20,128}$/

/**
 * The pairing token proves to the bridge that a request comes from the TaskHaunt tab the user paired.
 * It is created once, readable only by the current user, and reused so a paired tab reconnects after
 * the assistant restarts.
 */
export function readOrCreateToken(dir) {
  const file = join(dir, 'bridge-token')
  if (existsSync(file)) {
    const saved = readFileSync(file, 'utf8').trim()
    if (tokenPattern.test(saved)) return saved
  }
  mkdirSync(dir, {recursive: true, mode: 0o700})
  const token = randomBytes(32).toString('base64url')
  writeFileSync(file, token + '\n', {mode: 0o600})
  try { chmodSync(file, 0o600) } catch { /* Windows keeps per-user profile permissions. */ }
  return token
}

export function readConfig(env = process.env) {
  const port = env.TASKHAUNT_BRIDGE_PORT === undefined ? defaultPort : Number(env.TASKHAUNT_BRIDGE_PORT)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('TASKHAUNT_BRIDGE_PORT must be a port from 1024 to 65535.')
  const appUrl = new URL(env.TASKHAUNT_URL ?? 'http://127.0.0.1:5173/')
  appUrl.hash = ''
  const home = env.TASKHAUNT_HOME ?? join(homedir(), '.taskhaunt')
  const token = env.TASKHAUNT_BRIDGE_TOKEN ?? readOrCreateToken(home)
  if (!tokenPattern.test(token)) throw new Error('TASKHAUNT_BRIDGE_TOKEN must be 20 to 128 letters, digits, - or _.')
  // Loopback origins are always allowed. TASKHAUNT_URL's origin and TASKHAUNT_ORIGINS add others.
  const origins = [appUrl.origin, ...(env.TASKHAUNT_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean)]
  // The My room the user chose for this port, shared by every copy of the server and kept across restarts.
  const roomFile = join(home, `room-${port}.json`)
  return {port, token, home, roomFile, appUrl: appUrl.href, origins, pairingLink: `${appUrl.href}#assistant=${port}.${token}`}
}
