import {createServer, type IncomingMessage} from 'node:http'

// Stand-ins for TaskHaunt bridges older than this page, as an assistant still running an old copy of
// mcp/server.mjs would serve them. They copy the old behaviour of the routes a page uses. No assistant
// sends them requests, so nothing is ever queued for a tab.
//   Protocol 1: no rooms. CORS allows only Authorization and Content-Type, so a browser blocks any
//               request that carries the X-TaskHaunt-Room header. /bridge/next hands work to any tab.
//   Protocol 2: one My room at a time, with bind, ack, result and release, but no /bridge/wait (404).
export type OldProtocol = 1 | 2
export type OldRoom = 'this' | 'other' | 'none'

const drain = (req: IncomingMessage) => new Promise<void>(resolve => { req.resume(); req.on('end', () => resolve()) })

export async function startOldBridge({port, token, protocol, room: initial = 'none'}: {port: number; token: string; protocol: OldProtocol; room?: OldRoom}) {
  /** Every request the bridge received, as `METHOD /path`, including CORS preflights. */
  const requests: string[] = []
  let room: OldRoom = initial
  const allowHeaders = protocol === 1 ? 'Authorization, Content-Type' : 'Authorization, Content-Type, X-TaskHaunt-Room'
  const state = () => ({room, chosen: room === 'none' ? null : {key: room === 'this' ? 'old-choice-here' : 'old-choice-elsewhere', browser: 'Chrome', since: Date.now() - 60_000}})
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
    requests.push(`${req.method} ${path}`)
    const send = (status: number, body?: unknown) => {
      if (res.writableEnded) return
      res.statusCode = status
      res.setHeader('Cache-Control', 'no-store')
      if (body === undefined) return void res.end()
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(body))
    }
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) return send(403, {error: 'host'})
    const origin = req.headers.origin
    if (origin !== undefined) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin') }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST')
      res.setHeader('Access-Control-Allow-Headers', allowHeaders)
      res.setHeader('Access-Control-Max-Age', '600')
      return send(204)
    }
    if (req.headers.authorization !== 'Bearer ' + token) return send(401, {error: 'token'})
    const hasRoom = typeof req.headers['x-taskhaunt-room'] === 'string'
    if (req.method === 'GET' && path === '/bridge/hello') {
      const hello = {name: 'taskhaunt-mcp', protocol}
      return send(200, protocol === 2 && hasRoom ? {...hello, ...state()} : hello)
    }
    if (protocol === 2 && path !== '/bridge/status' && !hasRoom) return send(400, {error: 'room'})
    if (req.method === 'GET' && path === '/bridge/next') {
      if (protocol === 2 && room !== 'this') return send(409, state())
      // Held open like the real long-poll. Nothing is queued, so it ends with 204.
      const timer = setTimeout(() => send(204), 25_000)
      res.on('close', () => clearTimeout(timer))
      return
    }
    if (req.method === 'POST' && path === '/bridge/result') { await drain(req); return send(204) }
    if (protocol === 2 && req.method === 'POST') {
      await drain(req)
      if (path === '/bridge/bind') { room = 'this'; return send(200, state()) }
      if (path === '/bridge/release') { if (room === 'this') room = 'none'; return send(204) }
      if (path === '/bridge/ack') return send(409, {run: false})
    }
    return send(404, {error: 'not-found'})
  })
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve) })
  return {
    requests,
    setRoom(next: OldRoom) { room = next },
    close: () => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections() }),
  }
}
