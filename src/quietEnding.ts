import {currentTasks, dayForRoom, type Room} from './model'

// Recorded when completing tasks is what emptied Current on a room day. The marker
// stays on this device: backups carry tasks and decor only.
export interface QuietEnding {
  day: string
  historyId: string | null
}
export type QuietRoom = Room & {quiet?: QuietEnding}

function withoutQuiet<R extends QuietRoom>(room: R): R {
  if (!('quiet' in room)) return room
  const {quiet: _quiet, ...rest} = room
  return rest as R
}

// `today` is the real Singapore date of the user's action. Demo rooms use their own day.
export function recordQuietEnding<R extends QuietRoom>(before: R, after: R, today: string): R {
  const leaving = currentTasks(before.tasks, dayForRoom(before, today))
  const day = dayForRoom(after, today)
  // Restoring a backup or loading an example starts a new history. It never counts as completion.
  if ((before.historyId ?? null) !== (after.historyId ?? null)) return withoutQuiet(after)
  if (currentTasks(after.tasks, day).length) return withoutQuiet(after)
  // Current was already empty. Adding or editing upcoming work keeps the earlier outcome.
  if (!leaving.length) return after
  const completed = leaving.every(task => after.tasks.find(t => t.id === task.id)?.status === 'done')
  return completed ? {...after, quiet: {day, historyId: after.historyId ?? null}} : withoutQuiet(after)
}

export function showsQuietEnding(room: QuietRoom, day: string): boolean {
  const quiet = room.quiet
  return !!quiet && quiet.day === day && quiet.historyId === (room.historyId ?? null)
    && currentTasks(room.tasks, day).length === 0
}
