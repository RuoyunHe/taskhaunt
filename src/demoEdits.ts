import {fixtures, type Room} from './model'

export function withUserTasks(room:Room, tasks:Room['tasks']):Room {
  return room.demo ? {...room,tasks,demo:{...room.demo,customized:true}} : {...room,tasks}
}

export function hasDemoEdits(room:Room):boolean {
  if (!room.demo) return false
  if (room.demo.customized) return true
  // Rooms from the first version have no edit flag. Preserve handwritten entries.
  return room.tasks.some(task=>{
    const original=task.id.startsWith('sample-')?fixtures[task.id.slice(7)]:undefined
    return !original || task.title!==original[1] || task.category!==original[0] || task.updatedAt!==task.createdAt
  })
}
