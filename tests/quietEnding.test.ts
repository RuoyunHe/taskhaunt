import 'fake-indexeddb/auto'
import {afterEach, beforeEach, describe, expect, it} from 'vitest'
import {RoomStore} from '../src/storage'
import {createTask, currentTasks, editTask, localDay, setStatus, shiftDay, type Room} from '../src/model'
import {showsQuietEnding} from '../src/quietEnding'

const today = localDay(), tomorrow = shiftDay(today, 1)
let db: RoomStore
beforeEach(() => { db = new RoomStore('TaskHaunt-quiet-' + Math.random()) })
afterEach(async () => { await db.delete() })

const add = (title: string, planDate = today) => (room: Room) =>
  ({...room, tasks: [...room.tasks, createTask(room.tasks, {title, category: 'study', planDate})]})
const id = (room: Room, title: string) => room.tasks.find(task => task.title === title)!.id
async function reopened() {
  const fresh = new RoomStore(db.name)
  try { return await fresh.load('personal') } finally { fresh.close() }
}

describe('quiet ending', () => {
  it('postponing the last current task keeps its spirit, so the room is not quiet until it is completed', async () => {
    await db.change('personal', add('Draft the report'))
    let room = await db.change('personal', add('Return library books'))
    room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Draft the report'), 'done')}))
    room = await db.change('personal', r => ({...r, tasks: editTask(r.tasks, id(r, 'Return library books'),
      {title: 'Return library books', category: 'study', planDate: tomorrow}, Date.now(), today)}))
    expect(currentTasks(room.tasks, today).map(t => t.title)).toEqual(['Return library books'])
    expect(showsQuietEnding(room, today)).toBe(false)
    expect(showsQuietEnding(await reopened(), today)).toBe(false)
    room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Return library books'), 'done')}))
    expect(showsQuietEnding(room, today)).toBe(true)
  })

  it('completing the last current task stays quiet with tomorrow planned, and after reopening that day', async () => {
    await db.change('personal', add('Plan the essay', tomorrow))
    await db.change('personal', add('Water the plants'))
    let room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Water the plants'), 'done')}))
    expect(showsQuietEnding(room, today)).toBe(true)
    expect(showsQuietEnding(await reopened(), today)).toBe(true)
    room = await db.change('personal', add('Outline chapter two', tomorrow))
    expect(showsQuietEnding(room, today)).toBe(true)
    expect(showsQuietEnding(room, tomorrow)).toBe(false)
  })

  it('cancelling the last task, a new current task or undo leaves the ordinary state', async () => {
    await db.change('personal', add('Fold the towels'))
    let room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Fold the towels'), 'cancelled')}))
    expect(showsQuietEnding(room, today)).toBe(false)
    room = await db.change('personal', add('Sweep the porch'))
    room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Sweep the porch'), 'done')}))
    expect(showsQuietEnding(room, today)).toBe(true)
    room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Sweep the porch'), 'open')}))
    expect(room).not.toHaveProperty('quiet')
    room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Sweep the porch'), 'cancelled')}))
    expect(showsQuietEnding(room, today)).toBe(false)
  })

  it('a restored backup starts a new history and never counts as completing the last task', async () => {
    await db.change('personal', add('Send the letter'))
    let room = await db.change('personal', r => ({...r, tasks: setStatus(r.tasks, id(r, 'Send the letter'), 'done')}))
    room = await db.change('personal', r => ({...r, historyId: crypto.randomUUID()}))
    expect(showsQuietEnding(room, today)).toBe(false)
    room = await db.change('personal', add('Post the parcel'))
    const closed = setStatus(room.tasks, id(room, 'Post the parcel'), 'done')
    room = await db.change('personal', r => ({...r, tasks: closed, historyId: crypto.randomUUID()}))
    expect(showsQuietEnding(room, today)).toBe(false)
  })
})
