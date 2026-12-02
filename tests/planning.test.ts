import {describe, expect, it} from 'vitest'
import {
  createTask, currentTasks, editTask, exportRoom, nextOccurrence, readBackup, sampleRoom, shiftDay, taskFilter, waitingDays,
  type Draft, type Task,
} from '../src/model'
import {changeTaskStatus, mergeTaskEdit, undoTaskStatus} from '../src/taskChanges'
import {applyTaskSave, prepareSave} from '../src/pendingTaskSave'
import {applyStatusIntent, prepareStatus} from '../src/pendingStatus'
import {projectSeats} from '../src/seating'
import {weatherFromAges} from '../src/weather'
import {candleLength, lightFocus, relightFocus} from '../src/focus'

const today = '2026-11-24', tomorrow = shiftDay(today, 1)
const now = Date.parse(today + 'T04:00:00Z')
const draft = (title: string, planDate: string, extra: Partial<Draft> = {}): Draft => ({title, category: 'study', planDate, ...extra})
const room = (tasks: Task[]) => ({space: 'personal' as const, tasks})
const weather = (tasks: Task[], day: string) => weatherFromAges(currentTasks(tasks, day).map(t => waitingDays(t, day)))

describe('Tomorrow keeps the spirit and its wait', () => {
  const overdue = () => [createTask([], draft('Read chapter 4', shiftDay(today, -3)), now - 3 * 86_400_000, 'late')]

  it('moving a waiting task to tomorrow lists it under Upcoming and keeps its spirit and wait', () => {
    const moved = editTask(overdue(), 'late', draft('Read chapter 4', tomorrow), now, today)
    expect(moved[0]).toMatchObject({planDate: tomorrow, waitingSince: shiftDay(today, -3)})
    expect(currentTasks(moved, today).map(t => t.id)).toEqual(['late'])
    expect(taskFilter(moved[0], today)).toBe('later')
    expect(taskFilter(moved[0], tomorrow)).toBe('now')
    expect(waitingDays(moved[0], today)).toBe(3)
    expect(waitingDays(moved[0], tomorrow)).toBe(4)
  })
  it('moving it back to today, or tomorrow again, never resets the wait', () => {
    let tasks = editTask(overdue(), 'late', draft('Read chapter 4', tomorrow), now, today)
    tasks = editTask(tasks, 'late', draft('Read chapter 4', today), now + 1, today)
    expect(waitingDays(tasks[0], today)).toBe(3)
    tasks = editTask(tasks, 'late', draft('Read chapter 4', shiftDay(today, 2)), now + 2, today)
    expect(waitingDays(tasks[0], tomorrow)).toBe(4)
  })
  it('rescheduling leaves the haunting as it was', () => {
    const tasks = sampleRoom('backlog', today).tasks
    const before = weather(tasks, today)
    let moved = tasks
    for (const t of tasks) moved = editTask(moved, t.id, {title: t.title, category: t.category, planDate: tomorrow}, now, today)
    expect(before).toBe('haunted')
    expect(weather(moved, today)).toBe(before)
    expect(currentTasks(moved, today)).toHaveLength(tasks.length)
  })
  it('keeps every seat in place when a whole corner is moved to tomorrow', () => {
    const tasks = sampleRoom('eight', today).tasks
    const start = projectSeats(tasks, today, undefined, now)
    let moved = tasks
    for (const t of tasks) moved = editTask(moved, t.id, {title: t.title, category: t.category, planDate: tomorrow}, now, today)
    const after = projectSeats(moved, today, start.assignment, now)
    expect(after.seated.map(s => [s.task.id, s.seat])).toEqual(start.seated.map(s => [s.task.id, s.seat]))
  })
  it('uses the demo calendar when the edit commits in the demo room', () => {
    const demo = sampleRoom('backlog', today)
    const late = demo.tasks.find(t => t.id === 'sample-E')!
    const intent = prepareSave('demo', 'demo', null, {title: late.title, category: late.category, planDate: tomorrow}, late)
    const saved = applyTaskSave(demo, intent)
    expect(saved.task).toMatchObject({planDate: tomorrow, waitingSince: late.planDate})
    expect(waitingDays(saved.task, today)).toBe(7)
  })
  it('a task created for a later day still waits for its own day', () => {
    const tasks = [createTask([], draft('Plan the trip', tomorrow), now, 'later')]
    expect(currentTasks(tasks, today)).toEqual([])
    expect(taskFilter(tasks[0], today)).toBe('later')
    expect(waitingDays(tasks[0], shiftDay(today, 3))).toBe(2)
  })
  it('backups carry the wait, and reject a wait that starts after the plan date', () => {
    const tasks = editTask(overdue(), 'late', draft('Read chapter 4', tomorrow), now, today)
    const restored = readBackup(JSON.parse(JSON.stringify(exportRoom(room(tasks)))))
    expect(restored[0].waitingSince).toBe(shiftDay(today, -3))
    const bad = exportRoom(room(tasks))
    bad.tasks[0] = {...bad.tasks[0], waitingSince: shiftDay(tomorrow, 1)}
    expect(() => readBackup(bad)).toThrow('invalid-backup')
  })
})

describe('repeating tasks', () => {
  it('plans the next date one day or one week after the day it was completed', () => {
    expect(nextOccurrence(today, 'daily')).toBe(tomorrow)
    expect(nextOccurrence(today, 'weekly')).toBe(shiftDay(today, 7))
  })
  // 1 March 2027 is a Monday and 7 March a Sunday.
  const completeOn = (planDate: string, repeat: 'daily' | 'weekly', day: string) => {
    const at = Date.parse(day + 'T04:00:00Z')
    const task = createTask([], draft('Water the plants', planDate, {repeat}), at - 1, 'plants')
    return changeTaskStatus([task], 'plants', 'done', at, 'op', day).tasks.find(t => t.id === 'op-next')!.planDate
  }
  it('a weekly task finished on Sunday comes back the next Sunday, late or early', () => {
    expect(completeOn('2027-03-01', 'weekly', '2027-03-07')).toBe('2027-03-14')
    expect(completeOn('2027-03-08', 'weekly', '2027-03-07')).toBe('2027-03-14')
    expect(completeOn('2027-03-07', 'weekly', '2027-03-07')).toBe('2027-03-14')
  })
  it('a daily task comes back the day after it was finished, late or early', () => {
    expect(completeOn('2027-03-01', 'daily', '2027-03-03')).toBe('2027-03-04')
    expect(completeOn('2027-03-05', 'daily', '2027-03-03')).toBe('2027-03-04')
  })
  it('a completion that commits later is dated by the Singapore day of the tap', () => {
    const tappedAt = Date.parse('2027-03-07T15:59:59Z')   // Sunday 23:59:59 in Singapore
    const plants = createTask([], draft('Water the plants', '2027-03-01', {repeat: 'weekly'}), tappedAt - 1, 'plants')
    const intent = prepareStatus(room([plants]), plants, 'done', tappedAt)
    const applied = applyStatusIntent(room([plants]), intent)
    expect(applied.room.tasks.find(t => t.id !== 'plants')?.planDate).toBe('2027-03-14')
  })
  it('completing one creates the next as its own task, without a spirit until its day', () => {
    const plants = createTask([], draft('Water the plants', today, {repeat: 'weekly', category: 'home'}), now, 'plants')
    const {tasks} = changeTaskStatus([plants], 'plants', 'done', now + 1, 'op-1', today)
    const next = tasks.find(t => t.id === 'op-1-next')!
    expect(tasks.find(t => t.id === 'plants')).toMatchObject({status: 'done', nextId: 'op-1-next'})
    expect(next).toMatchObject({title: 'Water the plants', category: 'home', repeat: 'weekly', status: 'open', planDate: shiftDay(today, 7)})
    expect(next.seed).not.toBe(plants.seed)
    expect(currentTasks(tasks, today)).toEqual([])
    expect(projectSeats(tasks, shiftDay(today, 7), undefined, now).seated.map(s => s.task.id)).toEqual(['op-1-next'])
  })
  it('undo withdraws an untouched next copy, so completing again creates exactly one', () => {
    const plants = createTask([], draft('Water the plants', today, {repeat: 'daily'}), now, 'plants')
    const done = changeTaskStatus([plants], 'plants', 'done', now + 1, 'op-1', today)
    const undone = undoTaskStatus(done.tasks, done.undo!, now + 2, 'op-2', today)
    expect(undone.map(t => t.id)).toEqual(['plants'])
    expect(undone[0]).not.toHaveProperty('nextId')
    const again = changeTaskStatus(undone, 'plants', 'done', now + 3, 'op-3', today).tasks
    expect(again.filter(t => t.status === 'open').map(t => t.id)).toEqual(['op-3-next'])
  })
  it('restoring an old completion keeps a copy that has arrived or was edited, and never adds a second', () => {
    const plants = createTask([], draft('Water the plants', today, {repeat: 'daily'}), now, 'plants')
    const done = changeTaskStatus([plants], 'plants', 'done', now + 1, 'op-1', today).tasks
    const restored = changeTaskStatus(done, 'plants', 'open', now + 86_400_000, 'op-2', tomorrow).tasks
    expect(restored.map(t => t.id)).toEqual(['plants', 'op-1-next'])
    const twice = changeTaskStatus(restored, 'plants', 'done', now + 86_400_001, 'op-3', tomorrow).tasks
    expect(twice.filter(t => t.status === 'open').map(t => t.id)).toEqual(['op-1-next'])

    const edited = mergeTaskEdit(done, done[1], {...draft('Water the ferns', tomorrow), repeat: 'daily'}, now + 2, 'edit', today)
    expect(changeTaskStatus(edited, 'plants', 'open', now + 3, 'op-4', today).tasks.map(t => t.id)).toEqual(['plants', 'op-1-next'])
  })
  it('cancelling a repeating task ends the rhythm', () => {
    const plants = createTask([], draft('Water the plants', today, {repeat: 'daily'}), now, 'plants')
    expect(changeTaskStatus([plants], 'plants', 'cancelled', now + 1, 'op-1', today).tasks).toHaveLength(1)
  })
  it('the repeat choice is an edited field like any other, and travels in backups', () => {
    const base = createTask([], draft('Groceries', today), now, 'g')
    const weekly = mergeTaskEdit([base], base, draft('Groceries', today, {repeat: 'weekly'}), now + 1, 'a', today)
    expect(weekly[0].repeat).toBe('weekly')
    expect(() => mergeTaskEdit(weekly, base, draft('Groceries', today, {repeat: 'daily'}), now + 2, 'b', today)).toThrow('fields')
    expect(mergeTaskEdit(weekly, weekly[0], draft('Groceries', today), now + 3, 'c', today)[0]).not.toHaveProperty('repeat')
    expect(readBackup(JSON.parse(JSON.stringify(exportRoom(room(weekly)))))[0].repeat).toBe('weekly')
    const bad = exportRoom(room(weekly))
    bad.tasks[0] = {...bad.tasks[0], repeat: 'hourly' as never}
    expect(() => readBackup(bad)).toThrow('invalid-backup')
  })
})

describe('another candle', () => {
  it('relights only after the candle burns down, for the same task', () => {
    const tasks = [createTask([], draft('Draft the essay', today), now, 'essay')]
    const lit = lightFocus(room(tasks), 'essay', today, now, 'c1')
    expect(relightFocus(lit, lit.focus!, today, now + 60_000, 'c2')).toBe(lit)
    const again = relightFocus(lit, lit.focus!, today, now + candleLength, 'c2')
    expect(again.focus).toEqual({id: 'c2', taskId: 'essay', until: now + 2 * candleLength, remaining: candleLength})
    expect(relightFocus(again, lit.focus!, today, now + 2 * candleLength, 'c3')).toBe(again)
  })
  it('burns beside a spirit planned again for tomorrow', () => {
    const tasks = editTask([createTask([], draft('Draft the essay', today), now, 'essay')], 'essay', draft('Draft the essay', tomorrow), now, today)
    expect(lightFocus(room(tasks), 'essay', today, now, 'c1').focus?.taskId).toBe('essay')
  })
})
