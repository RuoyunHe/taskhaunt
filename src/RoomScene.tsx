import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Armchair, BookOpen, Box, ChevronDown, ChevronLeft, ChevronRight, CloudMoon, Feather, House, Mail, Maximize2, Minimize2, Moon, Orbit, Sparkles, Wind, X } from 'lucide-react'
import { areas, displayTitle, waitingDays, type Area, type Locale, type Task, type Weather } from './model'
import { areaNames, weatherNames, words } from './words'
import { atmosphere } from './weather'
import {describeSpirit,SpiritPortrait} from './SpiritNotes'
import {moodOf,SpiritCard} from './SpiritCard'
import {type SeatedTask, type SeatProjection} from './seating'
import {seatPoints} from './seatLayout'
import './room-feedback.css'
import {RoomBackdrop} from './RoomBackdrop'
import type {RoomDecor} from './decor'
import {type FocusSession} from './focus'
import {SceneCandle} from './FocusCandle'

export const areaIcons={study:BookOpen,home:Armchair,letters:Mail,keepsakes:Box}
// Lower spirits stand nearer the viewer, so they are painted later.
const depth=(a:SeatedTask,b:SeatedTask)=>(seatPoints[a.area][a.seat]?.[1]??0)-(seatPoints[b.area][b.seat]?.[1]??0)
const weatherIcons={quiet:Moon,stirring:Wind,haunted:CloudMoon}
const paperColors:Record<Area,string>={study:'#e7d4ac',home:'#c8c1d1',letters:'#dcc59f',keepsakes:'#dab26b'}

export interface Farewell {task:Task; token:number; showInLedger:boolean; seat?:number}

// Decide while the live spirit is still in the room, before the save removes it.
export function needsLedgerFarewell(id:string):boolean {
  const target=document.querySelector<HTMLElement>(`.spirit-anchor[data-leaving="false"][data-task-id="${CSS.escape(id)}"]`)
  if(!target)return true
  const rect=target.getBoundingClientRect()
  const x=rect.left+rect.width/2, y=rect.top+rect.height/2
  const element=document.elementFromPoint(x,y)
  return !element || !target.contains(element)
}
interface Props {
  decor:RoomDecor; onDecorate:()=>void
  focus?:FocusSession
  tasks:Task[]; projection:SeatProjection; leaving:Farewell[]; selected:string|null; day:string; locale:Locale; weather:Weather; done:number;
  /** Selects a task without leaving the room. */
  onSelect:(id:string)=>void
  /** Opens the task's row in the ledger. */
  onLocate:(id:string)=>void
  /** Lights a focus candle for the task, or shows the one already burning. */
  onFocus:(id:string)=>void
  onComplete:(id:string)=>void
  onExpandedDialog:(dialog:HTMLDialogElement|null)=>void
  focusing:boolean
}
// Spirits past a corner's twelve seats are listed under the picture, a page at a time.
const hiddenPerPage=8
function Threads({weather}:{weather:Weather}){
  if(weather==='quiet') return null
  const web=<g fill="none" stroke="#efe4cb" strokeWidth="1.7" strokeLinecap="round">
    <path d="M0 0 140 94M0 0 86 135M0 0 30 130M0 0 177 28M0 0 148 60"/>
    <path d="M8 35Q17 28 23 35Q28 23 36 24Q38 15 44 15Q42 9 48 7 M16 68Q29 52 43 66Q49 45 71 48Q70 37 82 33Q83 20 94 16 M25 106Q46 78 70 108Q78 76 106 72Q108 58 125 51Q126 34 147 24"/>
  </g>
  return <svg className={'cobweb '+weather} viewBox="0 0 1000 560" aria-hidden="true">
    <g opacity=".63">{web}</g>{weather==='haunted'&&<><g transform="translate(1000 0) scale(-1.4 1.1)" opacity=".77">{web}</g><g transform="translate(1000 560) scale(-.63 -.51)" opacity=".54">{web}</g></>}
  </svg>
}
function Prop({task,index}:{task:Task;index:number}){
  const color=paperColors[task.category]
  return <svg aria-hidden="true" className={'keepsake prop-'+index} viewBox="0 0 26 23" fill="none" stroke="#655447" strokeWidth="1.2" strokeLinejoin="round">
    {task.category==='study'?<><path fill={color} d="m4 3 15 1-2 7 2 8-15-1 2-8Z"/><path d="m8 7 7 1m-8 3 7 1m-8 3 5 .6"/></>:
    task.category==='letters'?<><path fill={color} d="m2 6 20-2 1 13-20 2Z"/><path d="m2 6 11 7 9-9"/></>:
    task.category==='home'?<><path fill={color} d="M5 5q6 3 13-1l2 6-2 9q-8 1-15-1l3-7Z"/><path d="m6 14 11 1m-9-7 6 1"/></>:
    <><path fill={color} d="M15 8a4 4 0 1 0 0-1l6 7-2 3-2-2-2 2-1-2 2-2Z"/><circle cx="11" cy="7" r="1" /></>}
  </svg>
}
export function SpiritArtwork({task,leaving,seat}:{task:Task;leaving:boolean;seat?:number}){
  return <div className="spirit-art" aria-hidden="true">
    <SpiritPortrait className="ghost-body" task={task} seat={seat}/>
    {leaving&&<SpiritPortrait className="ghost-wave" task={task} seat={seat} farewell/>}
    <span className="prop-orbit"><Prop task={task} index={0}/><Prop task={task} index={1}/></span>
  </div>
}
interface SpiritProps {task:Task;seat:number;leaving:boolean;selected:boolean;day:string;locale:Locale;onSelect:(id:string)=>void
  /** The last greeting's number. A new number replays the greeting. */
  greet?:number; greeting?:boolean; card?:string}
function Spirit({task,seat,leaving,selected,day,locale,onSelect,greet=0,greeting=false,card}:SpiritProps) {
  const point=seatPoints[task.category][seat]
  if(!point) return null
  const days=waitingDays(task,day)
  const title=displayTitle(task,locale), w=words(locale)
  const style={left:point[0]/10+'%',top:point[1]/5.6+'%','--spirit-scale':point[2],'--phase':-(task.seed%21)/10+'s','--tilt':(seat%2===0?-1:1)*3+'deg','--farewell':atmosphere.farewellMs+'ms'} as CSSProperties
  return <div className={['spirit-anchor',selected?'is-selected':'',leaving?'is-leaving':'',days?'is-lingering':'',seat%2?'right-spirit':'left-spirit',greeting?'is-greeting':'',card?'has-card':''].join(' ')} style={style}
    data-task-id={task.id} data-slot={seat} data-area={task.category} data-leaving={leaving} data-mood={moodOf(task,day)} data-greeting={greeting||undefined}>
    <span className="local-halo"/>{days>0&&<span className={'age-trace '+(days>=3?'deep':'')} aria-hidden="true"/>}
    {greeting&&<span key={'ripple-'+greet} className="spirit-ripple" aria-hidden="true"/>}
    <div className="spirit-reaction" key={greet}><SpiritArtwork task={task} leaving={leaving} seat={seat}/></div>
    {greeting&&<span key={'motes-'+greet} className="spirit-motes" aria-hidden="true"><i/><i/><i/></span>}
    {!leaving&&<button className="spirit-target" aria-label={w('Find task','定位任务')+' · '+title} aria-description={describeSpirit(task,locale,seat)} title={title}
      aria-expanded={!!card} aria-controls={card} onClick={()=>onSelect(task.id)}>
      <span className="spirit-tag">{title}</span>
    </button>}
  </div>
}
export function RoomScene({tasks,projection,leaving,selected,day,locale,weather,done,onSelect,onLocate,onFocus,onComplete,onExpandedDialog,focusing,decor,onDecorate,focus}:Props){
  const [expanded,setExpanded]=useState(false)
  const [openArea,setOpenArea]=useState<Area|null>(null),[hiddenPage,setHiddenPage]=useState(0)
  const chips=useRef(new Map<Area,HTMLButtonElement>()), hiddenListId=useId()
  // The spirit card: which task it shows, and each spirit's latest greeting.
  const [cardFor,setCardFor]=useState<string|null>(null), cardId=useId(), panel=useRef<HTMLElement>(null), revealCard=useRef(false)
  const [greets,setGreets]=useState<Record<string,number>>({}),[greeting,setGreeting]=useState<string|null>(null)
  const greetSeq=useRef(0), greetTimer=useRef(0)
  useEffect(()=>()=>clearTimeout(greetTimer.current),[])
  // Selecting another task in the ledger or the notes closes the card.
  useEffect(()=>{if(cardFor&&cardFor!==selected)setCardFor(null)},[cardFor,selected])
  useLayoutEffect(()=>{
    const node=panel.current
    if(!revealCard.current||!cardFor||!node)return
    revealCard.current=false
    node.focus({preventScroll:true})
    // Scroll just enough to show the card, but never so far that the tapped spirit leaves the top.
    const scroller=expanded?dialog.current:null
    const view=scroller?scroller.getBoundingClientRect():{top:0,bottom:innerHeight}
    const box=node.getBoundingClientRect()
    const spirit=card.current?.querySelector('.spirit-anchor[data-task-id="'+CSS.escape(cardFor)+'"][data-leaving="false"]')
    const keepTop=(spirit??node).getBoundingClientRect().top
    const margin=8
    const down=box.bottom+margin>view.bottom?Math.max(0,Math.min(box.bottom+margin-view.bottom,keepTop-margin-view.top)):0
    const up=box.top<view.top?box.top-margin-view.top:0
    const by=down||up
    if(by)(scroller??window).scrollBy({top:by,behavior:'instant'})
  },[cardFor,greets,expanded])
  const dialog=useRef<HTMLDialogElement>(null)
  const card=useRef<HTMLElement>(null)
  const expandButton=useRef<HTMLButtonElement>(null)
  const returnToButton=useRef(false)
  const inlineHeight=useRef(0)
  useLayoutEffect(()=>{
    if(expanded){dialog.current?.showModal()}
    else if(returnToButton.current){
      returnToButton.current=false
      expandButton.current?.focus({preventScroll:true})
    }
    onExpandedDialog(expanded ? dialog.current : null)
  },[expanded,onExpandedDialog])
  function collapse(restoreFocus:boolean){
    if(!expanded)return
    returnToButton.current=restoreFocus
    dialog.current?.close()
    setExpanded(false)
  }
  // Tapping a spirit: it greets you and its card opens under the picture. Tapping it again closes the card.
  function meet(id:string,toggle=true){
    setOpenArea(null)
    if(toggle&&cardFor===id){closeCard(true);return}
    const token=++greetSeq.current
    onSelect(id)
    setCardFor(id)
    setGreets(g=>({...g,[id]:token}))
    setGreeting(id)
    clearTimeout(greetTimer.current)
    greetTimer.current=window.setTimeout(()=>setGreeting(null),1200)
    revealCard.current=true
  }
  function closeCard(returnFocus:boolean){
    const id=cardFor
    setCardFor(null)
    if(!returnFocus||!id)return
    const ghost=card.current?.querySelector<HTMLButtonElement>('.spirit-anchor[data-task-id="'+CSS.escape(id)+'"] .spirit-target')
    const hiddenIn=areas.find(area=>projection.overflow[area].some(t=>t.id===id))
    ;(ghost??(hiddenIn&&chips.current.get(hiddenIn)))?.focus({preventScroll:true})
  }
  function fromCard(id:string,next:(id:string)=>void){
    setCardFor(null)
    collapse(false)
    next(id)
  }
  const w=words(locale), WeatherIcon=weatherIcons[weather]
  const lingering=tasks.filter(t=>waitingDays(t,day)>0).length
  const hidden=areas.map(area=>({area,count:projection.overflow[area].length})).filter(x=>x.count>0)
  const shownArea=openArea&&projection.overflow[openArea].length?openArea:null
  const hiddenTasks=shownArea?projection.overflow[shownArea]:[]
  const hiddenPages=Math.max(1,Math.ceil(hiddenTasks.length/hiddenPerPage)), listPage=Math.min(hiddenPage,hiddenPages-1)
  const listed=hiddenTasks.slice(listPage*hiddenPerPage,(listPage+1)*hiddenPerPage)
  function toggleHidden(area:Area){setHiddenPage(0);setOpenArea(a=>a===area?null:area)}
  // Escape closes the list (not the enlarged room) and returns to the corner's button.
  function closeHidden(event:KeyboardEvent){
    if(event.key!=='Escape'||!shownArea)return
    event.preventDefault();event.stopPropagation()
    chips.current.get(shownArea)?.focus()
    setOpenArea(null)
  }
  const selectedTask=tasks.find(t=>t.id===selected)
  const cardTask=cardFor?tasks.find(t=>t.id===cardFor):undefined
  // A hidden spirit has no seat, so its card does not point into the picture.
  const cardSeat=cardTask&&projection.seated.find(s=>s.task.id===cardTask.id)
  const candleSeat=focus&&projection.seated.find(s=>s.task.id===focus.taskId)
  const candleAnchor=candleSeat&&seatPoints[candleSeat.area][candleSeat.seat]
  // The controls sit in a bar above the picture, never on top of a spirit.
  const picture=<>
    <div className="picture-top"><span className="weather-pill"><WeatherIcon size={14}/>{w(...weatherNames[weather])}</span>
      <div className="picture-actions">
      {!expanded&&<button className="picture-expand room-decorate" aria-label={w('Decorate room','装饰小屋')} onClick={onDecorate}><Armchair size={16}/>{w('Decorate','布置')}</button>}
      <button ref={expandButton} className="picture-expand" autoFocus={expanded} aria-label={expanded?w('Close enlarged room','关闭大图'):w('Enlarge room','放大小屋')} onClick={()=>{
        if(expanded){collapse(true);return}
        inlineHeight.current=card.current?.getBoundingClientRect().height??0
        setExpanded(true)
      }}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div></div>
    <div className={'room-picture weather-'+weather} data-weather={weather}
      onClick={e=>{if(cardFor&&!(e.target as Element).closest('.spirit-target'))closeCard(false)}}>
      <RoomBackdrop decor={decor} locale={locale}/>
      <span className="atmosphere-wash"/><Threads weather={weather}/>
      {focus&&candleAnchor&&<span className="spirit-candle" aria-hidden="true" style={{left:candleAnchor[0]/10+'%',top:candleAnchor[1]/5.6+'%'}}><SceneCandle session={focus}/></span>}
      {areas.map(area=>{
        const active=tasks.filter(t=>t.category===area)
        if(!active.length) return null
        const [x,y]=seatPoints[area][0]
        return <span key={area} className={'shared-shade '+(active.some(t=>waitingDays(t,day)>0)?'old':'')} style={{left:x/10+'%',top:y/5.6+'%',opacity:Math.min(.65,.12+active.length*.09)}}/>
      })}
      {[...projection.seated].sort(depth).map(({task,seat})=><Spirit key={task.id} task={task} seat={seat} leaving={false} selected={selected===task.id} day={day} locale={locale} onSelect={meet}
        greet={greets[task.id]} greeting={greeting===task.id} card={cardFor===task.id?cardId:undefined}/>)}
      {projection.reserved.map(({task,seat})=>{
        const farewell=leaving.find(f=>f.task.id===task.id)
        return farewell&&<Spirit key={task.id+'-'+farewell.token} task={farewell.task} seat={seat} leaving selected={false} day={day} locale={locale} onSelect={onSelect}/>
      })}
    </div>
    {cardTask&&<SpiritCard id={cardId} panelRef={panel} task={cardTask} seat={cardSeat?.seat} day={day} locale={locale}
      greet={greets[cardTask.id]??0} greeting={greeting===cardTask.id} focusing={focusing}
      from={cardSeat?(seatPoints[cardSeat.area][cardSeat.seat]?.[0]??500)/10:undefined}
      onComplete={id=>{
        onComplete(id)
        // The selected spirit and card leave together after saving. Keep keyboard focus in the room.
        expandButton.current?.focus({preventScroll:true})
      }}
      onFocus={id=>fromCard(id,onFocus)} onLocate={id=>fromCard(id,onLocate)} onClose={closeCard}/>}
    {hidden.length>0&&<div className="room-overflow" onKeyDown={closeHidden}>
      <div className="overflow-controls">{hidden.map(x=><button key={x.area} ref={el=>{if(el)chips.current.set(x.area,el);else chips.current.delete(x.area)}}
        aria-expanded={shownArea===x.area} aria-controls={shownArea===x.area?hiddenListId:undefined} onClick={()=>toggleHidden(x.area)}>
        +{x.count} {w(...areaNames[x.area])} <ChevronDown size={11} aria-hidden="true"/></button>)}</div>
      {shownArea&&<div className="overflow-list" id={hiddenListId} role="group" aria-label={w('More spirits: '+areaNames[shownArea][0],'更多幽灵：'+areaNames[shownArea][1])}>
        <ul>{listed.map(t=>{
          const days=waitingDays(t,day)
          return <li key={t.id}><button aria-label={w('Find task','定位任务')+' · '+displayTitle(t,locale)} onClick={()=>meet(t.id,false)}>
            <span className="overflow-portrait" aria-hidden="true"><SpiritPortrait className="ghost-body" task={t}/></span>
            <span className="overflow-title">{displayTitle(t,locale)}</span>{days>0&&<small aria-hidden="true">{w(days+'d','跨天 '+days+' 天')}</small>}
          </button></li>
        })}</ul>
        {hiddenPages>1&&<nav aria-label={w('More spirits pages','更多幽灵翻页')}>
          <button disabled={listPage===0} aria-label={w('Previous spirits','上一组幽灵')} onClick={()=>setHiddenPage(listPage-1)}><ChevronLeft size={14}/></button>
          <span>{w((listPage*hiddenPerPage+1)+'–'+(listPage*hiddenPerPage+listed.length)+' of '+hiddenTasks.length,(listPage*hiddenPerPage+1)+'–'+(listPage*hiddenPerPage+listed.length)+' / '+hiddenTasks.length)}</span>
          <button disabled={listPage===hiddenPages-1} aria-label={w('Next spirits','下一组幽灵')} onClick={()=>setHiddenPage(listPage+1)}><ChevronRight size={14}/></button>
        </nav>}
      </div>}
    </div>}
    <div className="room-metrics">
      <div><House/><span><strong data-testid="spirits-count">{tasks.length}</strong> {w(tasks.length===1?'spirit here':'spirits here','只幽灵')}</span></div>
      <div><Orbit/><span><strong>{lingering}</strong> {w('carried over','件跨天')}</span></div>
      <div><Sparkles/><span><strong>{done}</strong> {w('put to rest','件已释怀')}</span></div>
    </div>
    <div className="scene-note"><Feather size={14}/><span>{selectedTask?w('Following','正在定位')+' '+displayTitle(selectedTask,locale):tasks.length?w('Tap a spirit to meet it and see its task.','点一下幽灵，见见它，看看它牵挂的事。'):w('The room is quiet. Nothing needs your attention today.','小屋很宁静。当前没有需要处理的任务。')}</span>
    {expanded&&<button className="icon" aria-label={w('Close','关闭')} onClick={()=>collapse(true)}><X size={14}/></button>}</div>
  </>
  return <section className="room-card" ref={card} style={expanded?{height:inlineHeight.current}:undefined} aria-label={w('Living room illustration','生活小屋插画')}>
    {expanded?<dialog className="room-card expanded room-lightbox" ref={dialog} aria-label={w('Enlarged room','小屋大图')}
      onCancel={e=>{e.preventDefault();collapse(true)}}>
      {picture}
    </dialog>:picture}
  </section>
}
