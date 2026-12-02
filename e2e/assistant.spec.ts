import {chromium, expect, test, type BrowserContext, type Page} from '@playwright/test'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/client'
import {getDefaultEnvironment, StdioClientTransport} from '@modelcontextprotocol/client/stdio'
import {startOldBridge} from './old-bridge'

// An MCP client (as Codex or Claude Code would be) drives TaskHaunt's MCP server, which reaches the
// TaskHaunt page in this browser over the loopback bridge.
const token = 'e2e-token-' + 'z'.repeat(26)
const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const count = (page:Page) => page.getByTestId('spirits-count')
const status = (page:Page) => page.locator('.assistant-status')
type Result = {isError?: boolean; content: {text: string}[]; structuredContent?: Record<string, any>}
type Assistant = Awaited<ReturnType<typeof assistant>>

const cleanups: (() => Promise<unknown> | unknown)[] = []
test.afterEach(async () => { for (const clean of cleanups.splice(0).reverse()) await clean() })

async function freePort() {
  const probe = createServer()
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve))
  const port = (probe.address() as {port: number}).port
  await new Promise(resolve => probe.close(resolve))
  return port
}
/** A throwaway TASKHAUNT_HOME. Servers started with the same one share it, as they would share ~/.taskhaunt. */
function tempHome() {
  const dir = mkdtempSync(join(tmpdir(), 'taskhaunt-e2e-'))
  cleanups.push(() => rmSync(dir, {recursive:true, force:true}))
  return dir
}
async function assistant(baseURL: string, {port, home, name = 'e2e-assistant'}: {port?: number; home?: string; name?: string} = {}) {
  port ??= await freePort()
  home ??= tempHome()
  const transport = new StdioClientTransport({command: process.execPath, args: ['mcp/server.mjs'], stderr: 'pipe',
    env: {...getDefaultEnvironment(), TASKHAUNT_BRIDGE_PORT: String(port), TASKHAUNT_BRIDGE_TOKEN: token, TASKHAUNT_URL: baseURL, TASKHAUNT_HOME: home}})
  const client = new Client({name, version: '1.0.0'})
  await client.connect(transport)
  cleanups.push(() => client.close())
  const call = async (tool: string, args: object = {}) => await client.callTool({name: tool, arguments: args as Record<string, unknown>}) as Result
  /** The open tasks the assistant sees, by title. */
  const titles = async () => {
    const result = await call('list_tasks')
    expect(result.isError, `${name}: ${result.content[0].text}`).toBeFalsy()
    return (result.structuredContent!.tasks as {title: string}[]).map(t => t.title).sort()
  }
  return {port, home, name, client, call, titles, link: `/#assistant=${port}.${token}`}
}
async function addTask(page:Page, title:string) {
  await button(page, 'Add a task').click()
  await page.getByLabel('Task name').fill(title)
  await button(page, 'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(button(page, 'Find task · ' + title)).toBeVisible()
}

test('an assistant manages My room through the open TaskHaunt page, after the user allows it', async ({page, baseURL}) => {
  const {call, link} = await assistant(baseURL!)
  await page.goto(link)
  // The page asks first, and the pairing code leaves the address bar.
  const consent = page.getByRole('dialog', {name:'Let an assistant manage My room?'})
  await expect(consent).toContainText('Your tasks are stored in this browser.')
  await expect(consent).toContainText('the assistant you authorize, such as Codex or Claude Code, can read and modify the tasks in My room')
  await expect(consent).toContainText('It works with one My room at a time and never touches the demo room.')
  await expect(consent).not.toContainText('leaves this computer')
  await expect(page).not.toHaveURL(/assistant=/)
  await expect(consent.getByRole('button', {name:'Not now'})).toBeFocused()
  await consent.getByRole('button', {name:'Allow'}).click()
  await expect(status(page)).toContainText('Assistant connected')

  const added = await call('create_task', {title:'Return the library books', corner:'housekeeping'})
  expect(added.isError).toBeFalsy()
  const id = added.structuredContent!.task.id
  // The page shows the change straight away: a spirit, a ledger row and a note in the footer.
  await expect(button(page, 'Find task · Return the library books')).toBeVisible()
  await expect(page.locator(`[data-entry="${id}"]`)).toContainText('Housekeeping')
  await expect(status(page)).toContainText('Assistant added “Return the library books”')

  // A task written by hand is listed for the assistant too.
  await button(page, 'Add a task').click()
  await page.getByLabel('Task name').fill('Draft the essay')
  await button(page, 'Save task').click()
  const listed = await call('list_tasks')
  expect(listed.structuredContent!.tasks.map((t: {title: string}) => t.title)).toEqual(['Return the library books', 'Draft the essay'])
  expect(listed.content[0].text).toContain('2 open tasks in My room')

  await call('edit_task', {id, title:'Return the library books and DVDs'})
  await expect(page.locator(`[data-entry="${id}"]`)).toContainText('Return the library books and DVDs')
  await call('reschedule_task', {id, plan_date:'tomorrow'})
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*1/)
  await expect(button(page, 'Find task · Return the library books and DVDs')).toBeVisible()
  await expect(count(page)).toHaveText('2')
  await call('complete_task', {id})
  await expect(button(page, 'Find task · Return the library books and DVDs')).toHaveCount(0)
  await expect(count(page)).toHaveText('1')
  await button(page, 'Journal').click()
  await expect(button(page, 'Restore Return the library books and DVDs')).toBeVisible()

  // The pairing survives a reload without asking again.
  await page.reload()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(status(page)).toContainText('Assistant connected')
})

test('the demo room is never touched, and disconnecting cuts the assistant off at once', async ({page, baseURL}) => {
  const {call, link} = await assistant(baseURL!)
  await page.goto(link)
  await page.getByRole('dialog').getByRole('button', {name:'Allow'}).click()
  await expect(status(page)).toContainText('Assistant connected')
  await page.goto('/?room=demo')
  await expect(count(page)).toHaveText('3')
  await expect(status(page)).toContainText('Assistant connected')
  await call('create_task', {title:'Written while the demo is open'})
  await expect(status(page)).toContainText('Assistant added “Written while the demo is open”')
  await expect(count(page)).toHaveText('3')
  await button(page, 'My room').click()
  await expect(button(page, 'Find task · Written while the demo is open')).toBeVisible()

  await status(page).getByRole('button', {name:'Disconnect'}).click()
  await expect(status(page)).toHaveCount(0)
  // The page releases the room, so the assistant hears at once instead of waiting for the page.
  const started = Date.now()
  const refused = await call('list_tasks')
  expect(refused.isError).toBe(true)
  expect(refused.content[0].text).toContain('TaskHaunt is not connected: the user disconnected')
  expect(Date.now() - started).toBeLessThan(2_000)
  await page.reload()
  await expect(status(page)).toHaveCount(0)
})

test('choosing Not now leaves the assistant without access', async ({page, baseURL}) => {
  const {call, link} = await assistant(baseURL!)
  await page.goto(link)
  await page.getByRole('dialog').getByRole('button', {name:'Not now'}).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(status(page)).toHaveCount(0)
  const refused = await call('create_task', {title:'Should not appear'})
  expect(refused.isError).toBe(true)
  await expect(page.getByRole('form', {name:'Your first task'})).toBeVisible()
})

test('the consent and status read in Chinese', async ({page, baseURL}) => {
  const {link} = await assistant(baseURL!)
  await page.goto('/')
  await button(page, 'Switch to Chinese').click()
  await page.goto(link)
  const consent = page.getByRole('dialog', {name:'允许助手管理「我的小屋」？'})
  await expect(consent).toContainText('你的任务保存在这个浏览器里。')
  await expect(consent).toContainText('读取和修改「我的小屋」里的任务')
  await expect(consent).toContainText('它一次只使用一个「我的小屋」，不会改动演示房间。')
  await expect(consent).not.toContainText('不会离开')
  await consent.getByRole('button', {name:'允许'}).click()
  await expect(status(page)).toContainText('助手已连接')
  await expect(status(page).getByRole('button', {name:'断开'})).toBeVisible()
})

test.describe('two browser profiles', () => {
  test.setTimeout(120_000)
  // Each profile is its own Chrome user data folder, so each has its own My room.
  async function profile(name: string, baseURL: string): Promise<{context: BrowserContext; page: Page}> {
    const context = await chromium.launchPersistentContext(test.info().outputPath(name), {
      channel: process.env.TASKHAUNT_BROWSER || undefined, baseURL, viewport: {width: 1360, height: 900}, locale: 'en-GB'})
    cleanups.push(() => context.close())
    return {context, page: context.pages()[0] ?? await context.newPage()}
  }
  const chosen = async (assistants: Assistant[], expected: string[], rounds = 3) => {
    for (let i = 0; i < rounds; i++) for (const who of assistants) expect(await who.titles(), `${who.name}, round ${i + 1}`).toEqual(expected)
  }

  test('Codex and Claude Code read and write only the room the user chose, and a second profile asks before switching', async ({baseURL}) => {
    const port = await freePort(), home = tempHome()
    // Each client starts its own copy of the server, as Codex and Claude Code do. They share the port and the home folder.
    const codex = await assistant(baseURL!, {port, home, name: 'codex'})
    const claude = await assistant(baseURL!, {port, home, name: 'claude-code'})
    const both = [codex, claude]
    const {page: a} = await profile('profile-a', baseURL!)
    const {context: profileB, page: b} = await profile('profile-b', baseURL!)
    await a.goto('/')
    for (const title of ['Draft the essay', 'Water the ferns']) await addTask(a, title)
    await b.goto('/')
    for (const title of ['Call Grandma', 'Fold the laundry']) await addTask(b, title)

    // Profile A allows the assistant. Both clients see A's tasks, and their writes land in A.
    await a.goto(codex.link)
    await a.getByRole('dialog', {name:'Let an assistant manage My room?'}).getByRole('button', {name:'Allow'}).click()
    await expect(status(a)).toContainText('Assistant connected')
    await chosen(both, ['Draft the essay', 'Water the ferns'])
    await claude.call('create_task', {title: 'Added by Claude Code for A'})
    await codex.call('create_task', {title: 'Added by Codex for A'})
    await expect(button(a, 'Find task · Added by Claude Code for A')).toBeVisible()
    await expect(button(a, 'Find task · Added by Codex for A')).toBeVisible()
    const roomA = ['Added by Claude Code for A', 'Added by Codex for A', 'Draft the essay', 'Water the ferns']
    await chosen(both, roomA, 1)

    // Profile B opens the same link. It is asked before the assistant leaves A, and Not now keeps A.
    await b.goto(codex.link)
    const ask = b.getByRole('dialog', {name:'Switch the assistant to this My room?'})
    await expect(ask).toContainText('Your tasks are stored in this browser.')
    await expect(ask).toContainText('The assistant is using My room in another browser or browser profile (')
    await expect(ask).toContainText('If you switch, it reads and modifies the tasks here instead and stops using the other room.')
    await expect(ask.getByRole('button', {name:'Not now'})).toBeFocused()
    await ask.getByRole('button', {name:'Not now'}).click()
    await expect(status(b)).toHaveCount(0)
    await chosen(both, roomA, 1)
    await expect(status(a)).toContainText('Assistant connected')

    // Asked again, the user switches to B. From now on both clients read and write B only.
    await b.goto(codex.link)
    await b.getByRole('dialog', {name:'Switch the assistant to this My room?'}).getByRole('button', {name:'Switch to this room'}).click()
    await expect(status(b)).toContainText('Assistant connected')
    await expect(status(a)).toContainText('Assistant is using My room in another browser or profile')
    await chosen(both, ['Call Grandma', 'Fold the laundry'])
    const added = await codex.call('create_task', {title: 'Added by Codex for B'})
    expect(added.isError).toBeFalsy()
    await expect(button(b, 'Find task · Added by Codex for B')).toBeVisible()
    await claude.call('edit_task', {id: added.structuredContent!.task.id, title: 'Added by Codex for B, edited by Claude Code'})
    await expect(button(b, 'Find task · Added by Codex for B, edited by Claude Code')).toBeVisible()
    const laundry = (await claude.call('list_tasks', {search: 'laundry'})).structuredContent!.tasks[0].id
    await codex.call('complete_task', {id: laundry})
    await expect(button(b, 'Find task · Fold the laundry')).toHaveCount(0)
    await claude.call('reschedule_task', {id: added.structuredContent!.task.id, plan_date: 'tomorrow'})
    await expect(b.locator('.ledger-tabs')).toContainText(/Upcoming\s*1/)
    await chosen(both, ['Added by Codex for B, edited by Claude Code', 'Call Grandma'])

    // A was left exactly as it was, before and after a reload.
    const unchanged = async () => {
      for (const title of roomA) await expect(button(a, 'Find task · ' + title)).toBeVisible()
      await expect(count(a)).toHaveText('4')
      await expect(a.getByText('Added by Codex for B', {exact: false})).toHaveCount(0)
    }
    await unchanged()
    await a.reload()
    await unchanged()
    await expect(status(a)).toContainText('Assistant is using My room in another browser or profile')

    // With B closed, requests fail instead of reaching A.
    await profileB.close()
    const closed = await codex.call('list_tasks')
    expect(closed.isError).toBe(true)
    expect(closed.content[0].text).toContain('the My room the user chose is not open')
    expect((await claude.call('create_task', {title: 'Must not reach A'})).isError).toBe(true)
    await expect(button(a, 'Find task · Must not reach A')).toHaveCount(0)

    // A can take the assistant back, after being asked.
    await status(a).getByRole('button', {name:'Use this room'}).click()
    const back = a.getByRole('dialog', {name:'Switch the assistant to this My room?'})
    await expect(back).toContainText('another browser or browser profile')
    await back.getByRole('button', {name:'Switch to this room'}).click()
    await expect(status(a)).toContainText('Assistant connected')
    await chosen(both, roomA)
  })

  test('with the chosen room closed, the assistant keeps pointing to the other open room past 12 seconds, without switching to it', async ({baseURL}) => {
    const port = await freePort(), home = tempHome()
    const codex = await assistant(baseURL!, {port, home, name: 'codex'})
    const claude = await assistant(baseURL!, {port, home, name: 'claude-code'})
    const {context: profileA, page: a} = await profile('profile-a', baseURL!)
    const {page: b} = await profile('profile-b', baseURL!)
    await a.goto('/')
    await addTask(a, 'Draft the essay')
    await b.goto('/')
    await addTask(b, 'Call Grandma')

    // B is paired first. Then the user switches the assistant to A, so B stays paired and open, but not chosen.
    await b.goto(codex.link)
    await b.getByRole('dialog', {name:'Let an assistant manage My room?'}).getByRole('button', {name:'Allow'}).click()
    await expect(status(b)).toContainText('Assistant connected')
    await a.goto(codex.link)
    await a.getByRole('dialog', {name:'Switch the assistant to this My room?'}).getByRole('button', {name:'Switch to this room'}).click()
    await expect(status(a)).toContainText('Assistant connected')
    await expect(status(b)).toContainText('Assistant is using My room in another browser or profile')
    expect(await codex.titles()).toEqual(['Draft the essay'])
    const roomA = await a.evaluate(() => localStorage.getItem('taskhaunt:assistant-room'))
    const chosenAt = (await codex.call('connection_status')).structuredContent!.chosen_room.chosen_at

    // The chosen room closes. B stays open.
    await profileA.close()
    const closedAt = Date.now()
    const hint = 'TaskHaunt is open in another browser or browser profile, but requests only go to the room the user chose. The user can choose Use this room there to switch.'
    const pointsToB = async (soft: boolean) => {
      const check = soft ? expect.soft : expect
      const listed = await codex.call('list_tasks')
      check(listed.isError).toBe(true)
      check(listed.content[0].text).toContain('the My room the user chose is not open')
      check(listed.content[0].text).toContain(hint)
      const written = await claude.call('create_task', {title: 'Must not reach B'})
      check(written.isError).toBe(true)
      check(written.content[0].text).toContain(hint)
      const state = await claude.call('connection_status')
      check(state.structuredContent).toMatchObject({connected: false, room_chosen: true, other_room_open: true, chosen_room: {chosen_at: chosenAt}})
      check(state.content[0].text).toContain(hint)
    }
    // Right after the close (soft, so a failure here still lets the 12-second check report).
    await pointsToB(true)
    // Past the server's 12-second memory of a request from another room.
    await new Promise(resolve => setTimeout(resolve, Math.max(0, closedAt + 13_000 - Date.now())))
    expect(Date.now() - closedAt).toBeGreaterThan(12_000)
    await pointsToB(false)

    // No switch happened: A is still the chosen room, and B was neither chosen nor changed.
    expect(JSON.parse(readFileSync(join(home, `room-${port}.json`), 'utf8')).room).toBe(roomA)
    await expect(status(b)).toContainText('Assistant is using My room in another browser or profile')
    await expect(status(b).getByRole('button', {name:'Use this room'})).toBeVisible()
    await expect(button(b, 'Find task · Call Grandma')).toBeVisible()
    await expect(button(b, 'Find task · Must not reach B')).toHaveCount(0)
    await expect(count(b)).toHaveText('1')
    await b.reload()
    await expect(count(b)).toHaveText('1')
    await expect(status(b)).toContainText('Assistant is using My room in another browser or profile')
  })
})

test.describe('an older assistant bridge', () => {
  test.setTimeout(60_000)
  const outdated = {en: 'Assistant bridge is out of date. Restart it, then refresh this page.', zh: '助手桥接服务版本过旧。请重启它，然后刷新本页。'}
  const servesWork = / \/bridge\/(next|wait|ack|result|bind)$/
  /** Records every text the footer status shows in this document, so a message that comes and goes is caught. */
  async function recordStatus(page: Page) {
    await page.addInitScript(() => {
      const seen: string[] = (window as unknown as {statusSeen: string[]}).statusSeen = []
      new MutationObserver(() => {
        const text = document.querySelector('.assistant-status [role="status"]')?.textContent ?? ''
        if (text && text !== seen[seen.length - 1]) seen.push(text)
      }).observe(document, {subtree: true, childList: true, characterData: true})
    })
  }
  /** The message must appear, then stay for the whole window without the page asking the old bridge anything. */
  async function staysOutdated(page: Page, bridge: {requests: string[]}, message: string, windowMs: number) {
    // Soft, so a run without the fix still records what the footer does instead during the window.
    await expect.soft(status(page)).toContainText(message)
    const before = bridge.requests.length
    await page.waitForTimeout(windowMs)
    const seen = await page.evaluate(() => (window as unknown as {statusSeen: string[]}).statusSeen)
    expect.soft(bridge.requests.slice(before), 'requests to the old bridge while the message showed').toEqual([])
    expect(seen, `footer texts: ${JSON.stringify(seen)}`).toContain(message)
    expect(seen.slice(seen.indexOf(message)), `footer texts: ${JSON.stringify(seen)}`).toEqual([message])
    await expect(status(page)).toContainText(message)
  }
  const accept = (page: Page) => page.getByRole('dialog').getByRole('button', {name: /^(Allow|Switch to this room)$/}).click()

  test('a bridge from before rooms gets one steady request to restart it and refresh, is served nothing, and works once restarted', async ({page, baseURL}) => {
    const port = await freePort()
    const old = await startOldBridge({port, token, protocol: 1})
    cleanups.push(() => old.close())
    await recordStatus(page)
    await page.goto('/')
    await addTask(page, 'Draft the essay')
    await page.goto(`/#assistant=${port}.${token}`)
    await accept(page)
    // Several rounds of the old retry delays (1, 2 and 4 seconds) fit in this window.
    await staysOutdated(page, old, outdated.en, 8_000)
    expect(old.requests.filter(r => servesWork.test(r))).toEqual([])

    // The user does what the message says: the assistant starts the current bridge on the same port, and the page is refreshed.
    await old.close()
    const current = await assistant(baseURL!, {port})
    await page.reload()
    await expect(status(page)).toContainText('Assistant connected')
    expect(await current.titles()).toEqual(['Draft the essay'])
    expect((await current.call('create_task', {title: 'Added after the restart'})).isError).toBeFalsy()
    await expect(button(page, 'Find task · Added after the restart')).toBeVisible()
  })

  test('a bridge from before waits gets the same steady message in both languages, whatever room it reports', async ({page}) => {
    const port = await freePort()
    const old = await startOldBridge({port, token, protocol: 2, room: 'none'})
    cleanups.push(() => old.close())
    await recordStatus(page)
    await page.goto(`/#assistant=${port}.${token}`)
    await accept(page)
    await expect(status(page)).toBeVisible()
    // The paired page is reloaded while the old bridge has another profile's room chosen. Without
    // /bridge/wait, that page used to alternate between two footer messages.
    old.setRoom('other')
    await page.reload()
    await staysOutdated(page, old, outdated.en, 8_000)
    await button(page, 'Switch to Chinese').click()
    await expect(status(page)).toContainText(outdated.zh)
    for (const room of ['none', 'this'] as const) {
      old.setRoom(room)
      await page.reload()
      await staysOutdated(page, old, outdated.zh, 4_000)
    }
    // Even when the old bridge says this room is chosen, the page takes no work from it and chooses nothing.
    expect(old.requests.filter(r => servesWork.test(r))).toEqual([])
    await status(page).getByRole('button', {name: '断开'}).click()
    await expect(status(page)).toHaveCount(0)
  })
})
