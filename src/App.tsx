import {useEffect,useRef,useState,type Dispatch,type MouseEvent,type SetStateAction} from 'react'
import {createPortal} from 'react-dom'
import {liveQuery} from 'dexie'
import { Archive, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, CircleHelp, Feather, FlaskConical, Ghost, Globe2, House, LampDesk, LockKeyhole, NotebookPen, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import {currentTasks,dayForRoom,hasArrived,localDay,sampleRoom,shiftDay,taskFilter,undoWindowMs,validDay,waitingDays,type Draft,type Filter,type Locale,type Room,type Scene,type Space,type Status,type Task,type Weather} from './model'
import {TaskConflict,type UndoReceipt} from './taskChanges'
import {commitSave,prepareSave,recoverTaskSaves,stageSave} from './pendingTaskSave'
import {commitStatus,prepareStatus,recoverStatuses,stageStatus} from './pendingStatus'
import {store} from './storage'
import {type SeatedRoom} from './seating'
import {useRoomSeats} from './useRoomSeats'
import {preference,remember} from './preferences'
import {atmosphere,weatherFromAges} from './weather'
import {formatDay,scenes,weatherNames,words} from './words'
import {RoomScene,needsLedgerFarewell,type Farewell} from './RoomScene'
import {Ledger} from './Ledger'
import {SpiritNotes} from './SpiritNotes'
import {BackupDialog,Dialog,Guide,TaskForm,type RecoveredDraft} from './Dialogs'
import {hasDemoEdits,withUserTasks} from './demoEdits'
import {DecorEditor} from './DecorEditor'
import {defaultDecor} from './decor'
import {adjustFocus,availableFocus,lightFocus,relightFocus,type FocusSession} from './focus'
import {FocusCandle,type CandleAction} from './FocusCandle'
import {showsQuietEnding} from './quietEnding'
import {AssistantConsent,AssistantStatus,useAssistantBridge,type AssistantLink} from './AssistantAccess'

type Modal='add'|'guide'|'backup'|'decor'|Task|null
type Notice={message:string;reverse?:UndoReceipt;time:number}
// My room is the app. The demo opens only on request, and its address keeps it open on reload.
function initialSpace():Space{
  return new URLSearchParams(location.search).get('room')==='demo'?'demo':'personal'
}
export function App(){
  const [arrival,setArrival]=useState<Task>()
  const [space,setSpace]=useState<Space>(initialSpace),[locale,setLocale]=useState<Locale>(()=>{
    const browserLanguage=navigator.languages?.[0]??navigator.language
    return preference('locale',/^zh\b/i.test(browserLanguage)?'zh':'en')==='zh'?'zh':'en'
  })
  useEffect(()=>{document.documentElement.lang=locale==='en'?'en':'zh-CN';remember('locale',locale)},[locale])
  // An assistant on this computer can manage My room once the user allows it. The bridge lives here,
  // above the room views, so switching to the demo room does not interrupt it.
  const assistant=useAssistantBridge()
  function switchSpace(next:Space,task?:Task){
    setArrival(task)
    const u=new URL(location.href)
    if(next==='demo')u.searchParams.set('room','demo');else u.searchParams.delete('room')
    history.replaceState(null,'',u);setSpace(next)
  }
  return <>
    <Workspace key={space} arrival={arrival} space={space} onSpace={switchSpace} locale={locale} onLocale={setLocale} assistant={assistant}/>
    {assistant.offer?.checked&&<AssistantConsent link={assistant} locale={locale}/>}
  </>
}
function Workspace({space,onSpace,arrival,locale,onLocale,assistant}:{space:Space;onSpace:(s:Space,task?:Task)=>void;arrival?:Task;locale:Locale;onLocale:Dispatch<SetStateAction<Locale>>;assistant:AssistantLink}){
  const w=words(locale)
  const [room,setRoom]=useState<SeatedRoom|null>(null),[storageError,setStorageError]=useState(false),[realDay,setRealDay]=useState(localDay)
  const [filter,setFilter]=useState<Filter>(arrival&&!hasArrived(arrival,realDay)?'later':'now'),[selected,setSelected]=useState<string|null>(arrival?.id??null),[focusRow,setFocusRow]=useState(0)
  const [replacement,setReplacement]=useState<{scene:Scene;reset:boolean;snapshot:string}|null>(null)
  const [modal,setModal]=useState<Modal>(null),[leaving,setLeaving]=useState<Farewell[]>([]),[notice,setNotice]=useState<Notice|null>(null),[advanced,setAdvanced]=useState(false)
  const [expandedDialog,setExpandedDialog]=useState<HTMLDialogElement|null>(null)
  const live=useRef(true),seq=useRef(0),epoch=useRef(0),inFlight=useRef(new Set<string>())
  const [reload,setReload]=useState(0),[recoveredDraft,setRecoveredDraft]=useState<RecoveredDraft>()
  const formHistory=useRef<string|null>(null),personalHistory=useRef<string|null>(null)
  const saveInFlight=useRef<Promise<boolean|string>|null>(null)
  const recovery=useRef<Promise<[Awaited<ReturnType<typeof recoverStatuses>>,Awaited<ReturnType<typeof recoverTaskSaves>>]>|null>(null)
  useEffect(()=>{
    let active=true;live.current=true
    let unsubscribe:(()=>void)|undefined
    void (async()=>{
      // React may restart an opening effect. Both instances must see the same
      // recovered draft or destination, even after the transaction clears its key.
      recovery.current??=Promise.all([recoverStatuses(space),recoverTaskSaves(space)])
      const [replay,saves]=await recovery.current
      if(!active)return
      recovery.current=null
      if(saves.arrival && !saves.failure){onSpace('personal',saves.arrival);return}
      const saved=await store.load(space)
      if(!active)return
      setRoom(saved)
      if(saves.failure){
        const {intent,error}=saves.failure
        const sameHistory=intent.historyId===(saved.historyId??null)
        const current=sameHistory && intent.baseline && saved.tasks.find(t=>t.id===intent.taskId && t.status==='open')
        const baseline=intent.baseline
        const draft=baseline && current ? {
          title:intent.draft.title===baseline.title?current.title:intent.draft.title,
          category:intent.draft.category===baseline.category?current.category:intent.draft.category,
          planDate:intent.draft.planDate===baseline.planDate?current.planDate:intent.draft.planDate,
          repeat:intent.draft.repeat===baseline.repeat?current.repeat:intent.draft.repeat,
          image:intent.draft.image===baseline.image?current.image:intent.draft.image,
        } : intent.draft
        if(space==='demo' && intent.destination==='personal'){
          personalHistory.current=(await store.rooms.get('personal'))?.historyId??null
          if(!active)return
        }
        formHistory.current=saved.historyId??null
        const message=baseline&&!current
          ? w('The original task changed. You can save this draft as a new task.','原任务已变更，可以将草稿另存为新的任务。')
          : saveError(error,intent.destination!==space,true)
        setRecoveredDraft({draft,toPersonal:intent.destination==='personal',message})
        setModal(current||'add')
      }
      if(replay==='failed')flash(w('A pending task change could not be saved. Please try again.','上次任务变更未能保存，请重试。'))
      if(replay==='superseded')flash(w('This task changed since your last action. Its latest state was kept.','这件事后来又有变动，已保留最新状态。'))
      const subscription=liveQuery(()=>store.rooms.get(space)).subscribe({next:r=>{if(active&&r){setRoom(r);setStorageError(false)}},error:()=>{if(active)setStorageError(true)}})
      unsubscribe=()=>subscription.unsubscribe()
    })().catch(()=>{if(active)setStorageError(true)})
    const date=()=>setRealDay(localDay()),timer=window.setInterval(date,15000)
    document.addEventListener('visibilitychange',date);window.addEventListener('focus',date)
    return ()=>{active=false;live.current=false;unsubscribe?.();clearInterval(timer);document.removeEventListener('visibilitychange',date);window.removeEventListener('focus',date)}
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
  const weather=room?.demo&&room.demo.appearance!=='auto'?room.demo.appearance:weatherFromAges(current.map(t=>waitingDays(t,day)))
  function changeFilter(f:Filter){setSelected(null);setFilter(f)}
  // A spirit's task may be in Current or, after Tomorrow, in Upcoming. Open the tab it is in.
  function findTask(id:string){
    const task=all.find(t=>t.id===id)
    setFilter(task&&task.status==='open'?taskFilter(task,day):'now');setSelected(id);setFocusRow(x=>x+1)
  }
  async function status(id:string,to:Status,expected?:Status,receipt?:UndoReceipt,focusId?:string){
    if(!room||inFlight.current.has(id))return
    const baseline=room.tasks.find(task=>task.id===id)
    if(!baseline||(expected&&baseline.status!==expected)){
      if(receipt)flash(w('This task changed in another tab. Its latest state was kept.','其他页面修改了这件事，已保留最新状态。'))
      return
    }
    const actionAt=Date.now()
    inFlight.current.add(id);const operation=epoch.current
    const showInLedger=to==='done' && needsLedgerFarewell(id)
    let result:Awaited<ReturnType<typeof commitStatus>>
    try{
      const intent=prepareStatus(room,baseline,to,actionAt,receipt,focusId)
      stageStatus(space,intent)
      result=await commitStatus(space,intent)
    }catch{
      if(live.current)flash(w('Could not save. Your previous room is safe.','保存失败，之前的小屋仍在。'))
      return
    }finally{inFlight.current.delete(id)}
    if(!live.current||operation!==epoch.current)return
    setRoom(result.room);setStorageError(false)
    if(result.state==='superseded'){
      flash(w('This task changed in another tab. Its latest state was kept.','其他页面修改了这件事，已保留最新状态。'))
      return
    }
    if(!result.original)return
    const t=result.original
    setSelected(v=>v===id?null:v)
    setLeaving(f=>f.filter(x=>x.task.id!==id))
    if(to==='done'&&hasArrived(t,day)){
      const token=++seq.current
      setLeaving(f=>[...f,{task:t,token,seat:projection.assignment[t.id]?.seat,showInLedger}]);window.setTimeout(()=>{if(live.current)setLeaving(f=>f.filter(x=>x.token!==token))},atmosphere.farewellMs)
    }
    if(to==='open'){flash(w('Task restored.','任务已恢复。'));return}
    const nextId=result.room.tasks.find(x=>x.id===id)?.nextId
    const next=to==='done'&&nextId!==t.nextId?result.room.tasks.find(x=>x.id===nextId):undefined
    flash(to==='done'?w('Spirit put to rest.','这只幽灵释怀了。')+(next?w(' The next one is planned for '+formatDay(next.planDate,locale)+'.',' 下一次安排在 '+formatDay(next.planDate,locale)+'。'):'')
      :w('Task cancelled.','任务已取消。'),result.undo)
  }
  // One tap from the selected row. The task moves between Current and Upcoming, and keeps its
  // spirit, its seat and its waiting days.
  const rescheduling=useRef(false)
  async function reschedule(task:Task,planDate:string){
    if(!room||rescheduling.current||inFlight.current.has(task.id))return
    rescheduling.current=true
    const intent=prepareSave(space,space,room.historyId??null,{title:task.title,category:task.category,planDate,repeat:task.repeat,image:task.image},task)
    stageSave(intent)
    try{
      const {room:next}=await commitSave(intent)
      if(!live.current)return
      setRoom(next);setStorageError(false)
      flash(planDate>day?(planDate===shiftDay(day,1)?w('Moved to Upcoming for tomorrow. Its spirit keeps its seat and keeps waiting.','已移到「未来」，明天再做。幽灵留在原位，继续等待。'):w('Moved to Upcoming for '+formatDay(planDate,locale)+'. Its spirit keeps its seat and keeps waiting.','已移到「未来」，'+formatDay(planDate,locale)+' 再做。幽灵留在原位，继续等待。'))
        :w('Back in Current for today.','已移回「当前」，今天做。'))
    }catch(error){
      if(live.current)flash(error instanceof TaskConflict?w('This task changed in another tab. Its latest state was kept.','其他页面修改了这件事，已保留最新状态。'):w('Could not save. Your previous room is safe.','保存失败，之前的小屋仍在。'))
    }finally{rescheduling.current=false}
  }
  async function openTaskForm(task?:Task){
    const history=room?.historyId??null
    if(isDemo && !task){
      try{personalHistory.current=(await store.rooms.get('personal'))?.historyId??null}
      catch{flash(w('Could not open My room. Please try again.','暂时无法打开我的小屋，请重试。'));return}
      if(!live.current)return
    }
    formHistory.current=history;setRecoveredDraft(undefined);setModal(task??'add')
  }
  function saveError(error:unknown,toPersonal:boolean,recovered=false){
    if(error instanceof TaskConflict){
      if(recovered)return w('Another tab changed this task or room. Review your draft before saving again.','其他页面修改了任务或房间，请检查草稿后再保存。')
      return error.reason==='fields'
        ? w('Another tab changed the same field. Your draft is still here. Reopen the task to see its latest values.','另一个页面改了相同的字段。草稿仍在，重新打开任务可查看最新内容。')
        : w('This task or room changed in another tab. Your draft is still here. Reopen the form to use the latest room.','其他页面修改了任务或房间。草稿仍在，重新打开表单即可使用最新房间。')
    }
    return toPersonal?w('Could not save to My room. Your draft is still here.','保存到我的小屋失败，草稿仍在。')
      :w('Could not save your task. Your draft is here to retry.','任务未能保存。草稿仍在这里，可以重试。')
  }
  function save(d:Draft,toPersonal=false):Promise<boolean|string>{
    if(saveInFlight.current)return saveInFlight.current
    const editing=typeof modal==='object'&&modal!==null?modal:undefined
    const destination=isDemo&&!editing&&toPersonal?'personal':space
    const history=destination!==space?personalHistory.current:modal!==null?formHistory.current:room?.historyId??null
    const intent=prepareSave(space,destination,history,d,editing)
    stageSave(intent)
    const pending=commitSave(intent).then(({room:next,task})=>{
      if(live.current){
        if(destination!==space){onSpace(destination,task);return true}
        setRoom(next);setStorageError(false);setModal(null);setSelected(task.id);setFilter(taskFilter(task,day))
        flash(editing?w('Task updated.','任务已修改。'):w('Task added.','任务已添加。'))
      }
      return true
    }).catch((error:unknown)=>saveError(error,destination!==space)).finally(()=>{saveInFlight.current=null})
    saveInFlight.current=pending
    return pending
  }
  async function sample(scene:Scene,reset=false,approved?:string){
    let pending:string|undefined
    const ok=await update(r=>{
      if(hasDemoEdits(r)){
        const snapshot=JSON.stringify(r.tasks)
        if(snapshot!==approved){pending=snapshot;return r}
      }
      return {...sampleRoom(scene,reset?realDay:r.demo!.day),historyId:crypto.randomUUID(),decor:r.decor}
    })
    if(!ok||!live.current)return
    if(pending!==undefined){setReplacement({scene,reset,snapshot:pending});return}
    setReplacement(null);resetTransient()
  }
  async function demoDay(next:string){if(!validDay(next))return;if(await update(r=>({...r,demo:{...r.demo!,day:next}}))&&live.current)resetTransient()}
  const session=room&&availableFocus(room,day)
  const focusedTask=session?current.find(task=>task.id===session.taskId):undefined
  const [focusRequest,setFocusRequest]=useState<string|null>(null)
  useEffect(()=>{
    if(!focusRequest||focusRequest!==session?.id)return
    const candle=document.getElementById('focus-candle')
    candle?.focus({preventScroll:true})
    candle?.scrollIntoView({block:'nearest',behavior:'instant'})
    setFocusRequest(null)
  },[focusRequest,session?.id])
  async function focusOn(taskId:string){
    if(session){setFocusRequest(session.id);return}
    const requestedAt=Date.now()
    let savedId:string|undefined
    const ok=await update(r=>{
      const today=dayForRoom(r,localDay(requestedAt))
      const next=lightFocus(r,taskId,today,requestedAt,crypto.randomUUID())
      savedId=availableFocus(next,today)?.id
      return next
    })
    if(ok&&savedId&&live.current)setFocusRequest(savedId)
  }
  async function changeFocus(expected:FocusSession,action:CandleAction){
    const requestedAt=Date.now()
    if(action!=='relight')return update(r=>adjustFocus(r,expected,action,requestedAt))
    let lit:string|undefined
    const ok=await update(r=>{
      const next=relightFocus(r,expected,dayForRoom(r,localDay(requestedAt)),requestedAt,crypto.randomUUID())
      lit=next.focus?.id!==expected.id?next.focus?.id:undefined
      return next
    })
    // The new candle replaces the old one, so keyboard focus moves to it.
    if(ok&&lit&&live.current)setFocusRequest(lit)
    return ok
  }
  function skipToLedger(event:MouseEvent){
    event.preventDefault()
    const ledger=document.getElementById('task-ledger')
    ledger?.focus({preventScroll:true});ledger?.scrollIntoView({block:'start',behavior:'instant'})
  }
  const toast=notice&&<div className="toast" role="status"><Check size={16}/><span>{notice.message}</span>{notice.reverse&&<button onClick={()=>void status(notice.reverse!.id,'open',notice.reverse!.status,notice.reverse)}><RotateCcw size={14}/>{w('Undo','撤销')}</button>}<button className="toast-close" aria-label={w('Dismiss','关闭提示')} onClick={()=>setNotice(null)}><X size={14}/></button></div>
  return <div className="app-shell" data-atmosphere={weather} data-room={space}>
  <a className="skip-link" href="#task-ledger" onClick={skipToLedger}>{w('Skip to task ledger','跳到任务簿')}</a>
  <header className="topbar"><div className="topbar-inner">
    <button className="brand" aria-label={w('TaskHaunt home','TaskHaunt 首页')} onClick={()=>changeFilter('now')}><img src={import.meta.env.BASE_URL+'mark.svg'} alt=""/><span>TaskHaunt</span></button>
    <nav aria-label={w('Main navigation','主导航')}><button className={!archive?'nav-active':''} onClick={()=>changeFilter('now')}><House size={17}/>{w('Room','小屋')}</button><button className={archive?'nav-active':''} onClick={()=>changeFilter('done')}><NotebookPen size={17}/>{w('Journal','手记')}</button></nav>
    <div className="top-actions">{!isDemo&&<button className="demo-link" aria-label={w('Demo room','演示房间')} onClick={()=>onSpace('demo')}><FlaskConical size={15}/><span>{w('Demo','演示')}</span></button>}
      <button className="language" aria-label={w('Switch to Chinese','Switch to English')} onClick={()=>onLocale(locale==='en'?'zh':'en')}><Globe2 size={15}/>{locale==='en'?'中文':'EN'}</button><button className="guide-link" aria-label={w('Field guide','小屋指南')} onClick={()=>setModal('guide')}><CircleHelp size={16}/><span>{w('Field guide','小屋指南')}</span></button></div>
  </div></header>
  <main><div className="masthead"><div><div className="date-line"><span className="date-rule"/><CalendarDays size={13}/>{formatDay(day,locale,true)}</div>
    <h1>{w('The living room','未了之事的小屋')}<span className="title-dot">.</span></h1>
    <p>{w('Every unfinished task leaves a little spirit here.','每件未完成的事，都在这间小屋留下一只幽灵。')}</p></div>
  </div>
  {isDemo&&<div className="demo-notice" role="note"><FlaskConical size={16} aria-hidden="true"/>
    <p><strong>{w('You’re in the demo room.','你在演示房间。')}</strong> {w('Sample tasks on a practice calendar. Your own tasks stay in My room.','这里是示例任务和练习用的日历，你自己的任务都在「我的小屋」。')}</p>
    <button onClick={()=>onSpace('personal')}><House size={15}/>{w('My room','我的小屋')}</button></div>}
  {storageError&&<div role="alert" className="storage-error">{w('The browser could not open this room’s storage.','浏览器暂时无法打开小屋的数据。')} <button onClick={()=>{setStorageError(false);setReload(x=>x+1)}}>{w('Try again','重试')}</button></div>}
  {room?<><div className="workspace-grid"><div className="room-column">
    <RoomScene tasks={current} projection={projection} leaving={leaving} selected={selected} locale={locale} day={day} weather={weather} done={all.filter(t=>t.status==='done').length} onSelect={id=>setSelected(id)} onLocate={findTask} onFocus={id=>void focusOn(id)} onComplete={id=>void status(id,'done','open')} onExpandedDialog={setExpandedDialog} focusing={!!session} decor={room.decor??defaultDecor} onDecorate={()=>setModal('decor')} focus={session??undefined}/>
    {session&&focusedTask&&<FocusCandle key={session.id} session={session} task={focusedTask} locale={locale} onChange={changeFocus} onFinish={()=>status(focusedTask.id,'done','open',undefined,session.id)}/>}
    {isDemo&&room.demo&&<section className="demo-tools"><div className="tools-header"><div><span className="little-stamp"><FlaskConical size={16}/></span><h2>{w('Scene studies','场景对照')}</h2></div><button className={'tune-button '+(advanced?'on':'')} aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}><SlidersHorizontal size={14}/>{w('Tune','调校')}<ChevronDown size={13}/></button></div>
      <div className="scene-choices">{(Object.keys(scenes) as Scene[]).map(s=><button key={s} aria-pressed={s===room.demo!.scene&&!hasDemoEdits(room)} onClick={()=>void sample(s)}>{s==='empty'?<House/>:s==='three'?<Ghost/>:s==='eight'?<Sparkles/>:<CalendarDays/>}{w(...scenes[s])}</button>)}</div>
      {advanced&&<div className="tuning"><label>{w('Demo date','演示日期')}<input aria-label={w('Demo date','演示日期')} type="date" value={day} onChange={e=>void demoDay(e.target.value)}/></label><div className="day-buttons"><button aria-label={w('Previous day','前一天')} onClick={()=>void demoDay(shiftDay(day,-1))}><ArrowLeft size={16}/></button><button aria-label={w('Next day','后一天')} onClick={()=>void demoDay(shiftDay(day,1))}><ArrowRight size={16}/></button></div>
      <label>{w('Atmosphere','小屋气氛')}<select value={room.demo.appearance} onChange={e=>{const appearance=e.target.value as Weather|'auto';void update(r=>({...r,demo:{...r.demo!,appearance}}))}}><option value="auto">{w('Automatic','自动')}</option>{(Object.keys(weatherNames) as Weather[]).map(k=><option value={k} key={k}>{w(...weatherNames[k])}</option>)}</select></label>
      <button className="plain" onClick={()=>void sample('three',true)}><RotateCcw size={13}/>{w('Reset demo','重置演示')}</button></div>}
    </section>}</div>
    <div className="ledger-column"><Ledger leaving={leaving} tasks={all} filter={filter} day={day} rested={showsQuietEnding(room,day)} locale={locale} selected={selected} focusRow={focusRow} onFilter={changeFilter} onSelect={id=>setSelected(s=>s===id?null:id)} onAdd={()=>void openTaskForm()} onFirstTask={isDemo?undefined:save} onExploreDemo={isDemo?undefined:()=>onSpace('demo')} onEdit={t=>void openTaskForm(t)} onStatus={(t,s)=>void status(t.id,s,t.status)} onReschedule={(t,d)=>void reschedule(t,d)} onFocus={focusOn} focusing={!!session}/>
    {!archive&&<SpiritNotes tasks={current} day={day} selected={selected} locale={locale} onSelect={setSelected} onLocate={findTask} seats={projection.assignment}/>}</div>
  </div></>:!storageError&&<div className="loading" role="status"><LampDesk/>{w('Opening your room…','正在打开小屋…')}</div>}
  <footer><span><LockKeyhole size={13}/>{w('Saved on this device','保存在此设备')}<i>·</i>{w('Singapore time','新加坡时间')}</span><AssistantStatus link={assistant} locale={locale}/><button onClick={()=>setModal('backup')} disabled={!room}><Archive size={14}/>{w('Room backup','小屋备份')}</button></footer>
  </main>
  {expandedDialog && toast ? createPortal(toast,expandedDialog) : toast}
  {modal==='guide'&&<Guide locale={locale} onClose={()=>setModal(null)} onDemo={isDemo?undefined:()=>onSpace('demo')}/>}
  {replacement&&<Dialog title={w('Replace your demo edits?','替换你在演示房的修改？')} onClose={()=>setReplacement(null)}><div className="form"><p>{w('Loading this example replaces the entries in the Demo room, including your edits. Your personal tasks stay in My room.','加载样例会替换演示房间里的任务，包括你手写或修改的内容。个人任务保存在「我的小屋」。')}</p><div className="modal-actions"><button autoFocus className="secondary" onClick={()=>setReplacement(null)}>{w('Keep my edits','保留我的修改')}</button><button className="primary" onClick={()=>void sample(replacement.scene,replacement.reset,replacement.snapshot)}>{w('Replace demo','替换演示内容')}</button></div></div></Dialog>}
  {modal==='decor'&&room&&<DecorEditor value={room.decor??defaultDecor} locale={locale} onClose={()=>setModal(null)} onSave={patch=>update(r=>({...r,decor:{...(r.decor??defaultDecor),...patch}}))}/>}
  {modal==='backup'&&room&&<BackupDialog room={room} locale={locale} onClose={()=>setModal(null)} onRestore={async snapshot=>{const ok=await update(r=>({...withUserTasks(r,snapshot.tasks),historyId:crypto.randomUUID(),decor:snapshot.decor??r.decor,seats:{},focus:undefined}));if(ok){resetTransient();setModal(null);flash(w('Backup restored.','备份已恢复。'))}return ok}}/>}
  {(modal==='add'||(typeof modal==='object'&&modal!==null))&&<TaskForm task={typeof modal==='object'&&modal!==null?modal:undefined} locale={locale} day={isDemo&&modal==='add'?realDay:day} demoDay={isDemo&&modal==='add'?day:undefined} recovered={recoveredDraft} onSave={save} onClose={()=>setModal(null)}/>}
  </div>
}
