import 'fake-indexeddb/auto'
import {afterEach, describe, expect, it} from 'vitest'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {createServer, request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/client'
import {getDefaultEnvironment, StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {RoomStore} from '../src/storage'
import {CommandError, runCommand} from '../src/assistantCommands'

const token = 'test-token-' + 'a'.repeat(24)
const appOrigin = 'http://127.0.0.1:5999'
const auth = {Authorization: 'Bearer ' + token}
const roomA = 'profile-a-' + 'a'.repeat(16), roomB = 'profile-b-' + 'b'.repeat(16)
const cleanups: (() => Promise<unknown> | void)[] = []
afterEach(async () => { for (const clean of cleanups.splice(0).reverse()) await clean() })
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = (probe.address() as {port: number}).port
  await new Promise(resolve => probe.close(resolve))
  return port
}
/** A throwaway TASKHAUNT_HOME, shared by every server in one test as ~/.taskhaunt would be. */
function home() {
  const dir = mkdtempSync(join(tmpdir(), 'taskhaunt-mcp-'))
  cleanups.push(() => rmSync(dir, {recursive: true, force: true}))
  return dir
}
async function startServer(port: number, dir: string, name = 'taskhaunt-test') {
  const transport = new StdioClientTransport({command: process.execPath, args: ['mcp/server.mjs'], stderr: 'pipe',
    env: {...getDefaultEnvironment(), TASKHAUNT_BRIDGE_PORT: String(port), TASKHAUNT_BRIDGE_TOKEN: token, TASKHAUNT_URL: appOrigin + '/', TASKHAUNT_HOME: dir}})
  const client = new Client({name, version: '1.0.0'})
  await client.connect(transport)
  cleanups.push(() => client.close())
  return client
}
async function room(seed: string[] = []) {
  const db = new RoomStore('TaskHaunt-mcp-' + Math.random())
  cleanups.push(() => db.delete())
  for (const title of seed) await runCommand('create_task', {title}, db)
  return db
}
const titles = async (db: RoomStore) => (await db.load('personal')).tasks.map(t => t.title).sort()
// Stands in for a TaskHaunt tab of one browser profile, following the same steps as runBridge: say hello
// with its room id; while another room is chosen, hold /bridge/wait open; otherwise poll, confirm each
// request, and answer with the real command runner.
function startTab(port: number, db: RoomStore, id: string) {
  const controller = new AbortController(), signal = controller.signal
  const headers = {...auth, Origin: appOrigin, 'X-TaskHaunt-Room': id}
  const tab = {ran: 0, waited: 0, stop: () => controller.abort()}
  void (async () => {
    let greeted = false
    while (!signal.aborted) {
      try {
        if (!greeted) {
          const info = await (await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers, signal})).json() as {room: string; chosen: {key: string} | null}
          if (info.room !== 'this') {
            tab.waited++
            await (await fetch(`http://127.0.0.1:${port}/bridge/wait?seen=${info.chosen?.key ?? ''}`, {headers, signal})).text()
            continue
          }
          greeted = true
        }
        const next = await fetch(`http://127.0.0.1:${port}/bridge/next`, {headers, signal})
        if (next.status === 409) { await next.text(); greeted = false; continue }
        if (next.status !== 200) continue
        const command = await next.json() as {id: string; tool: string; args: object; delivery: number}
        const ack = await fetch(`http://127.0.0.1:${port}/bridge/ack`, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
          body: JSON.stringify({id: command.id, delivery: command.delivery}), signal: controller.signal})
        if (ack.status !== 200) continue
        tab.ran++
        let reply: object
        try { reply = {id: command.id, ok: true, result: await runCommand(command.tool, command.args, db)} }
        catch (error) { reply = {id: command.id, ok: false, error: {code: error instanceof CommandError ? error.code : 'storage', message: (error as Error).message}} }
        await fetch(`http://127.0.0.1:${port}/bridge/result`, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(reply), signal: controller.signal})
      } catch { greeted = false; await sleep(50) }
    }
  })()
  cleanups.push(() => controller.abort())
  return tab
}
const tabHeaders = (id: string) => ({...auth, Origin: appOrigin, 'X-TaskHaunt-Room': id, 'Content-Type': 'application/json'})
async function hello(port: number, id: string) {
  return await (await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers: tabHeaders(id)})).json() as {room: string; chosen: {key: string} | null}
}
async function bind(port: number, id: string, replace: string | null) {
  const response = await fetch(`http://127.0.0.1:${port}/bridge/bind`, {method: 'POST', headers: tabHeaders(id), body: JSON.stringify({browser: 'Chrome', replace})})
  return {status: response.status, body: await response.json() as {room: string; chosen: {key: string} | null}}
}
const release = (port: number, id: string) => fetch(`http://127.0.0.1:${port}/bridge/release`, {method: 'POST', headers: tabHeaders(id)})
type Result = {isError?: boolean; content: {type: string; text: string}[]; structuredContent?: Record<string, any>}
const call = async (client: Client, name: string, args: object = {}) => await client.callTool({name, arguments: args as Record<string, unknown>}) as Result
const listed = async (client: Client) => {
  const result = await call(client, 'list_tasks')
  expect(result.isError, result.content[0].text).toBeFalsy()
  return result.structuredContent!.tasks.map((t: {title: string}) => t.title).sort()
}
function raw(port: number, path: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({host: '127.0.0.1', port, path, headers}, res => { res.resume(); resolve(res.statusCode!) })
    req.on('error', reject)
    req.end()
  })
}

describe('the TaskHaunt MCP server', () => {
  it('offers six tools and says how to connect before a tab is paired', async () => {
    const port = await freePort()
    const client = await startServer(port, home())
    const {tools} = await client.listTools()
    expect(tools.map(t => t.name).sort()).toEqual(['complete_task', 'connection_status', 'create_task', 'edit_task', 'list_tasks', 'reschedule_task'])
    expect(tools.find(t => t.name === 'list_tasks')!.annotations).toMatchObject({readOnlyHint: true})
    expect(tools.find(t => t.name === 'complete_task')!.annotations).toMatchObject({readOnlyHint: false, destructiveHint: false})
    expect(client.getInstructions()).toContain('one My room at a time')
    const status = await call(client, 'connection_status')
    expect(status.structuredContent).toMatchObject({connected: false, room_chosen: false, pairing_link: `${appOrigin}/#assistant=${port}.${token}`})
    const offline = await call(client, 'list_tasks')
    expect(offline.isError).toBe(true)
    expect(offline.content[0].text).toContain(`#assistant=${port}.${token}`)
  }, 20_000)

  it('lists, creates, edits, reschedules and completes the chosen room’s tasks', async () => {
    const port = await freePort()
    const db = await room()
    const client = await startServer(port, home())
    expect((await bind(port, roomA, null)).body.room).toBe('this')
    startTab(port, db, roomA)
    await expect.poll(async () => (await call(client, 'connection_status')).structuredContent!.connected).toBe(true)
    const created = await call(client, 'create_task', {title: 'Return the library books', corner: 'housekeeping'})
    expect(created.isError).toBeFalsy()
    expect(created.content[0].text).toContain('Added “Return the library books” to the housekeeping')
    const id = created.structuredContent!.task.id
    expect(await titles(db)).toEqual(['Return the library books'])
    expect((await call(client, 'edit_task', {id, title: 'Return the library books and DVDs'})).structuredContent!.task.title).toBe('Return the library books and DVDs')
    const moved = await call(client, 'reschedule_task', {id, plan_date: 'tomorrow'})
    expect(moved.content[0].text).toContain('Moved “Return the library books and DVDs” to Upcoming')
    expect(moved.structuredContent!.task).toMatchObject({list: 'upcoming', spirit_in_room: true})
    const upcoming = await call(client, 'list_tasks', {view: 'upcoming'})
    expect(upcoming.structuredContent!.tasks.map((t: {id: string}) => t.id)).toEqual([id])
    const done = await call(client, 'complete_task', {id})
    expect(done.structuredContent!.task.status).toBe('completed')
    expect((await db.load('personal')).tasks[0].status).toBe('done')
    // Errors from the tab come back as tool errors, not protocol failures.
    const again = await call(client, 'complete_task', {id})
    expect(again.isError).toBe(true)
    expect(again.content[0].text).toContain('already completed')
    // The server validates arguments against the tool's schema before the tab sees them.
    const bad = await call(client, 'create_task', {title: 'X', corner: 'attic'}).catch((error: Error) => ({isError: true, content: [{type: 'text', text: error.message}]}))
    expect(bad.isError).toBe(true)
    expect((await db.load('personal')).tasks).toHaveLength(1)
  }, 30_000)

  it('turns away requests without the token, from other sites, for another host name or without a room', async () => {
    const port = await freePort()
    await startServer(port, home())
    expect((await fetch(`http://127.0.0.1:${port}/bridge/hello`)).status).toBe(401)
    expect((await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers: {Authorization: 'Bearer ' + 'b'.repeat(token.length)}})).status).toBe(401)
    expect((await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers: {...auth, Origin: 'https://evil.example'}})).status).toBe(403)
    expect((await fetch(`http://127.0.0.1:${port}/bridge/hello`, {headers: {...auth, Origin: appOrigin}})).status).toBe(200)
    // A page on another site cannot get past the CORS preflight either.
    expect((await fetch(`http://127.0.0.1:${port}/bridge/next`, {method: 'OPTIONS', headers: {Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET'}})).status).toBe(403)
    // DNS rebinding: the right token, but a page that reached the port under another host name.
    expect(await raw(port, '/bridge/hello', {...auth, Host: `evil.example:${port}`})).toBe(403)
    // Browsers may never use the relay route.
    expect((await fetch(`http://127.0.0.1:${port}/bridge/call`, {method: 'POST', headers: {...auth, Origin: appOrigin, 'Content-Type': 'application/json'}, body: '{"tool":"list_tasks"}'})).status).toBe(403)
    // A tab must say which room it is.
    expect((await fetch(`http://127.0.0.1:${port}/bridge/next`, {headers: {...auth, Origin: appOrigin}})).status).toBe(400)
    expect((await fetch(`http://127.0.0.1:${port}/bridge/next`, {headers: {...auth, Origin: appOrigin, 'X-TaskHaunt-Room': 'short'}})).status).toBe(400)
  }, 20_000)

  it('a second assistant’s server relays through the first, and takes over the same room when the first closes', async () => {
    const port = await freePort(), dir = home()
    const db = await room()
    const first = await startServer(port, dir, 'codex')
    const second = await startServer(port, dir, 'claude-code')
    await bind(port, roomA, null)
    startTab(port, db, roomA)
    await call(first, 'create_task', {title: 'From Codex'})
    await call(second, 'create_task', {title: 'From Claude Code'})
    expect(await listed(second)).toEqual(['From Claude Code', 'From Codex'])
    await first.close()
    // The tab reconnects to whichever server now holds the port, which remembers the chosen room.
    await expect.poll(async () => (await call(second, 'connection_status')).structuredContent!.connected, {timeout: 15_000}).toBe(true)
    expect((await call(second, 'create_task', {title: 'After the handover'})).isError).toBeFalsy()
    expect((await db.load('personal')).tasks).toHaveLength(3)
  }, 40_000)

  it('works with one My room at a time, and another profile takes over only by naming the room it replaces', async () => {
    const port = await freePort(), dir = home()
    const a = await room(['Profile A: essay', 'Profile A: dishes']), b = await room(['Profile B: call Grandma', 'Profile B: laundry'])
    const codex = await startServer(port, dir, 'codex'), claude = await startServer(port, dir, 'claude-code')
    // Both profiles' tabs are open and asking for work the whole time.
    const tabA = startTab(port, a, roomA), tabB = startTab(port, b, roomB)
    expect((await call(codex, 'list_tasks')).content[0].text).toContain('not connected to a My room')
    const first = await bind(port, roomA, null)
    expect(first.body.room).toBe('this')
    const keyA = first.body.chosen!.key
    for (let i = 0; i < 6; i++) expect(await listed(i % 2 ? claude : codex)).toEqual(['Profile A: dishes', 'Profile A: essay'])
    await call(claude, 'create_task', {title: 'Written for A'})
    expect(await titles(a)).toContain('Written for A')
    expect(await titles(b)).toEqual(['Profile B: call Grandma', 'Profile B: laundry'])
    expect(tabB.ran).toBe(0)
    expect(tabB.waited).toBeGreaterThan(0)

    // Profile B sees that another room is chosen. Without naming it, it cannot take over.
    expect(await hello(port, roomB)).toMatchObject({room: 'other', chosen: {key: keyA}})
    expect((await bind(port, roomB, null)).status).toBe(409)
    expect(await listed(codex)).toContain('Written for A')
    // The user agreed to switch from A.
    const switched = await bind(port, roomB, keyA)
    expect(switched.status).toBe(200)
    expect(switched.body.room).toBe('this')
    const aRan = tabA.ran
    for (let i = 0; i < 6; i++) expect(await listed(i % 2 ? codex : claude)).toEqual(['Profile B: call Grandma', 'Profile B: laundry'])
    const made = await call(codex, 'create_task', {title: 'Written for B'})
    const bId = made.structuredContent!.task.id
    await call(claude, 'reschedule_task', {id: bId, plan_date: 'tomorrow'})
    await call(codex, 'complete_task', {id: (await call(claude, 'list_tasks', {search: 'laundry'})).structuredContent!.tasks[0].id})
    expect(await titles(b)).toEqual(['Profile B: call Grandma', 'Profile B: laundry', 'Written for B'])
    // A task id from A means nothing in B, and A is left alone.
    const aId = (await a.load('personal')).tasks[0].id
    const stray = await call(claude, 'edit_task', {id: aId, title: 'Should not change'})
    expect(stray.isError).toBe(true)
    expect(stray.content[0].text).toContain('No task with id')
    expect(tabA.ran).toBe(aRan)
    expect(await titles(a)).toEqual(['Profile A: dishes', 'Profile A: essay', 'Written for A'])
    expect(await hello(port, roomA)).toMatchObject({room: 'other'})

    // The choice outlives both servers. New ones still use B, and A's open tab still gets nothing.
    await codex.close(); await claude.close()
    expect(JSON.parse(readFileSync(join(dir, `room-${port}.json`), 'utf8')).room).toBe(roomB)
    const codex2 = await startServer(port, dir, 'codex'), claude2 = await startServer(port, dir, 'claude-code')
    await expect.poll(async () => (await call(claude2, 'connection_status')).structuredContent!.connected, {timeout: 15_000}).toBe(true)
    // Laundry was completed above, so the open list no longer has it.
    expect(await listed(codex2)).toEqual(['Profile B: call Grandma', 'Written for B'])
    expect(await listed(claude2)).toEqual(['Profile B: call Grandma', 'Written for B'])
    expect(tabA.ran).toBe(aRan)

    // When B's tabs close, requests fail instead of going to A.
    tabB.stop()
    const closed = await call(codex2, 'list_tasks')
    expect(closed.isError).toBe(true)
    expect(closed.content[0].text).toContain('the My room the user chose is not open')
    expect(closed.content[0].text).toContain('open in another browser or browser profile')
    expect(tabA.ran).toBe(aRan)
  }, 60_000)

  it('says another room is open for as long as its tab waits, past 12 seconds, and stops when it closes', async () => {
    const port = await freePort()
    const a = await room(['Profile A: essay']), b = await room(['Profile B: call Grandma'])
    const client = await startServer(port, home())
    await bind(port, roomA, null)
    const tabA = startTab(port, a, roomA), tabB = startTab(port, b, roomB)
    await expect.poll(() => tabB.waited).toBeGreaterThan(0)
    expect(await listed(client)).toEqual(['Profile A: essay'])
    const hint = 'The user can choose Use this room there to switch.'
    tabA.stop()
    const closedAt = Date.now()
    await sleep(Math.max(0, closedAt + 13_000 - Date.now()))
    const closed = await call(client, 'list_tasks')
    expect(closed.content[0].text).toContain('the My room the user chose is not open')
    expect(closed.content[0].text).toContain(hint)
    expect((await call(client, 'connection_status')).structuredContent).toMatchObject({connected: false, room_chosen: true, other_room_open: true})
    // B was only pointed to: it is not chosen, it ran nothing, and its tasks are as they were.
    expect(await hello(port, roomB)).toMatchObject({room: 'other'})
    expect(tabB.ran).toBe(0)
    expect(await titles(b)).toEqual(['Profile B: call Grandma'])
    // Once B's tab closes too, the hint goes at once instead of lingering.
    tabB.stop()
    await expect.poll(async () => (await call(client, 'connection_status')).structuredContent!.other_room_open).toBe(false)
    const none = await call(client, 'list_tasks')
    expect(none.content[0].text).toContain('the My room the user chose is not open')
    expect(none.content[0].text).not.toContain(hint)
  }, 40_000)

  it('a request handed to a tab that drops it goes to the room’s next poll, and runs once', async () => {
    const port = await freePort()
    const db = await room()
    const client = await startServer(port, home())
    await bind(port, roomA, null)
    // A poll that receives the request and then goes away without confirming it, as a closing tab would.
    const dropped = fetch(`http://127.0.0.1:${port}/bridge/next`, {headers: tabHeaders(roomA)}).then(r => r.json())
    await sleep(200)
    const pending = call(client, 'create_task', {title: 'Water the plants'})
    expect((await dropped).tool).toBe('create_task')
    startTab(port, db, roomA)
    const started = Date.now()
    const created = await pending
    expect(created.isError, created.content[0].text).toBeFalsy()
    expect(Date.now() - started).toBeLessThan(8_000)
    expect(await titles(db)).toEqual(['Water the plants'])
  }, 30_000)

  it('disconnecting releases the room at once, even with a request on its way to the tab', async () => {
    const port = await freePort()
    const client = await startServer(port, home())
    await bind(port, roomA, null)
    const dropped = fetch(`http://127.0.0.1:${port}/bridge/next`, {headers: tabHeaders(roomA)}).then(r => r.json())
    await sleep(200)
    const pending = call(client, 'list_tasks')
    await dropped
    const started = Date.now()
    await release(port, roomA)
    const refused = await pending
    expect(refused.isError).toBe(true)
    expect(refused.content[0].text).toContain('TaskHaunt is not connected: the user disconnected')
    expect(Date.now() - started).toBeLessThan(1_000)
    // Later requests fail straight away too, and nothing waits for the released room.
    const later = Date.now()
    expect((await call(client, 'create_task', {title: 'After disconnecting'})).content[0].text).toContain('the user disconnected')
    expect(Date.now() - later).toBeLessThan(1_000)
    expect(await hello(port, roomA)).toMatchObject({room: 'none'})
  }, 20_000)
})
