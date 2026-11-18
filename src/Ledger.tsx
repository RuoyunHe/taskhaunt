import { useEffect,useRef,type CSSProperties } from 'react'
import { Archive, CalendarDays, Check, CheckCheck, Circle, Feather, ListChecks, Pencil, Plus, RotateCcw, X } from 'lucide-react'
import { age, displayTitle, taskFilter, type Area, type Filter, type Locale, type Status, type Task } from './model'
import { areaNames,formatDay,words } from './words'
import { areaIcons, SpiritArtwork, type Farewell } from './RoomScene'
import {atmosphere} from './weather'

interface Props { tasks:Task[];leaving:Farewell[];filter:Filter;day:string;locale:Locale;selected:string|null; focusRow:number;
  onFilter:(f:Filter)=>void;onSelect:(id:string)=>void;onAdd:()=>void;onEdit:(t:Task)=>void;onStatus:(t:Task,status:Status)=>void }
function dayLabel(t:Task,day:string,locale:Locale) {
  const w=words(locale), days=age(day,t.planDate)
  if(t.status!=='open') return formatDay(t.planDate,locale)
  if(t.planDate>day)return formatDay(t.planDate,locale)
  return days===0?w('Today','今天'):w(days+'d carried over','已跨天 '+days+' 天')
}
const settledProps:Record<Area,[string,string]>={
  study:['The two pages settle.','两张散页归位了。'],
  home:['The linen settles.','布料叠好了。'],
  letters:['The letters settle.','信笺收好了。'],
  keepsakes:['The keys come to rest.','钥匙归位了。']
}
function FarewellRow({task,locale}:{task:Task;locale:Locale}){
  const w=words(locale)
  return <article className="entry entry-farewell" data-farewell-entry={task.id} style={{'--farewell':atmosphere.farewellMs+'ms'} as CSSProperties}>
    <div className="farewell-medallion" aria-hidden="true"><SpiritArtwork task={task} leaving/></div>
    <div className="entry-text"><strong>{displayTitle(task,locale)}</strong><small>{w(...settledProps[task.category])}</small></div>
    <CheckCheck size={18} aria-hidden="true" className="farewell-check"/>
  </article>
}
export function Ledger({tasks,leaving,filter,day,locale,selected,focusRow,onFilter,onSelect,onAdd,onEdit,onStatus}:Props){
  const w=words(locale), archive=filter==='done'||filter==='cancelled'
  const refs=useRef(new Map<string,HTMLButtonElement>())
  useEffect(()=>{if(focusRow&&selected){const node=refs.current.get(selected);node?.focus({preventScroll:true});node?.scrollIntoView({block:'nearest',behavior:'instant'})}},[focusRow]) // Selecting from the room explicitly locates the ledger row.
  const departures=new Map(filter==='now'?leaving.filter(f=>f.showInLedger).map(f=>[f.task.id,f]):[])
  const visible=tasks.filter(t=>taskFilter(t,day)===filter||(t.status==='done'&&departures.has(t.id))).sort((a,b)=>archive?(b.closedAt??0)-(a.closedAt??0):a.planDate.localeCompare(b.planDate)||a.createdAt-b.createdAt||a.id.localeCompare(b.id))
  const tab=(f:Filter,en:string,zh:string)=><button aria-pressed={f===filter} className={f===filter?'active':''} onClick={()=>onFilter(f)}>{w(en,zh)} <span>{tasks.filter(t=>taskFilter(t,day)===f).length}</span></button>
  return <section className={'ledger '+(archive?'archive':'')} aria-label={w('Task ledger','任务簿')}>
    <header className="ledger-heading"><div className="ledger-emblem">{archive?<Archive size={19}/>:<Feather size={21}/>}</div><h2>{archive?w('Room journal','小屋手记'):w('Task ledger','任务簿')}</h2></header>
    <div className="ledger-tabs">{archive?<>{tab('done','Completed','已完成')}{tab('cancelled','Cancelled','已取消')}</>:<>{tab('now','Current','当前')}{tab('later','Upcoming','未来')}</>}</div>
    <div className="entry-list">
      {visible.map(task=>{
        const departure=departures.get(task.id)
        if(departure&&task.status==='done')return <FarewellRow key={departure.token} task={departure.task} locale={locale}/>
        const I=areaIcons[task.category], title=displayTitle(task,locale),active=selected===task.id;return <article key={task.id} className={'entry '+(active?'chosen':'')} data-entry={task.id} data-category={task.category}>
        <div className="entry-line"><button className={'entry-main cat-'+task.category} ref={el=>{if(el)refs.current.set(task.id,el);else refs.current.delete(task.id)}} aria-pressed={active} aria-label={w('Select','选择')+' '+title} onClick={()=>onSelect(task.id)}>
          <span className="entry-icon"><I size={18}/></span><span className="entry-text"><strong>{title}</strong><small><span>{w(...areaNames[task.category])}</span><i>·</i><span className={task.planDate<day&&task.status==='open'?'older':''}>{dayLabel(task,day,locale)}</span></small></span>
        </button>{task.status==='open'?<button className="complete-btn" type="button" title={w('Mark complete','标记完成')} aria-label={w('Complete','完成')+' '+title} onClick={()=>onStatus(task,'done')}><Circle size={21}/><Check className="check-hover" size={13}/></button>:<button className="complete-btn restore-btn" aria-label={w('Restore','恢复')+' '+title} onClick={()=>onStatus(task,'open')}><RotateCcw size={16}/></button>}</div>
        {active&&<div className="entry-tools"><span title={task.planDate}><CalendarDays size={12}/>{formatDay(task.planDate,locale)}</span>{task.status==='open'&&<><button onClick={()=>onEdit(task)}><Pencil size={12}/>{w('Edit','编辑')}</button><button onClick={()=>onStatus(task,'cancelled')}><X size={13}/>{w('Cancel task','取消任务')}</button></>}</div>}
      </article>})}
      {visible.length===0&&<div className="empty-list">{archive?<CheckCheck/>:<ListChecks/>}<h3>{filter==='now'?w('Nothing due today','今天的事情都理清了'):filter==='later'?w('No upcoming tasks','还没有未来任务'):w('No entries yet','还没有记录')}</h3><p>{filter==='now'?w('Add a task to give a spirit a home.','记下一件事，让一只幽灵住进小屋。'):filter==='later'?w('Tasks planned for another day appear here.','计划在以后处理的事会留在这里。'):w('Your room remembers what you close.','处理过的事都会收在手记里。')}</p></div>}
    </div>
    {!archive&&<div className="ledger-foot"><button className="primary wide" onClick={onAdd}><Plus size={17}/>{w('Add a task','添加任务')}</button></div>}
  </section>
}
