// Requests from an assistant (Codex, Claude Code or another MCP client), run inside the TaskHaunt tab
// against My room. They use the same transactional store and the same save and status paths as the
// ledger, so seats, waiting days, repeats and the quiet ending behave exactly as they do by hand.
// The demo room is never touched.
import {arrivalDay, hasArrived, localDay, repeats, shiftDay, taskFilter, validDay, waitingDays, type Area, type Draft, type Repeat, type Task} from './model'
import {applyTaskSave, prepareSave} from './pendingTaskSave'
import {applyStatusIntent, prepareStatus} from './pendingStatus'
import {store, type RoomStore} from './storage'

export const assistantTools = ['list_tasks', 'create_task', 'edit_task', 'reschedule_task', 'complete_task'] as const
export type AssistantTool = typeof assistantTools[number]
export type CommandProblem = 'invalid' | 'not-found' | 'closed' | 'conflict'
export class CommandError extends Error {
  constructor(readonly code: CommandProblem, message: string) { super(message) }
}

// Corners use the names shown in the room.
export const corners: Record<Area, string> = {study:'writing-desk', home:'housekeeping', letters:'window-seat', keepsakes:'keepsake-chest'}
const areaOf = Object.fromEntries(Object.entries(corners).map(([area, corner]) => [corner, area])) as Record<string, Area>
const views = ['current', 'upcoming', 'open', 'completed', 'cancelled'] as const
type View = typeof views[number]

export interface TaskSummary {
  id: string; title: string; corner: string
  status: 'open' | 'completed' | 'cancelled'
  /** Which ledger list it is in: current, upcoming, completed or cancelled. */
  list: 'current' | 'upcoming' | 'completed' | 'cancelled'
  plan_date: string
  /** True while its spirit is in the room, including a task moved to a later day. */
  spirit_in_room: boolean
  waiting_days: number
  repeat: Repeat | 'none'
  custom_image: boolean
  closed_at?: string
}
export function summarize(task: Task, day: string): TaskSummary {
  const filter = taskFilter(task, day), inRoom = task.status === 'open' && hasArrived(task, day)
  return {id:task.id, title:task.title, corner:corners[task.category],
    status:task.status === 'done' ? 'completed' : task.status,
    list:filter === 'now' ? 'current' : filter === 'later' ? 'upcoming' : filter === 'done' ? 'completed' : 'cancelled',
    plan_date:task.planDate, spirit_in_room:inRoom, waiting_days:inRoom ? waitingDays(task, day) : 0,
    repeat:task.repeat ?? 'none', custom_image:!!task.image,
    ...(task.closedAt !== null ? {closed_at:new Date(task.closedAt).toISOString()} : {})}
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
function text(value: unknown, name: string, required: boolean): string | undefined {
  if (value === undefined && !required) return undefined
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 140) throw new CommandError('invalid', `${name} must be 1 to 140 characters.`)
  return value.trim()
}
function corner(value: unknown): Area | undefined {
  if (value === undefined) return undefined
  const area = typeof value === 'string' ? areaOf[value] : undefined
  if (!area) throw new CommandError('invalid', 'corner must be one of: ' + Object.values(corners).join(', ') + '.')
  return area
}
/** Accepts today, tomorrow or a YYYY-MM-DD Singapore date. */
export function planDay(value: unknown, today: string): string | undefined {
  if (value === undefined) return undefined
  if (value === 'today') return today
  if (value === 'tomorrow') return shiftDay(today, 1)
  if (validDay(value)) return value
  throw new CommandError('invalid', 'plan_date must be today, tomorrow or a YYYY-MM-DD date.')
}
function rhythm(value: unknown): Repeat | undefined | 'unchanged' {
  if (value === undefined) return 'unchanged'
  if (value === 'none') return undefined
  if (typeof value === 'string' && (repeats as readonly string[]).includes(value)) return value as Repeat
  throw new CommandError('invalid', 'repeat must be none, daily or weekly.')
}
function openTask(tasks: Task[], id: unknown): Task {
  const task = typeof id === 'string' ? tasks.find(t => t.id === id) : undefined
  if (!task) throw new CommandError('not-found', `No task with id ${JSON.stringify(id)} in My room. Call list_tasks to find its id.`)
  if (task.status !== 'open') throw new CommandError('closed', `“${task.title}” is already ${task.status === 'done' ? 'completed' : 'cancelled'}. Restore it from the Journal in TaskHaunt first.`)
  return task
}
const byArrival = (a: Task, b: Task) => arrivalDay(a).localeCompare(arrivalDay(b)) || a.createdAt - b.createdAt || a.id.localeCompare(b.id)
const searchText = (s: string) => s.normalize('NFKC').toLowerCase()

/** Saves a draft through the ledger's own save path, inside one My room transaction. */
async function save(db: RoomStore, draft: (tasks: Task[]) => {draft: Draft; baseline?: Task}) {
  let saved: Task | undefined
  await db.change('personal', room => {
    const {draft: next, baseline} = draft(room.tasks)
    const result = applyTaskSave(room, prepareSave('personal', 'personal', room.historyId ?? null, next, baseline))
    saved = result.task
    return result.room
  })
  return saved!
}

export async function runCommand(tool: string, input: unknown, db: RoomStore = store, now = Date.now()): Promise<Record<string, unknown>> {
  const args = record(input), today = localDay(now)
  switch (tool) {
  case 'list_tasks': {
    const view = (args.view ?? 'open') as View
    if (!views.includes(view)) throw new CommandError('invalid', 'view must be one of: ' + views.join(', ') + '.')
    const limit = args.limit === undefined ? 50 : Number(args.limit)
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new CommandError('invalid', 'limit must be a whole number from 1 to 200.')
    const search = typeof args.search === 'string' && args.search.trim() ? searchText(args.search.trim()) : ''
    const room = await db.load('personal')
    const wanted = (t: Task) => {
      const filter = taskFilter(t, today)
      return view === 'open' ? t.status === 'open' : view === 'current' ? filter === 'now' : view === 'upcoming' ? filter === 'later'
        : view === 'completed' ? t.status === 'done' : t.status === 'cancelled'
    }
    const order = (a: Task, b: Task) => view === 'completed' || view === 'cancelled' ? (b.closedAt ?? 0) - (a.closedAt ?? 0)
      : (taskFilter(a, today) === taskFilter(b, today) ? 0 : taskFilter(a, today) === 'now' ? -1 : 1)
        || (taskFilter(a, today) === 'later' ? a.planDate.localeCompare(b.planDate) : 0) || byArrival(a, b)
    const found = room.tasks.filter(t => wanted(t) && (!search || searchText(t.title).includes(search))).sort(order)
    return {today, view, total:found.length, tasks:found.slice(0, limit).map(t => summarize(t, today))}
  }
  case 'create_task': {
    const draft: Draft = {title:text(args.title, 'title', true)!, category:corner(args.corner) ?? 'study',
      planDate:planDay(args.plan_date, today) ?? today}
    const repeat = rhythm(args.repeat)
    if (repeat && repeat !== 'unchanged') draft.repeat = repeat
    const task = await save(db, () => ({draft}))
    return {task:summarize(task, today)}
  }
  case 'edit_task':
  case 'reschedule_task': {
    const title = tool === 'edit_task' ? text(args.title, 'title', false) : undefined
    const area = tool === 'edit_task' ? corner(args.corner) : undefined
    const date = planDay(args.plan_date, today)
    const repeat = tool === 'edit_task' ? rhythm(args.repeat) : 'unchanged'
    if (tool === 'reschedule_task' && date === undefined) throw new CommandError('invalid', 'plan_date is required.')
    if (title === undefined && area === undefined && date === undefined && repeat === 'unchanged')
      throw new CommandError('invalid', 'Give at least one of title, corner, plan_date or repeat.')
    const task = await save(db, tasks => {
      const baseline = openTask(tasks, args.id)
      return {baseline, draft:{title:title ?? baseline.title, category:area ?? baseline.category, planDate:date ?? baseline.planDate,
        repeat:repeat === 'unchanged' ? baseline.repeat : repeat, image:baseline.image}}
    })
    return {task:summarize(task, today)}
  }
  case 'complete_task': {
    let original: Task | undefined, next: Task | undefined
    await db.change('personal', room => {
      const task = openTask(room.tasks, args.id)
      const applied = applyStatusIntent(room, prepareStatus(room, task, 'done', now))
      if (applied.state !== 'applied') throw new CommandError('conflict', 'The task changed while completing it. Call list_tasks and try again.')
      original = task
      const nextId = applied.room.tasks.find(t => t.id === task.id)?.nextId
      next = nextId && nextId !== task.nextId ? applied.room.tasks.find(t => t.id === nextId) : undefined
      return applied.room
    })
    const done = (await db.load('personal')).tasks.find(t => t.id === original!.id)!
    return {task:summarize(done, today), ...(next ? {next_occurrence:summarize(next, today)} : {})}
  }
  default:
    throw new CommandError('invalid', `Unknown tool ${JSON.stringify(tool)}.`)
  }
}
