import {describe, expect, it} from 'vitest'
import {createTask, editTask, exportRoom, maxImageLength, readBackup, validImage, type Draft, type Task} from '../src/model'
import {changeTaskStatus, mergeTaskEdit, TaskConflict} from '../src/taskChanges'

// A 1 × 1 transparent PNG.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
const other = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
const today = '2026-11-24'
const now = Date.parse(today + 'T04:00:00Z')
const draft = (extra: Partial<Draft> = {}): Draft => ({title: 'Water the ferns', category: 'home', planDate: today, ...extra})
const room = (tasks: Task[]) => ({space: 'personal' as const, tasks})

describe('spirit images', () => {
  it('accepts only small PNG, JPEG and WebP data URLs', () => {
    expect(validImage(png)).toBe(true)
    expect(validImage(other)).toBe(true)
    expect(validImage('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==')).toBe(true)
    for (const bad of ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'https://example.com/ghost.png', 'javascript:alert(1)',
      'data:image/png;base64,not base64!', 'data:text/html;base64,PGgxPg==', 'data:image/png;base64,' + 'A'.repeat(maxImageLength), 42, null])
      expect(validImage(bad)).toBe(false)
  })
  it('a task keeps its image when created, can replace it, and goes back to the default when cleared', () => {
    const task = createTask([], draft({image: png}), now, 'ferns')
    expect(task.image).toBe(png)
    const replaced = editTask([task], 'ferns', draft({image: other}), now + 1, today)
    expect(replaced[0].image).toBe(other)
    const cleared = editTask(replaced, 'ferns', draft(), now + 2, today)
    expect(cleared[0]).not.toHaveProperty('image')
    expect(() => createTask([], draft({image: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='}), now)).toThrow('invalid-task')
  })
  it('is an edited field like any other, so another tab’s change is not lost', () => {
    const base = createTask([], draft(), now, 'ferns')
    const mine = mergeTaskEdit([base], base, draft({image: png}), now + 1, 'a', today)
    expect(mine[0].image).toBe(png)
    // A rename from a tab that never saw the image keeps it.
    const renamed = mergeTaskEdit(mine, base, draft({title: 'Water all the ferns'}), now + 2, 'b', today)
    expect(renamed[0]).toMatchObject({title: 'Water all the ferns', image: png})
    // Two tabs choosing different images is a conflict, as for any field.
    expect(() => mergeTaskEdit(mine, base, draft({image: other}), now + 3, 'c', today)).toThrow(TaskConflict)
  })
  it('a repeating task’s next visit keeps the image', () => {
    const plants = createTask([], draft({repeat: 'weekly', image: png}), now, 'plants')
    const next = changeTaskStatus([plants], 'plants', 'done', now + 1, 'op', today).tasks.find(t => t.id === 'op-next')!
    expect(next.image).toBe(png)
  })
  it('room backups carry the image and refuse a backup with an unsafe one', () => {
    const tasks = [createTask([], draft({image: png}), now, 'ferns'), createTask([], {title: 'Plain', category: 'study', planDate: today}, now, 'plain')]
    const backup = JSON.parse(JSON.stringify(exportRoom(room(tasks))))
    const restored = readBackup(backup)
    expect(restored[0].image).toBe(png)
    expect(restored[1]).not.toHaveProperty('image')
    backup.tasks[0].image = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+'
    expect(() => readBackup(backup)).toThrow('invalid-backup')
    backup.tasks[0].image = 'https://example.com/a.png'
    expect(() => readBackup(backup)).toThrow('invalid-backup')
  })
})
