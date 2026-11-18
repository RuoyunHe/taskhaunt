import { describe, expect, it } from 'vitest'
import {
  age, createTask, currentTasks, editTask, exportRoom, localDay, readBackup, setStatus, shiftDay,
  type Room, type Task,
} from '../src/model'

const draft = {title: 'Review notes', category: 'study' as const, planDate: '2026-03-10'}

describe('Singapore calendar day', () => {
  it('rolls over at 16:00 UTC, which is midnight in Asia/Singapore', () => {
    expect(localDay(Date.parse('2026-03-10T15:59:59.999Z'))).toBe('2026-03-10')
    expect(localDay(Date.parse('2026-03-10T16:00:00.000Z'))).toBe('2026-03-11')
    expect(localDay(Date.parse('2025-12-31T16:00:00Z'))).toBe('2026-01-01')
  })
})

describe('one task across seven days', () => {
  it('stays one open task with growing age and never duplicates', () => {
    const task = createTask([], draft, 1_000, 'task-1')
    const tasks = [task]
    expect(currentTasks(tasks, shiftDay('2026-03-10', -1))).toHaveLength(0)
    for (let n = 0; n <= 7; n++) {
      const day = shiftDay('2026-03-10', n)
      const shown = currentTasks(tasks, day)
      expect(shown).toHaveLength(1)
      expect(shown[0].id).toBe('task-1')
      expect(age(day, task.planDate)).toBe(n)
    }
  })
})

describe('backup validation', () => {
  const base = (): Task[] => {
    const a = createTask([], draft, 1_000, 'a')
    const b = createTask([a], {...draft, category: 'home'}, 1_000, 'b')
    return [a, b]
  }
  const backup = (tasks: unknown[]) => ({schemaVersion: 1, timeZone: 'Asia/Singapore', tasks})

  it('accepts a valid backup', () => {
    expect(readBackup(backup(base()))).toHaveLength(2)
  })
  it('rejects duplicate IDs', () => {
    const [a] = base()
    expect(() => readBackup(backup([a, {...a, category: 'home'}]))).toThrow('invalid-backup')
  })
  it('rejects invalid dates', () => {
    const [a] = base()
    for (const planDate of ['2026-02-30', '2026-13-01', '2026-3-1', 'tomorrow', '', 20260310]) {
      expect(() => readBackup(backup([{...a, planDate}]))).toThrow('invalid-backup')
    }
  })
  it('rejects invalid dates when creating or editing a task', () => {
    const [a] = base()
    expect(() => createTask([], {...draft, planDate: '2026-02-30'})).toThrow('invalid-task')
    expect(() => editTask([a], 'a', {...draft, planDate: 'nope'})).toThrow('invalid-task')
  })
})

describe('round trip', () => {
  it('keeps an edited and completed task intact through export and restore', () => {
    let tasks = [createTask([], draft, 1_000, 'keep')]
    const seed = tasks[0].seed, slot = tasks[0].slot
    tasks = editTask(tasks, 'keep', {title: '  Review lecture notes  ', category: 'study', planDate: '2026-03-12'}, 2_000)
    tasks = setStatus(tasks, 'keep', 'done', 3_000)
    const room: Room = {space: 'personal', tasks}
    const restored = readBackup(JSON.parse(JSON.stringify(exportRoom(room))))
    expect(restored).toEqual(tasks)
    expect(restored[0]).toMatchObject({
      id: 'keep', title: 'Review lecture notes', planDate: '2026-03-12', status: 'done',
      createdAt: 1_000, updatedAt: 3_000, closedAt: 3_000, seed, slot,
    })
  })
})
