import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import {liveQuery} from 'dexie'
import { Archive, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, CircleHelp, Feather, FlaskConical, Ghost, Globe2, House, LampDesk, LockKeyhole, NotebookPen, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import {age,createTask,currentTasks,dayForRoom,localDay,sampleRoom,shiftDay,undoWindowMs,validDay,type Area,type Draft,type Filter,type Locale,type Room,type Scene,type Space,type Status,type Task,type Weather} from './model'
import {changeTaskStatus,mergeTaskEdit,undoTaskStatus,TaskConflict,type UndoReceipt} from './taskChanges'
import {store} from './storage'
import {type SeatedRoom} from './seating'
import {useRoomSeats} from './useRoomSeats'
import {preference,remember} from './preferences'
import {atmosphere,weatherFromAges} from './weather'
import {formatDay,scenes,weatherNames,words} from './words'
import {RoomScene,needsLedgerFarewell,type Farewell} from './RoomScene'
import {Ledger} from './Ledger'
import {SpiritNotes} from './SpiritNotes'
import {BackupDialog,Dialog,Guide,TaskForm} from './Dialogs'
import {hasDemoEdits,withUserTasks} from './demoEdits'

type Modal='add'|'guide'|'backup'|Task|null
type Notice={message:string;reverse?:UndoReceipt;time:number}
function initialSpace():Space{
  const request=new URLSearchParams(location.search).get('room')
  return request==='demo'||request==='personal'?request:preference('space','demo')==='personal'?'personal':'demo'
}
export function App(){
  const [arrival,setArrival]=useState<Task>()
  const [space,setSpace]=useState<Space>(initialSpace),[locale,setLocale]=useState<Locale>(()=>preference('locale','en')==='zh'?'zh':'en')
  useEffect(()=>{document.documentElement.lang=locale==='en'?'en':'zh-CN';remember('locale',locale)},[locale])
  function switchSpace(next:Space,task?:Task){setArrival(task);remember('space',next);const u=new URL(location.href);u.searchParams.delete('room');history.replaceState(null,'',u);setSpace(next)}
  return <Workspace key={space} arrival={arrival} space={space} onSpace={switchSpace} locale={locale} onLocale={setLocale}/>
}
function Workspace({space,onSpace,arrival,locale,onLocale}:{space:Space;onSpace:(s:Space,task?:Task)=>void;arrival?:Task;locale:Locale;onLocale:Dispatch<SetStateAction<Locale>>}){
  const w=words(locale)
  const [room,setRoom]=useState<SeatedRoom|null>(null),[storageError,setStorageError]=useState(false),[realDay,setRealDay]=useState(localDay)
  const [filter,setFilter]=useState<Filter>(arrival&&arrival.planDate>realDay?'later':'now'),[selected,setSelected]=useState<string|null>(arrival?.id??null),[focusRow,setFocusRow]=useState(0)
  const [replacement,setReplacement]=useState<{scene:Scene;reset:boolean;snapshot:string}|null>(null)
  const [modal,setModal]=useState<Modal>(null),[leaving,setLeaving]=useState<Farewell[]>([]),[notice,setNotice]=useState<Notice|null>(null),[advanced,setAdvanced]=useState(false)
  const live=useRef(true),seq=useRef(0),epoch=useRef(0),inFlight=useRef(new Set<string>())
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let active=true;live.current=true
    const subscription=liveQuery(()=>store.rooms.get(space)).subscribe({next:r=>{if(active&&r){setRoom(r);setStorageError(false)}},error:()=>{if(active)setStorageError(true)}})
    void store.load(space).then(r=>{if(active)setRoom(prev=>prev??r)}).catch(()=>{if(active)setStorageError(true)})
    const date=()=>setRealDay(localDay()),timer=window.setInterval(date,15000)
    document.addEventListener('visibilitychange',date);window.addEventListener('focus',date)
    return ()=>{active=false;live.current=false;subscription.unsubscribe();clearInterval(timer);document.removeEventListener('visibilitychange',date);window.removeEventListener('focus',date)}
  },[space,reload])
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(null),notice.reverse?undoWindowMs:5500);return ()=>clearTimeout(timer)},[notice])
  const flash=(msg:string,reverse?:Notice['reverse'])=>setNotice({message:msg,reverse,time:++seq.current})
  function resetTransient(){epoch.current++;setSelected(null);setLeaving([]);setNotice(null);setFilter('now')}
  async function update(edit:(latest:Room)=>Room,onConflict?:(conflict:TaskConflict)=>void){
    try{const next=await store.change(space,edit);if(live.current){setRoom(next);setStorageError(false)}return true}
    catch(error){
      if(live.current){
        if(error instanceof TaskConflict){
          if(onConflict)onConflict(error)
          else flash(w('This task changed in another tab. Its latest state was kept.','其他页面修改了这件事，已保留最新状态。'))
        }else flash(w('Could not save. Your previous room is safe.','保存失败，之前的小屋仍在。'))
      }
      return false
    }
  }
  const day=room?dayForRoom(room,realDay):realDay,all=room?.tasks??[],current=currentTasks(all,day)
  const projection=useRoomSeats(room,day,setStorageError)
  const archive=filter==='done'||filter==='cancelled',isDemo=space==='demo'
  const weather=room?.demo&&room.demo.appearance!=='auto'?room.demo.appearance:weatherFromAges(current.map(t=>age(day,t.planDate)))
  function changeFilter(f:Filter){setSelected(null);setFilter(f)}
  function findTask(id:string){setFilter('now');setSelected(id);setFocusRow(x=>x+1)}
  function more(area:Area){const first=projection.overflow[area][0];if(first)findTask(first.id)}
  async function status(id:string,to:Status,expected?:Status,receipt?:UndoReceipt){
    if(inFlight.current.has(id))return
    inFlight.current.add(id);const operation=epoch.current
    const showInLedger=to==='done' && needsLedgerFarewell(id)
    let original:Task|undefined
    let undo:UndoReceipt|undefined
    const ok=await update(r=>{
      const t=r.tasks.find(x=>x.id===id)
      if(!receipt&&(!t||(expected&&t.status!==expected)))return r
      const changed=receipt?{tasks:undoTaskStatus(r.tasks,receipt),undo:undefined}:changeTaskStatus(r.tasks,id,to)
      const {tasks}=changed
      undo=changed.undo
      if(tasks===r.tasks)return r
      original=t;return {...r,tasks}
    })
    inFlight.current.delete(id)
    if(!ok||!original||!live.current||operation!==epoch.current)return
    const t=original
    setSelected(v=>v===id?null:v)
    setLeaving(f=>f.filter(x=>x.task.id!==id))
    if(to==='done'&&t.planDate<=day){
      const token=++seq.current
      setLeaving(f=>[...f,{task:t,token,showInLedger}]);window.setTimeout(()=>{if(live.current)setLeaving(f=>f.filter(x=>x.token!==token))},atmosphere.farewellMs)
    }
    if(to==='open'){flash(w('Task restored.','任务已恢复。'));return}
    flash(to==='done'?w('Spirit put to rest.','这只幽灵释怀了。'):w('Task cancelled.','任务已取消。'),undo)
  }
  async function save(d:Draft,toPersonal=false){
    const editing=typeof modal==='object'&&modal!==null?modal:null,id=editing?.id??crypto.randomUUID()
    if(isDemo&&!editing&&toPersonal){
      try{
        const saved=await store.change('personal',r=>({...r,tasks:[...r.tasks,createTask(r.tasks,d,Date.now(),id)]}))
        if(live.current)onSpace('personal',saved.tasks.find(t=>t.id===id))
        return true
      }catch{return w('Could not save to My room. Your draft is still here.','保存到我的小屋失败，草稿仍在。')}
    }
    let conflict='',savedDate=d.planDate
    const ok=await update(r=>{
      const tasks=editing?mergeTaskEdit(r.tasks,editing,d):[...r.tasks,createTask(r.tasks,d,Date.now(),id)]
      savedDate=tasks.find(task=>task.id===id)!.planDate
      return withUserTasks(r,tasks)
    },error=>{
      conflict=error.reason==='fields'
        ? w('Another tab changed the same field. Your draft is still here. Reopen the task to see its latest values.','另一个页面改了相同的字段。草稿仍在，重新打开任务可查看最新内容。')
        : w('This task changed in another tab. Your draft is still here. Reopen its current entry before editing.','这件事在其他页面发生了变化。草稿仍在，请重新打开最新记录后编辑。')
    })
    if(ok&&live.current){setModal(null);setSelected(id);setFilter(savedDate>day?'later':'now');flash(editing?w('Task updated.','任务已修改。'):w('Task added.','任务已添加。'))}
    return conflict||ok
  }
  async function sample(scene:Scene,reset=false,approved?:string){
    let pending:string|undefined
    const ok=await update(r=>{
      if(hasDemoEdits(r)){
        const snapshot=JSON.stringify(r.tasks)
        if(snapshot!==approved){pending=snapshot;return r}
      }
      return sampleRoom(scene,reset?realDay:r.demo!.day)
    })
    if(!ok||!live.current)return
    if(pending!==undefined){setReplacement({scene,reset,snapshot:pending});return}
    setReplacement(null);resetTransient()
  }
  async function demoDay(next:string){if(!validDay(next))return;if(await update(r=>({...r,demo:{...r.demo!,day:next}}))&&live.current)resetTransient()}
  return <div className="app-shell"><header className="topbar"><div className="topbar-inner">
    <button className="brand" aria-label={w('TaskHaunt home','TaskHaunt 首页')} onClick={()=>changeFilter('now')}><img src={import.meta.env.BASE_URL+'mark.svg'} alt=""/><span>TaskHaunt</span></button>
    <nav aria-label={w('Main navigation','主导航')}><button className={!archive?'nav-active':''} onClick={()=>changeFilter('now')}><House size={17}/>{w('Room','小屋')}</button><button className={archive?'nav-active':''} onClick={()=>changeFilter('done')}><NotebookPen size={17}/>{w('Journal','手记')}</button></nav>
    <div className="top-actions"><button className="language" aria-label={w('Switch to Chinese','Switch to English')} onClick={()=>onLocale(locale==='en'?'zh':'en')}><Globe2 size={15}/>{locale==='en'?'中文':'EN'}</button><button className="guide-link" onClick={()=>setModal('guide')}><CircleHelp size={16}/><span>{w('Field guide','小屋指南')}</span></button></div>
  </div></header>
  <main><div className="masthead"><div><div className="date-line"><span className="date-rule"/><CalendarDays size={13}/>{formatDay(day,locale,true)}</div>
    <h1>{w('The living room','未了之事的小屋')}<span className="title-dot">.</span></h1>
    <p>{w('Every unfinished task leaves a little spirit here.','每件未完成的事，都在这间小屋留下一只幽灵。')}</p></div>
    <div className="workspace-switch" aria-label={w('Choose room','选择房间')}><button aria-pressed={isDemo} onClick={()=>onSpace('demo')}><FlaskConical size={16}/>{w('Demo room','演示房间')}</button><button aria-pressed={!isDemo} onClick={()=>onSpace('personal')}><House size={16}/>{w('My room','我的小屋')}</button></div>
  </div>
  {storageError&&<div role="alert" className="storage-error">{w('The browser could not open this room’s storage.','浏览器暂时无法打开小屋的数据。')} <button onClick={()=>{setStorageError(false);setReload(x=>x+1)}}>{w('Try again','重试')}</button></div>}
  {room?<><div className="workspace-grid"><div className="room-column">
    <RoomScene tasks={current} projection={projection} leaving={leaving} selected={selected} locale={locale} day={day} weather={weather} done={all.filter(t=>t.status==='done').length} onSelect={findTask} onMore={more}/>
    {isDemo&&room.demo&&<section className="demo-tools"><div className="tools-header"><div><span className="little-stamp"><FlaskConical size={16}/></span><h2>{w('Scene studies','场景对照')}</h2></div><button className={'tune-button '+(advanced?'on':'')} aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}><SlidersHorizontal size={14}/>{w('Tune','调校')}<ChevronDown size={13}/></button></div>
      <div className="scene-choices">{(Object.keys(scenes) as Scene[]).map(s=><button key={s} aria-pressed={s===room.demo!.scene&&!hasDemoEdits(room)} onClick={()=>void sample(s)}>{s==='empty'?<House/>:s==='three'?<Ghost/>:s==='eight'?<Sparkles/>:<CalendarDays/>}{w(...scenes[s])}</button>)}</div>
      {advanced&&<div className="tuning"><label>{w('Demo date','演示日期')}<input aria-label={w('Demo date','演示日期')} type="date" value={day} onChange={e=>void demoDay(e.target.value)}/></label><div className="day-buttons"><button aria-label={w('Previous day','前一天')} onClick={()=>void demoDay(shiftDay(day,-1))}><ArrowLeft size={16}/></button><button aria-label={w('Next day','后一天')} onClick={()=>void demoDay(shiftDay(day,1))}><ArrowRight size={16}/></button></div>
      <label>{w('Atmosphere','小屋气氛')}<select value={room.demo.appearance} onChange={e=>{const appearance=e.target.value as Weather|'auto';void update(r=>({...r,demo:{...r.demo!,appearance}}))}}><option value="auto">{w('Automatic','自动')}</option>{(Object.keys(weatherNames) as Weather[]).map(k=><option value={k} key={k}>{w(...weatherNames[k])}</option>)}</select></label>
      <button className="plain" onClick={()=>void sample('three',true)}><RotateCcw size={13}/>{w('Reset demo','重置演示')}</button></div>}
    </section>}</div>
    <div className="ledger-column"><Ledger leaving={leaving} tasks={all} filter={filter} day={day} locale={locale} selected={selected} focusRow={focusRow} onFilter={changeFilter} onSelect={id=>setSelected(s=>s===id?null:id)} onAdd={()=>setModal('add')} onEdit={setModal} onStatus={(t,s)=>void status(t.id,s,t.status)}/>
    {!archive&&<SpiritNotes tasks={current} selected={selected} locale={locale} onSelect={setSelected} onLocate={findTask}/>}</div>
  </div></>:!storageError&&<div className="loading" role="status"><LampDesk/>{w('Opening your room…','正在打开小屋…')}</div>}
  <footer><span><LockKeyhole size={13}/>{w('Saved on this device','保存在此设备')}<i>·</i>{w('Singapore time','新加坡时间')}</span><button onClick={()=>setModal('backup')} disabled={!room}><Archive size={14}/>{w('Room backup','小屋备份')}</button></footer>
  </main>
  {notice&&<div className="toast" role="status"><Check size={16}/><span>{notice.message}</span>{notice.reverse&&<button onClick={()=>void status(notice.reverse!.id,'open',notice.reverse!.status,notice.reverse)}><RotateCcw size={14}/>{w('Undo','撤销')}</button>}<button className="toast-close" aria-label={w('Dismiss','关闭提示')} onClick={()=>setNotice(null)}><X size={14}/></button></div>}
  {modal==='guide'&&<Guide locale={locale} onClose={()=>setModal(null)}/>}
  {replacement&&<Dialog title={w('Replace your demo edits?','替换你在演示房的修改？')} onClose={()=>setReplacement(null)}><div className="form"><p>{w('Loading this example replaces the entries in the Demo room, including your edits. Your personal tasks stay in My room.','加载样例会替换演示房间里的任务，包括你手写或修改的内容。个人任务保存在「我的小屋」。')}</p><div className="modal-actions"><button autoFocus className="secondary" onClick={()=>setReplacement(null)}>{w('Keep my edits','保留我的修改')}</button><button className="primary" onClick={()=>void sample(replacement.scene,replacement.reset,replacement.snapshot)}>{w('Replace demo','替换演示内容')}</button></div></div></Dialog>}
  {modal==='backup'&&room&&<BackupDialog room={room} locale={locale} onClose={()=>setModal(null)} onRestore={async tasks=>{const ok=await update(r=>({...withUserTasks(r,tasks),seats:undefined}));if(ok){resetTransient();setModal(null);flash(w('Backup restored.','备份已恢复。'))}return ok}}/>}
  {(modal==='add'||(typeof modal==='object'&&modal!==null))&&<TaskForm task={typeof modal==='object'&&modal!==null?modal:undefined} locale={locale} day={isDemo&&modal==='add'?realDay:day} demoDay={isDemo&&modal==='add'?day:undefined} onSave={save} onClose={()=>setModal(null)}/>}
  </div>
}
