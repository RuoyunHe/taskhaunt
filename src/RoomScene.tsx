import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Armchair, BookOpen, Box, ChevronRight, CloudMoon, Feather, House, Mail, Maximize2, Minimize2, Moon, Orbit, Sparkles, Wind, X } from 'lucide-react'
import { age, areas, displayTitle, type Area, type Locale, type Task, type Weather } from './model'
import { areaNames, weatherNames, words } from './words'
import { atmosphere } from './weather'
import {describeSpirit,SpiritPortrait} from './SpiritNotes'
import {type SeatProjection} from './seating'
import './room-feedback.css'
import {RoomBackdrop} from './RoomBackdrop'
import type {RoomDecor} from './decor'
import {type FocusSession} from './focus'
import {SceneCandle} from './FocusCandle'

export const areaIcons={study:BookOpen,home:Armchair,letters:Mail,keepsakes:Box}
const anchors:Record<Area,[number,number][]>={study:[[235,268],[357,283]],home:[[121,376],[240,405]],letters:[[633,218],[741,237]],keepsakes:[[776,375],[865,399]]}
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
  onSelect:(id:string)=>void; onMore:(area:Area)=>void
}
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
    <Prop task={task} index={0}/><Prop task={task} index={1}/>
  </div>
}
function Spirit({task,seat,leaving,selected,day,locale,onSelect}:{task:Task;seat:number;leaving:boolean;selected:boolean;day:string;locale:Locale;onSelect:(id:string)=>void}) {
  const point=anchors[task.category][seat]
  if(!point) return null
  const days=age(day,task.planDate)
  const title=displayTitle(task,locale), w=words(locale)
  const style={left:point[0]/10+'%',top:point[1]/5.6+'%','--phase':-(task.seed%21)/10+'s','--tilt':(seat%2===0?-1:1)*3+'deg','--farewell':atmosphere.farewellMs+'ms'} as CSSProperties
  return <div className={['spirit-anchor',selected?'is-selected':'',leaving?'is-leaving':'',days?'is-lingering':'',seat%2?'right-spirit':'left-spirit'].join(' ')} style={style}
    data-task-id={task.id} data-slot={seat} data-area={task.category} data-leaving={leaving}>
    <span className="local-halo"/>{days>0&&<span className={'age-trace '+(days>=3?'deep':'')} aria-hidden="true"/>}
    <SpiritArtwork task={task} leaving={leaving} seat={seat}/>
    {!leaving&&<button className="spirit-target" aria-label={w('Find task','定位任务')+' · '+title} aria-description={describeSpirit(task,locale,seat)} title={title} aria-pressed={selected} onClick={()=>onSelect(task.id)}>
      <span className="spirit-tag">{title}</span>
    </button>}
  </div>
}
export function RoomScene({tasks,projection,leaving,selected,day,locale,weather,done,onSelect,onMore,decor,onDecorate,focus}:Props){
  const [expanded,setExpanded]=useState(false)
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
  },[expanded])
  function collapse(restoreFocus:boolean){
    if(!expanded)return
    returnToButton.current=restoreFocus
    dialog.current?.close()
    setExpanded(false)
  }
  function locate(id:string){
    collapse(false)
    onSelect(id)
  }
  const w=words(locale), WeatherIcon=weatherIcons[weather]
  const lingering=tasks.filter(t=>t.planDate<day).length
  const hidden=areas.map(area=>({area,count:projection.overflow[area].length})).filter(x=>x.count>0)
  const selectedTask=tasks.find(t=>t.id===selected)
  const candleSeat=focus&&projection.seated.find(s=>s.task.id===focus.taskId)
  const candleAnchor=candleSeat&&anchors[candleSeat.area][candleSeat.seat]
  const picture=<>
    <div className={'room-picture weather-'+weather} data-weather={weather}>
      <RoomBackdrop decor={decor} locale={locale}/>
      <span className="atmosphere-wash"/><Threads weather={weather}/>
      {focus&&candleAnchor&&<span className="spirit-candle" aria-hidden="true" style={{left:candleAnchor[0]/10+'%',top:candleAnchor[1]/5.6+'%'}}><SceneCandle session={focus}/></span>}
      {areas.map(area=>{
        const active=tasks.filter(t=>t.category===area)
        if(!active.length) return null
        const [x,y]=anchors[area][0]
        return <span key={area} className={'shared-shade '+(active.some(t=>t.planDate<day)?'old':'')} style={{left:x/10+'%',top:y/5.6+'%',opacity:Math.min(.65,.12+active.length*.09)}}/>
      })}
      {projection.seated.map(({task,seat})=><Spirit key={task.id} task={task} seat={seat} leaving={false} selected={selected===task.id} day={day} locale={locale} onSelect={locate}/>)}
      {projection.reserved.map(({task,seat})=>{
        const farewell=leaving.find(f=>f.task.id===task.id)
        return farewell&&<Spirit key={task.id+'-'+farewell.token} task={farewell.task} seat={seat} leaving selected={false} day={day} locale={locale} onSelect={onSelect}/>
      })}
      <div className="picture-top"><span className="weather-pill"><WeatherIcon size={14}/>{w(...weatherNames[weather])}</span>
        <div className="picture-actions">
        {!expanded&&<button className="picture-expand room-decorate" aria-label={w('Decorate room','装饰小屋')} onClick={onDecorate}><Armchair size={16}/>{w('Decorate','布置')}</button>}
        <button ref={expandButton} className="picture-expand" autoFocus={expanded} aria-label={expanded?w('Close enlarged room','关闭大图'):w('Enlarge room','放大小屋')} onClick={()=>{
          if(expanded){collapse(true);return}
          inlineHeight.current=card.current?.getBoundingClientRect().height??0
          setExpanded(true)
        }}>{expanded?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button></div></div>
      {hidden.length>0&&<div className="overflow-controls">{hidden.map(x=><button key={x.area} onClick={()=>{collapse(false);onMore(x.area)}}>+{x.count} {w(...areaNames[x.area])} <ChevronRight size={11}/></button>)}</div>}
    </div>
    <div className="room-metrics">
      <div><House/><span><strong data-testid="spirits-count">{tasks.length}</strong> {w(tasks.length===1?'spirit here':'spirits here','只幽灵')}</span></div>
      <div><Orbit/><span><strong>{lingering}</strong> {w('carried over','件跨天')}</span></div>
      <div><Sparkles/><span><strong>{done}</strong> {w('put to rest','件已释怀')}</span></div>
    </div>
    <div className="scene-note"><Feather size={14}/><span>{selectedTask?w('Following','正在定位')+' '+displayTitle(selectedTask,locale):tasks.length?w('Select a spirit to find its task.','点一下幽灵，就能找到它牵挂的事。'):w('The room is quiet. Nothing needs your attention today.','小屋很宁静。当前没有需要处理的任务。')}</span>
    {expanded&&<button className="icon" aria-label={w('Close','关闭')} onClick={()=>collapse(true)}><X size={14}/></button>}</div>
  </>
  return <section className="room-card" ref={card} style={expanded?{height:inlineHeight.current}:undefined} aria-label={w('Living room illustration','生活小屋插画')}>
    {expanded?<dialog className="room-card expanded room-lightbox" ref={dialog} aria-label={w('Enlarged room','小屋大图')}
      onCancel={e=>{e.preventDefault();collapse(true)}}>
      {picture}
    </dialog>:picture}
  </section>
}
