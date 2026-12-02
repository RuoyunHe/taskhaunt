#!/usr/bin/env node
// TaskHaunt's local MCP server. Codex, Claude Code or another MCP client launches it over stdio; it
// reaches My room through the TaskHaunt tab open in the user's browser (see bridge.mjs).
//   node mcp/server.mjs          serve MCP on stdio
//   node mcp/server.mjs --pair   print the link that pairs a TaskHaunt tab, then exit
import {McpServer} from '@modelcontextprotocol/server'
import {serveStdio} from '@modelcontextprotocol/server/stdio'
import * as z from 'zod/v4'
import {createBridge} from './bridge.mjs'
import {readConfig} from './config.mjs'

const config = readConfig()
if (process.argv.includes('--pair')) {
  console.log(config.pairingLink)
  process.exit(0)
}

const instructions = `TaskHaunt is the user's task manager. These tools manage the tasks in its My room through the TaskHaunt page open in the user's browser on this computer. Call list_tasks first to get task ids. Dates are days on the Singapore calendar (YYYY-MM-DD, or today or tomorrow). Rescheduling keeps a task's spirit and its waiting days; only complete_task puts a spirit to rest. The tools work with one My room at a time, the one the user allowed in their browser. If a tool says the user switched rooms, call list_tasks again before using task ids. If a tool says TaskHaunt is not connected, give the user the pairing link from connection_status.`

const corner = z.enum(['writing-desk', 'housekeeping', 'window-seat', 'keepsake-chest'])
  .describe('Where its spirit sits: writing-desk (study, reading, writing), housekeeping (chores), window-seat (messages and people) or keepsake-chest (files, photos, things to keep).')
const planDate = z.string().regex(/^(today|tomorrow|\d{4}-\d{2}-\d{2})$/).describe('today, tomorrow, or a YYYY-MM-DD date on the Singapore calendar.')
const taskId = z.string().min(1).max(160).describe('The task id from list_tasks.')
const title = z.string().min(1).max(140).describe('The task as the user would write it.')
const repeat = z.enum(['none', 'daily', 'weekly']).describe('none, or plan the next one a day or a week after the day it is completed.')
const writes = {readOnlyHint: false, destructiveHint: false, openWorldHint: false}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
function line(t) {
  const parts = [t.corner, t.list === 'upcoming' ? 'planned ' + t.plan_date : t.list === 'current' ? 'due ' + t.plan_date : t.list]
  if (t.waiting_days > 0) parts.push('waiting ' + plural(t.waiting_days, 'day'))
  if (t.repeat !== 'none') parts.push('repeats ' + t.repeat)
  return `- ${t.title} (id ${t.id}): ${parts.join(', ')}`
}
const summaries = {
  list_tasks: r => `${plural(r.total, r.view + ' task')} in My room on ${r.today}${r.total > r.tasks.length ? `, showing ${r.tasks.length}` : ''}.`
    + (r.tasks.length ? '\n' + r.tasks.map(line).join('\n') : ''),
  create_task: ({task}) => `Added “${task.title}” to the ${task.corner} for ${task.plan_date}. `
    + (task.spirit_in_room ? 'Its spirit is in the room now.' : `Its spirit arrives on ${task.plan_date}.`),
  edit_task: ({task}) => `Saved “${task.title}”.\n${line(task)}`,
  reschedule_task: ({task}) => task.spirit_in_room && task.list === 'upcoming'
    ? `Moved “${task.title}” to Upcoming for ${task.plan_date}. Its spirit keeps its seat`
      + (task.waiting_days > 0 ? ` and its ${plural(task.waiting_days, 'waiting day')}.` : ' until the task is completed.')
    : `Planned “${task.title}” for ${task.plan_date}.`,
  complete_task: ({task, next_occurrence: next}) => `Completed “${task.title}”. Its spirit is at rest.`
    + (next ? ` The next one is planned for ${next.plan_date}.` : ''),
}

const bridge = createBridge({...config, log: message => console.error(message)})
await bridge.start()

async function call(tool, args) {
  try {
    const result = await bridge.request(tool, args)
    return {content: [{type: 'text', text: summaries[tool](result) + '\n\n' + JSON.stringify(result, null, 2)}], structuredContent: result}
  } catch (error) {
    return {isError: true, content: [{type: 'text', text: error.message}]}
  }
}

function build() {
  const server = new McpServer({name: 'taskhaunt', title: 'TaskHaunt', version: '1.0.0'}, {instructions})
  server.registerTool('list_tasks', {
    title: 'List tasks in My room',
    description: 'Lists tasks in TaskHaunt’s My room, the same ones the ledger shows. current: due today or earlier. upcoming: planned for a later day; a task moved there after arriving keeps its spirit in the room. open: both. Also completed and cancelled.',
    inputSchema: z.object({
      view: z.enum(['open', 'current', 'upcoming', 'completed', 'cancelled']).default('open'),
      search: z.string().max(140).optional().describe('Only tasks whose title contains this text.'),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    annotations: {readOnlyHint: true, openWorldHint: false},
  }, args => call('list_tasks', args))
  server.registerTool('create_task', {
    title: 'Add a task',
    description: 'Adds a task to My room. A task due today or earlier gets its spirit right away; a later one arrives on its day.',
    inputSchema: z.object({title, corner: corner.default('writing-desk'), plan_date: planDate.default('today'), repeat: repeat.default('none')}),
    annotations: {...writes, idempotentHint: false},
  }, args => call('create_task', args))
  server.registerTool('edit_task', {
    title: 'Edit a task',
    description: 'Changes an open task’s title, corner, plan date or repeat. Give only the fields to change. The spirit’s image and waiting days are kept.',
    inputSchema: z.object({id: taskId, title: title.optional(), corner: corner.optional(), plan_date: planDate.optional(), repeat: repeat.optional()}),
    annotations: {...writes, idempotentHint: true},
  }, args => call('edit_task', args))
  server.registerTool('reschedule_task', {
    title: 'Reschedule a task',
    description: 'Moves an open task to another day, like the Tomorrow button. A task moved to a later day goes to Upcoming, but its spirit keeps its seat and its waiting days until the task is completed.',
    inputSchema: z.object({id: taskId, plan_date: planDate}),
    annotations: {...writes, idempotentHint: true},
  }, args => call('reschedule_task', args))
  server.registerTool('complete_task', {
    title: 'Complete a task',
    description: 'Marks an open task complete and puts its spirit to rest. A repeating task gets its next one, planned a day or a week after today. The user can restore it from the Journal.',
    inputSchema: z.object({id: taskId}),
    annotations: {...writes, idempotentHint: true},
  }, args => call('complete_task', args))
  server.registerTool('connection_status', {
    title: 'TaskHaunt connection',
    description: 'Says whether the My room the user chose is open and connected, and gives the link that connects one. Opening the link asks the user before it allows access, and before it switches from another room.',
    inputSchema: z.object({}),
    annotations: {readOnlyHint: true, openWorldHint: false},
  }, async () => {
    const status = await bridge.status()
    const chosen = status.chosen ? {browser: status.chosen.browser, chosen_at: new Date(status.chosen.since).toISOString()} : undefined
    const result = {connected: status.connected, room_chosen: status.room_chosen, other_room_open: status.other_room_open,
      ...(chosen ? {chosen_room: chosen} : {}), app_url: config.appUrl, pairing_link: config.pairingLink, port: config.port,
      ...(status.problem ? {problem: status.problem} : {})}
    const elsewhere = status.other_room_open ? ' TaskHaunt is open in another browser or browser profile, but requests only go to the room the user chose. The user can choose Use this room there to switch.' : ''
    const text = status.problem ? status.problem
      : status.connected ? `TaskHaunt is connected to the My room the user chose${chosen?.browser ? ` (in ${chosen.browser})` : ''}.`
      : status.room_chosen ? `The My room the user chose is not open. Ask the user to open TaskHaunt in that browser: ${config.pairingLink}${elsewhere}`
      : `TaskHaunt is not connected to a My room. Ask the user to open this link in the browser where they use TaskHaunt, and choose Allow: ${config.pairingLink}`
    return {content: [{type: 'text', text}], structuredContent: result}
  })
  return server
}

const handle = serveStdio(build, {onerror: error => console.error('TaskHaunt MCP:', error.message)})
let closing = false
function shutdown() {
  if (closing) return
  closing = true
  void Promise.allSettled([handle.close(), bridge.close()])
}
// The client closes stdin when it is done; the bridge must close too, so the process can exit.
process.stdin.on('end', shutdown)
process.stdin.on('close', shutdown)
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
