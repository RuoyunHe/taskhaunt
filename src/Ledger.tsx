import { useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type FormEvent } from 'react'
import { Archive, CalendarDays, Check, CheckCheck, ChevronLeft, ChevronRight, Circle, Feather, Flame, FlaskConical, ListChecks, Pencil, Plus, Repeat, RotateCcw, Search, Sun, Sunrise, X } from 'lucide-react'
import { areas, arrivalDay, displayTitle, hasArrived, shiftDay, taskFilter, waitingDays, type Area, type Draft, type Filter, type Locale, type Status, type Task } from './model'
import { areaNames,dayLabel,formatDay,repeatNames,words } from './words'
import { areaIcons, SpiritArtwork, type Farewell } from './RoomScene'
import {atmosphere} from './weather'
import './first-task.css'
import './journal-search.css'
import './focus-candle.css'

// rested: completing a task emptied Current on this room day (see quietEnding.ts).
interface Props { tasks:Task[];leaving:Farewell[];filter:Filter;day:string;rested:boolean;locale:Locale;selected:string|null; focusRow:number;
  focusing?:boolean;
  onFirstTask?:(draft:Draft)=>Promise<boolean|string>;
  onExploreDemo?:()=>void;
  onFocus?:(id:string)=>void;
  /** Moves a task in the room to another plan date. Its spirit stays and keeps waiting. */
  onReschedule?:(t:Task,planDate:string)=>void;
  onFilter:(f:Filter)=>void;onSelect:(id:string)=>void;onAdd:()=>void;onEdit:(t:Task)=>void;onStatus:(t:Task,status:Status)=>void }
const settledProps:Record<Area,[string,string]>={
  study:['The two pages settle.','两张散页归位了。'],
  home:['The linen settles.','布料叠好了。'],
  letters:['The letters settle.','信笺收好了。'],
  keepsakes:['The keys come to rest.','钥匙归位了。']
}
function FarewellRow({task,locale,seat}:{task:Task;locale:Locale;seat?:number}){
  const w=words(locale)
  return <article className="entry entry-farewell" data-farewell-entry={task.id} style={{'--farewell':atmosphere.farewellMs+'ms'} as CSSProperties}>
    <div className="farewell-medallion" aria-hidden="true"><SpiritArtwork task={task} seat={seat} leaving/></div>
    <div className="entry-text"><strong>{displayTitle(task,locale)}</strong><small>{w(...settledProps[task.category])}</small></div>
    <CheckCheck size={18} aria-hidden="true" className="farewell-check"/>
  </article>
}
const firstHints:Record<Area,{example:[string,string];arrival:[string,string]}> = {
  study:{example:['Read a chapter','读完一章书'],arrival:['Two loose pages will float beside your spirit.','两张散页会浮在书页幽灵身边。']},
  home:{example:['Fold the clean towels','叠好洗净的毛巾'],arrival:['Two scraps of linen will follow your spirit.','两块布料会跟着家务幽灵。']},
  letters:{example:['Write a thank-you note','写一封感谢信'],arrival:['Two little notes will follow your spirit to the window.','两张信笺会跟着幽灵来到窗边。']},
  keepsakes:{example:['Back up my photos','备份照片'],arrival:['Two small keys will follow your keepsake spirit.','两把钥匙会围着藏物幽灵打转。']}
}
const entriesPerPage=30
const searchText=(text:string)=>text.normalize('NFKC').trim().toLowerCase()
// Scrolls only as far as needed to show the whole row, including its expanded controls.
function revealRow(node:HTMLElement){
  const row=node.closest('article')??node
  row.scrollIntoView({block:'nearest',behavior:'instant'})
}
export function Ledger({tasks,leaving,filter,day,rested,locale,selected,focusRow,focusing=false,onFilter,onSelect,onAdd,onEdit,onStatus,onFirstTask,onExploreDemo,onFocus,onReschedule}:Props){
  const w=words(locale), archive=filter==='done'||filter==='cancelled'
  const refs=useRef(new Map<string,HTMLButtonElement>())
  const ledger=useRef<HTMLElement>(null), cornerGroup=useId()
  const [firstTitle,setFirstTitle]=useState(''),[firstArea,setFirstArea]=useState<Area>('study')
  const [firstError,setFirstError]=useState(''),[busy,setBusy]=useState(false)
  const pending=useRef(false),[arrival,setArrival]=useState<Draft|null>(null)
  const [query,setQuery]=useState(''),[requestedPage,setPage]=useState(0)
  const list=useRef<HTMLDivElement>(null), search=useRef<HTMLInputElement>(null)
  const locateRequest=useRef<string|null>(null), handledFocus=useRef(focusRow)
  const restoring=useRef<{id:string; index:number}|null>(null)
  const first=!!onFirstTask&&filter==='now'&&(tasks.length===0||firstTitle.length>0)
  async function giveHome(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!onFirstTask||pending.current||!firstTitle.trim())return
    pending.current=true;setBusy(true);setFirstError('')
    const draft={title:firstTitle.trim(),category:firstArea,planDate:day}
    try{
      const result=await onFirstTask(draft)
      if(result===true){setFirstTitle('');setArrival(draft)}
      else setFirstError(typeof result==='string'?result:w('Could not save your task. Your draft is here to retry.','任务未能保存。草稿仍在这里，可以重试。'))
    }catch{setFirstError(w('Could not save your task. Your draft is here to retry.','任务未能保存。草稿仍在这里，可以重试。'))}
    finally{pending.current=false;setBusy(false)}
  }
  useEffect(()=>{
    if(!arrival||!selected)return
    const task=tasks.find(t=>t.id===selected)
    if(!task||task.title!==arrival.title||task.category!==arrival.category)return
    const ghost=ledger.current?.closest('.workspace-grid')?.querySelector<HTMLButtonElement>(
      '.room-picture [data-task-id="'+CSS.escape(selected)+'"] .spirit-target')
    if(ghost){
      const bounds=ghost.getBoundingClientRect()
      if(bounds.top<0||bounds.bottom>window.innerHeight)ghost.closest('.room-picture')?.scrollIntoView({block:'center',behavior:'instant'})
      ghost.focus({preventScroll:true})
    }else refs.current.get(selected)?.focus()
    setArrival(null)
  },[arrival,selected,tasks])
  // A farewell row plays in the tab the task was completed from.
  const departures=useMemo(()=>new Map(archive?[]:leaving.filter(f=>f.showInLedger&&taskFilter(f.task,day)===filter).map(f=>[f.task.id,f])),[archive,filter,leaving,day])
  const counts=useMemo(()=>{
    const result:Record<Filter,number>={now:0,later:0,done:0,cancelled:0}
    for(const task of tasks)result[taskFilter(task,day)]++
    return result
  },[tasks,day])
  // The quiet ending waits for every farewell to finish.
  const settling=rested&&leaving.length>0
  // Current is in order of arrival, so a task brought back to today returns to its old place.
  // Upcoming is in order of plan date, then arrival.
  const ordered=useMemo(()=>tasks.filter(t=>taskFilter(t,day)===filter||(t.status==='done'&&departures.has(t.id)))
    .sort((a,b)=>archive?(b.closedAt??0)-(a.closedAt??0):(filter==='later'?a.planDate.localeCompare(b.planDate):0)
      ||arrivalDay(a).localeCompare(arrivalDay(b))||a.createdAt-b.createdAt||a.id.localeCompare(b.id)),[tasks,day,filter,archive,departures])
  // Spirits still in the room for tasks moved to a later day.
  const waitingLater=useMemo(()=>tasks.filter(t=>t.status==='open'&&hasArrived(t,day)&&t.planDate>day).length,[tasks,day])
  const term=archive?searchText(query):''
  const matches=useMemo(()=>term?ordered.filter(task=>searchText(task.title).includes(term)||
    (task.id.startsWith('sample-')&&searchText(displayTitle(task,'zh')).includes(term))):ordered,[ordered,term])
  const pageCount=Math.max(1,Math.ceil(matches.length/entriesPerPage))
  const page=Math.min(requestedPage,pageCount-1)
  const start=page*entriesPerPage
  const visible=useMemo(()=>matches.slice(start,start+entriesPerPage),[matches,start])
  useEffect(()=>{
    setPage(0)
    if(!archive)setQuery('')
    restoring.current=null
  },[filter,archive])
  useEffect(()=>{if(requestedPage!==page)setPage(page)},[requestedPage,page])
  useEffect(()=>{if(list.current)list.current.scrollTop=0},[filter,page,term])
  // A room spirit may belong to a task several pages into the ledger.
  const chosenIndex=selected?matches.findIndex(t=>t.id===selected):-1
  useEffect(()=>{
    const shouldFocus=focusRow!==handledFocus.current
    handledFocus.current=focusRow
    if(archive||!selected||chosenIndex<0){locateRequest.current=null;return}
    if(shouldFocus)locateRequest.current=selected
    setPage(Math.floor(chosenIndex/entriesPerPage))
  },[archive,selected,chosenIndex,focusRow])
  useEffect(()=>{
    const id=locateRequest.current
    if(!id)return
    const node=refs.current.get(id)
    if(!node)return
    locateRequest.current=null
    node.focus({preventScroll:true})
    revealRow(node)
  },[page,visible,focusRow])
  // Expanding a row from its title reveals it the same way as tapping its ghost.
  // Collapsing sets no request, so the scroll position stays put.
  const expandRequest=useRef<string|null>(null)
  useLayoutEffect(()=>{
    const id=expandRequest.current
    expandRequest.current=null
    const node=id&&id===selected?refs.current.get(id):undefined
    if(node)revealRow(node)
  },[selected])
  // A row that leaves this tab, restored from the journal or moved between today and a later day,
  // hands keyboard focus to the row that takes its place.
  useEffect(()=>{
    const receipt=restoring.current
    if(!receipt||ordered.some(t=>t.id===receipt.id))return
    restoring.current=null
    if(document.activeElement!==document.body)return
    const next=visible[Math.min(receipt.index,visible.length-1)]
    const target=next?refs.current.get(next.id):search.current??ledger.current?.querySelector<HTMLButtonElement>('.ledger-tabs .active')
    target?.focus({preventScroll:true})
  },[ordered,visible])
  function move(task:Task,index:number,planDate:string){
    restoring.current={id:task.id,index}
    onReschedule?.(task,planDate)
  }
  function changeQuery(text:string){restoring.current=null;setQuery(text);setPage(0)}
  function goToPage(next:number){restoring.current=null;setPage(next)}
  const tab=(f:Filter,en:string,zh:string)=><button aria-pressed={f===filter} className={f===filter?'active':''} onClick={()=>{setPage(0);restoring.current=null;onFilter(f)}}>{w(en,zh)} <span>{counts[f]}</span></button>
  return <section ref={ledger} id="task-ledger" tabIndex={-1} className={'ledger '+(archive?'archive':'')} aria-label={w('Task ledger','任务簿')}>
    <header className="ledger-heading"><div className="ledger-emblem">{archive?<Archive size={19}/>:<Feather size={21}/>}</div><h2>{archive?w('Room journal','小屋手记'):w('Task ledger','任务簿')}</h2></header>
    <div className="ledger-tabs">{archive?<>{tab('done','Completed','已完成')}{tab('cancelled','Cancelled','已取消')}</>:<>{tab('now','Current','当前')}{tab('later','Upcoming','未来')}</>}</div>
    {archive&&(ordered.length>0||query.length>0)&&<div className="journal-search">
      <Search size={16} aria-hidden="true"/>
      <input ref={search} type="search" aria-label={w('Search journal titles','搜索手记标题')} value={query}
        placeholder={w('Search by task title','按任务标题搜索')} onChange={e=>changeQuery(e.target.value)}/>
      {query.length>0&&<button aria-label={w('Clear search','清除搜索')} onClick={()=>{changeQuery('');search.current?.focus()}}><X size={15}/></button>}
    </div>}
    {first&&<form className="first-task" onSubmit={giveHome} aria-label={w('Your first task','第一件任务')}>
      <label className="first-title">{w('What will you do today?','今天想完成哪件事？')}
        <input value={firstTitle} required maxLength={140} autoComplete="off" enterKeyHint="go" disabled={busy}
          onChange={e=>setFirstTitle(e.target.value)} placeholder={w('e.g. ','例如，')+w(...firstHints[firstArea].example)}/>
      </label>
      <fieldset className="first-corners" disabled={busy}><legend>{w('Choose its corner','选一个角落')}</legend>
        <div>{areas.map(area=>{
          const Icon=areaIcons[area]
          return <label key={area} className={'cat-'+area+(firstArea===area?' picked':'')}>
            <input type="radio" name={cornerGroup} value={area} checked={firstArea===area} onChange={()=>setFirstArea(area)}/>
            <Icon size={15} aria-hidden="true"/>{w(...areaNames[area])}
          </label>
        })}</div>
      </fieldset>
      <p className="first-arrival-hint" aria-live="polite"><Feather size={13} aria-hidden="true"/>{w(...firstHints[firstArea].arrival)}</p>
      {firstError&&<p className="error" role="alert">{firstError}</p>}
      <button type="submit" className="primary wide" disabled={busy||!firstTitle.trim()}><Plus size={16}/>
        {busy?w('Saving…','保存中…'):w('Add & meet my spirit','添加并见见幽灵')}
      </button>
    </form>}
    <div className="entry-list" ref={list}>
      {visible.map((task,index)=>{
        const departure=departures.get(task.id)
        if(departure&&task.status==='done')return <FarewellRow key={departure.token} task={departure.task} locale={locale} seat={departure.seat}/>
        const I=areaIcons[task.category], title=displayTitle(task,locale),active=selected===task.id;return <article key={task.id} className={'entry '+(active?'chosen':'')} data-entry={task.id} data-category={task.category}>
        <div className="entry-line"><button className={'entry-main cat-'+task.category} ref={el=>{if(el)refs.current.set(task.id,el);else refs.current.delete(task.id)}} aria-pressed={active} aria-label={w('Select','选择')+' '+title} onClick={()=>{expandRequest.current=active?null:task.id;onSelect(task.id)}}>
          <span className="entry-icon"><I size={18}/></span><span className="entry-text"><strong>{title}</strong><small><span>{w(...areaNames[task.category])}</span><i>·</i><span className={task.status==='open'&&waitingDays(task,day)>0&&hasArrived(task,day)?'older':''}>{dayLabel(task,day,locale)}</span>
            {task.repeat&&<><i>·</i><span className="repeat-note"><Repeat size={11} aria-hidden="true"/>{w(...repeatNames[task.repeat])}</span></>}</small></span>
        </button>{task.status==='open'?<button className="complete-btn" type="button" title={w('Mark complete','标记完成')} aria-label={w('Complete','完成')+' '+title} onClick={()=>onStatus(task,'done')}><Circle size={21}/><Check className="check-hover" size={13}/></button>:<button className="complete-btn restore-btn" aria-label={w('Restore','恢复')+' '+title} onClick={()=>{restoring.current={id:task.id,index};onStatus(task,'open')}}><RotateCcw size={16}/></button>}</div>
        {active&&<div className="entry-tools"><span title={task.planDate}><CalendarDays size={12}/>{archive?w('Planned for ','计划日期 ')+task.planDate:formatDay(task.planDate,locale)}</span>{task.status==='open'&&<>
          {onFocus&&hasArrived(task,day)&&<button className="focus-start" onClick={()=>onFocus(task.id)}><Flame size={14}/>{focusing?w('View focus candle','查看专注烛灯'):w('Focus for 5 min','陪它专注 5 分钟')}</button>}
          <div className="entry-actions">
            {onReschedule&&hasArrived(task,day)&&(task.planDate<=day
              ?<button className="move-day" aria-description={w('Move it to Upcoming for tomorrow. Its spirit keeps its seat and keeps waiting.','移到「未来」，明天再做。幽灵留在原位，继续等待。')} onClick={()=>move(task,index,shiftDay(day,1))}><Sunrise size={13}/>{w('Tomorrow','明天')}</button>
              :<button className="move-day" aria-description={w('Move it back to Current for today.','移回「当前」，今天做。')} onClick={()=>move(task,index,day)}><Sun size={13}/>{w('Back to today','改回今天')}</button>)}
            <button onClick={()=>onEdit(task)}><Pencil size={12}/>{w('Edit','编辑')}</button><button onClick={()=>onStatus(task,'cancelled')}><X size={13}/>{w('Cancel task','取消任务')}</button></div></>}</div>}
      </article>})}
      {visible.length===0&&!first&&<div className={'empty-list'+(settling?' settling':'')}>{term?<Search/>:archive?<CheckCheck/>:<ListChecks/>}
        <h3>{term?w('No matching titles','没有匹配的标题'):filter==='now'?w('Nothing due today','今天的事情都理清了'):filter==='later'?w('No upcoming tasks','还没有未来任务'):w('No entries yet','还没有记录')}</h3>
        <p>{term?w('Try another title or clear the search.','试试其他标题，或清除搜索。'):filter==='now'?(rested
          ?<><span className="quiet-line">{w('The last spirit has found its peace.','最后一只幽灵也安心离开了。')}</span>{w(' ','')}<span className="quiet-line">{w('Your room is quiet for today.','今天的小屋很安静。')}</span></>
          :waitingLater?w(waitingLater===1?'One spirit is still in the room, waiting for a task in Upcoming.':waitingLater+' spirits are still in the room, waiting for tasks in Upcoming.',waitingLater+' 只幽灵仍在小屋里，等着「未来」里的任务。')
          :w('Add a task to give a spirit a home.','记下一件事，让一只幽灵住进小屋。')):filter==='later'?w('Tasks planned for another day appear here.','计划在以后处理的事会留在这里。'):w('Your room remembers what you close.','处理过的事都会收在手记里。')}</p></div>}
    </div>
    {((archive&&(matches.length>0||term))||pageCount>1)&&<div className="journal-pages">
      <span role="status" aria-live="polite">{matches.length>entriesPerPage
        ?w((start+1)+'–'+(start+visible.length)+' of '+matches.length,(start+1)+'–'+(start+visible.length)+' / '+matches.length+' 条')
        :w(matches.length+(term?(matches.length===1?' match':' matches'):(matches.length===1?' entry':' entries')),matches.length+' 条'+(term?'匹配结果':'记录'))}</span>
      {pageCount>1&&<nav aria-label={archive?w('Journal pages','手记翻页'):w('Task pages','任务翻页')}><button disabled={page===0} aria-label={archive?w('Previous journal page','手记上一页'):w('Previous task page','任务上一页')} onClick={()=>goToPage(page-1)}><ChevronLeft size={16}/></button>
        <span>{page+1} / {pageCount}</span><button disabled={page===pageCount-1} aria-label={archive?w('Next journal page','手记下一页'):w('Next task page','任务下一页')} onClick={()=>goToPage(page+1)}><ChevronRight size={16}/></button></nav>}
    </div>}
    {!archive&&<div className={first?'first-alternative':'ledger-foot'}>
      {first&&<span><CalendarDays size={13}/>{w('Planning ahead?','想安排未来的事？')}</span>}
      <button className={first?'first-full-editor':'primary wide'} onClick={onAdd}><Plus size={first?13:17}/>{w('Add a task','添加任务')}</button>
    </div>}
    {first&&onExploreDemo&&<p className="first-demo"><FlaskConical size={13} aria-hidden="true"/>{w('Want to see a lived-in room first?','想先看看住满幽灵的小屋？')}
      <button onClick={onExploreDemo}>{w('Explore the demo room','逛逛演示房间')}</button></p>}
  </section>
}
