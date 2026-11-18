import {defaultDecor, readDecor, type RoomDecor} from './decor'
import type {FocusSession} from './focus'

export const areas = ['study', 'home', 'letters', 'keepsakes'] as const
export type Area = typeof areas[number]
export type Status = 'open' | 'done' | 'cancelled'
export type Space = 'demo' | 'personal'
export type Weather = 'quiet' | 'stirring' | 'haunted'
export type Scene = 'empty' | 'three' | 'eight' | 'backlog'
export type Locale = 'en' | 'zh'
export const zone = 'Asia/Singapore'
export const undoWindowMs = 12_000
export interface Task {
  id: string
  title: string
  category: Area
  status: Status
  planDate: string
  createdAt: number
  updatedAt: number
  closedAt: number | null
  slot: number
  seed: number
  editOperations?: Partial<Record<keyof Draft,string>>
}
export interface Room {
  space: Space
  historyId?: string
  tasks: Task[]
  decor?: RoomDecor
  focus?: FocusSession
  // Only example rooms have demo settings. Real rooms always follow the local day.
  demo?: { day: string; scene: Scene; appearance: 'auto' | Weather; customized?: boolean }
}
export type Draft = Pick<Task, 'title' | 'category' | 'planDate'>
export type Filter = 'now' | 'later' | 'done' | 'cancelled'
const calendar = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
export function localDay(now: number | Date = Date.now()): string {
  const parts=calendar.formatToParts(now)
  const part=(name:string)=>parts.find(p=>p.type===name)!.value
  return [part('year'),part('month'),part('day')].join('-')
}
const dayMs=86_400_000
export function validDay(day:unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day<'1000-01-01') return false
  const t=Date.parse(day+'T12:00:00Z')
  return Number.isFinite(t) && new Date(t).toISOString().slice(0,10)===day
}
export function shiftDay(day:string, amount:number):string {
  return new Date(Date.parse(day+'T12:00:00Z')+amount*dayMs).toISOString().slice(0,10)
}
export function age(day:string, planned:string):number {
  return Math.max(0, Math.round((Date.parse(day)-Date.parse(planned))/dayMs))
}
export function currentTasks(tasks:Task[],day:string):Task[] {
  return tasks.filter(t=>t.status==='open' && t.planDate<=day)
}
export function taskFilter(t:Task,day:string): Filter {
  return t.status==='open' ? (t.planDate>day?'later':'now') : t.status
}
function validDraft(d:Draft) {
  if (!d.title.trim() || d.title.trim().length>140 || !areas.includes(d.category) || !validDay(d.planDate)) throw new Error('invalid-task')
}
function assignSlot(tasks:Task[], area:Area, now:number, preferred?:number, except?:string) {
  const occupied=new Set(tasks.filter(t=>t.id!==except && t.category===area &&
    (t.status==='open'||(t.closedAt!==null && now-t.closedAt<undoWindowMs))).map(t=>t.slot))
  if (preferred!==undefined && !occupied.has(preferred)) return preferred
  let slot=0
  while (occupied.has(slot)) slot++
  return slot
}
export function createTask(tasks:Task[],draft:Draft,now=Date.now(),id=crypto.randomUUID() as string):Task {
  validDraft(draft)
  let seed=0
  for (const c of id) seed=(Math.imul(31,seed)+c.charCodeAt(0))>>>0
  return {id,title:draft.title.trim(),category:draft.category,planDate:draft.planDate,
    status:'open',createdAt:now,updatedAt:now,closedAt:null,slot:assignSlot(tasks,draft.category,now),seed}
}
export function editTask(tasks:Task[],id:string,draft:Draft,now=Date.now()):Task[] {
  validDraft(draft)
  return tasks.map(t=>t.id!==id?t:{...t,...draft,title:draft.title.trim(),updatedAt:now,
    slot:t.category===draft.category?t.slot:assignSlot(tasks,draft.category,now,undefined,id)})
}
export function setStatus(tasks:Task[],id:string,status:Status,now=Date.now()):Task[] {
  const target=tasks.find(t=>t.id===id)
  if(!target || target.status===status || (target.status!=='open' && status!=='open')) return tasks
  const slot=status==='open'?assignSlot(tasks,target.category,now,target.slot,id):target.slot
  return tasks.map(t=>t.id===id?{...t,status,updatedAt:now,closedAt:status==='open'?null:now,slot}:t)
}
export const fixtures:Record<string,[Area,string,string]> = {
  A:['study','Review machine learning','复习机器学习'],
  B:['study','Organize lecture notes','整理课程笔记'],
  C:['home','Fold the laundry','叠好洗净的衣服'],
  D:['home','Make the bed','整理床铺'],
  E:['letters','Reply to the project email','回复项目邮件'],
  F:['letters','Confirm the study group','确认小组会议'],
  G:['keepsakes','Sort the project files','整理项目素材'],
  H:['keepsakes','Back up the photos','备份照片'],
}
export function displayTitle(task:Task,language:Locale):string {
  const f=task.id.startsWith('sample-')?fixtures[task.id.slice(7)]:undefined
  return f && task.title===f[1] && language==='zh' ? f[2]:task.title
}
export function sampleRoom(scene:Scene,day:string):Room {
  const ids=scene==='empty'?[]:scene==='three'?['A','B','C']:Object.keys(fixtures)
  const offsets=[1,3,0,0,7,1,0,0]
  const tasks:Task[]=[]
  for (const [i,k] of ids.entries()) {
    const [category,title]=fixtures[k]
    const planDate=shiftDay(day,scene==='backlog'?-offsets[i]:0)
    // The demo calendar can run ahead of the clock used to save edits and undo.
    const createdAt=Math.min(Date.now()-ids.length+i,Date.parse(planDate+'T01:00:00Z')+i)
    tasks.push(createTask(tasks,{category,title,planDate},createdAt,'sample-'+k))
  }
  return {space:'demo',tasks,demo:{day,scene,appearance:'auto'}}
}
export function emptyRoom(space:Space):Room {
  return space==='demo'?sampleRoom('three',localDay()):{space:'personal',tasks:[]}
}
export function dayForRoom(room:Room,realDay:string) {
  return room.space==='demo' && room.demo ? room.demo.day:realDay
}

interface Backup {schemaVersion:1; timeZone:typeof zone; tasks:Task[]; decor?:RoomDecor}
export function exportRoom(room:Room):Backup {
  return {schemaVersion:1,timeZone:zone,decor:{...(room.decor??defaultDecor)},tasks:room.tasks.map(task=>{
    const {statusOperation: _localOperation, editOperations: _localEdits, ...portable} = task as Task & {statusOperation?:string}
    return portable
  })}
}
function timestamp(n:unknown): n is number {
  return typeof n==='number' && Number.isSafeInteger(n) && n>=0 && n<=8_640_000_000_000_000
}
export function readRoomBackup(value:unknown):Pick<Room,'tasks'|'decor'> {
  const tasks=readBackup(value)
  if(value && typeof value==='object' && 'decor' in value) return {tasks,decor:readDecor(value.decor)}
  return {tasks}
}
export function readBackup(value:unknown):Task[] {
  const invalid=():never=>{throw new Error('invalid-backup')}
  if(!value || typeof value!=='object') return invalid()
  const b=value as Partial<Backup>
  if(b.schemaVersion!==1||b.timeZone!==zone||!Array.isArray(b.tasks)) return invalid()
  const ids=new Set<string>(), slots=new Set<string>()
  return b.tasks.map(raw=>{
    if(!raw || typeof raw!=='object') return invalid()
    const {id,title,category,status,planDate,createdAt,updatedAt,closedAt,slot,seed}=raw
    if(typeof id!=='string'||!id.trim()||id.length>160||ids.has(id)||typeof title!=='string'||
      !title.trim()||title.length>140||!areas.includes(category)||!validDay(planDate)||
      !['open','done','cancelled'].includes(status)||!timestamp(createdAt)||!timestamp(updatedAt)||
      updatedAt<createdAt||!Number.isSafeInteger(slot)||slot<0||!Number.isSafeInteger(seed)||seed<0||
      (status==='open'?closedAt!==null:(!timestamp(closedAt)||closedAt<createdAt||closedAt>updatedAt))) return invalid()
    ids.add(id)
    const position=category+'-'+slot
    if(status==='open'){
      if(slots.has(position)) return invalid()
      slots.add(position)
    }
    return {id,title,category,status,planDate,createdAt,updatedAt,closedAt,slot,seed}
  })
}
