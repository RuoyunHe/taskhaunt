import 'fake-indexeddb/auto'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {RoomStore} from '../src/storage'
import {createTask, localDay, shiftDay} from '../src/model'
import {CommandError, runCommand} from '../src/assistantCommands'
import {showsQuietEnding} from '../src/quietEnding'

const today = localDay(), tomorrow = shiftDay(today, 1)
let db: RoomStore
beforeEach(() => { db = new RoomStore('TaskHaunt-assistant-' + Math.random()) })
afterEach(async () => { await db.delete() })
const run = (tool: string, args: object = {}) => runCommand(tool, args, db)
type Summary = {id: string; title: string; list: string; plan_date: string; spirit_in_room: boolean; waiting_days: number; repeat: string; corner: string; custom_image: boolean}
const created = async (args: object) => ((await run('create_task', args)) as {task: Summary}).task

describe('assistant requests in My room', () => {
  it('creates tasks with the room’s rules and lists them the way the ledger does', async () => {
    const essay = await created({title: '  Draft the essay  ', corner: 'writing-desk'})
    expect(essay).toMatchObject({title: 'Draft the essay', corner: 'writing-desk', list: 'current', plan_date: today, spirit_in_room: true, repeat: 'none', custom_image: false})
    await created({title: 'Water the plants', corner: 'housekeeping', plan_date: 'tomorrow', repeat: 'weekly'})
    const open = await run('list_tasks') as {today: string; total: number; tasks: Summary[]}
    expect(open.today).toBe(today)
    expect(open.tasks.map(t => [t.title, t.list, t.spirit_in_room])).toEqual([['Draft the essay', 'current', true], ['Water the plants', 'upcoming', false]])
    expect((await run('list_tasks', {view: 'upcoming'}) as {tasks: Summary[]}).tasks.map(t => t.title)).toEqual(['Water the plants'])
    expect((await run('list_tasks', {search: 'ESSAY'}) as {tasks: Summary[]}).tasks.map(t => t.title)).toEqual(['Draft the essay'])
    // The task is a real room task, with a seat for its spirit.
    const saved = await db.load('personal')
    expect(saved.tasks).toHaveLength(2)
    expect(saved.seats?.[essay.id]).toMatchObject({area: 'study'})
  })

  it('edits only the fields given, and rescheduling keeps the spirit and its wait', async () => {
    const id = 'late-' + Math.random()
    await db.change('personal', room => ({...room, tasks: [createTask([], {title: 'Read chapter 4', category: 'study', planDate: shiftDay(today, -2)}, Date.now() - 2 * 86_400_000, id)]}))
    const edited = (await run('edit_task', {id, title: 'Read chapter 4 and 5', repeat: 'daily'}) as {task: Summary}).task
    expect(edited).toMatchObject({title: 'Read chapter 4 and 5', corner: 'writing-desk', repeat: 'daily', waiting_days: 2})
    const moved = (await run('reschedule_task', {id, plan_date: 'tomorrow'}) as {task: Summary}).task
    expect(moved).toMatchObject({list: 'upcoming', plan_date: tomorrow, spirit_in_room: true, waiting_days: 2})
    const seat = (await db.load('personal')).seats?.[id]
    expect(seat).toBeDefined()
    const back = (await run('reschedule_task', {id, plan_date: 'today'}) as {task: Summary}).task
    expect(back).toMatchObject({list: 'current', waiting_days: 2})
    expect((await db.load('personal')).seats?.[id]).toEqual(seat)
  })

  it('completes a task, plans a repeating one’s next visit and records the quiet ending', async () => {
    const plants = await created({title: 'Water the plants', corner: 'housekeeping', repeat: 'weekly'})
    const done = await run('complete_task', {id: plants.id}) as {task: Summary & {status: string}; next_occurrence: Summary}
    expect(done.task).toMatchObject({status: 'completed', list: 'completed', spirit_in_room: false})
    expect(done.next_occurrence).toMatchObject({title: 'Water the plants', plan_date: shiftDay(today, 7), list: 'upcoming', repeat: 'weekly'})
    // Completing the last current task is the quiet ending, exactly as from the ledger.
    expect(showsQuietEnding(await db.load('personal'), today)).toBe(true)
    expect((await run('list_tasks', {view: 'completed'}) as {tasks: Summary[]}).tasks.map(t => t.title)).toEqual(['Water the plants'])
  })

  it('refuses unclear or unsafe requests without changing the room', async () => {
    const essay = await created({title: 'Draft the essay'})
    const before = JSON.stringify((await db.load('personal')).tasks)
    const problems: [string, object, string][] = [
      ['create_task', {title: ''}, 'invalid'],
      ['create_task', {title: 'x'.repeat(141)}, 'invalid'],
      ['create_task', {title: 'Ok', corner: 'attic'}, 'invalid'],
      ['create_task', {title: 'Ok', plan_date: '2026-02-30'}, 'invalid'],
      ['create_task', {title: 'Ok', repeat: 'hourly'}, 'invalid'],
      ['edit_task', {id: essay.id}, 'invalid'],
      ['edit_task', {id: 'nope', title: 'X'}, 'not-found'],
      ['reschedule_task', {id: essay.id}, 'invalid'],
      ['list_tasks', {view: 'everything'}, 'invalid'],
      ['list_tasks', {limit: 500}, 'invalid'],
      ['delete_task', {id: essay.id}, 'invalid'],
    ]
    for (const [tool, args, code] of problems) await expect(run(tool, args)).rejects.toMatchObject({code})
    expect(JSON.stringify((await db.load('personal')).tasks)).toBe(before)
    await run('complete_task', {id: essay.id})
    await expect(run('edit_task', {id: essay.id, title: 'Again'})).rejects.toBeInstanceOf(CommandError)
    await expect(run('complete_task', {id: essay.id})).rejects.toMatchObject({code: 'closed'})
  })

  it('never touches the demo room and keeps a task’s image when an assistant edits it', async () => {
    const demoBefore = JSON.stringify((await db.load('demo')).tasks)
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
    await db.change('personal', room => ({...room, tasks: [createTask([], {title: 'Photo task', category: 'keepsakes', planDate: today, image: png}, Date.now(), 'photo')]}))
    const listed = (await run('list_tasks') as {tasks: Summary[]}).tasks[0]
    expect(listed).toMatchObject({custom_image: true})
    expect(JSON.stringify(listed)).not.toContain('base64')
    await run('edit_task', {id: 'photo', title: 'Back up the photos'})
    await run('reschedule_task', {id: 'photo', plan_date: 'tomorrow'})
    expect((await db.load('personal')).tasks[0]).toMatchObject({title: 'Back up the photos', image: png})
    expect(JSON.stringify((await db.load('demo')).tasks)).toBe(demoBefore)
  })
})
