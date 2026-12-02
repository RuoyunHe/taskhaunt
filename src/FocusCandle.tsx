import {useEffect, useRef, useState} from 'react'
import {Check, Flame, Pause, Play, Wind} from 'lucide-react'
import {candleLength, remaining, type FocusSession} from './focus'
import {displayTitle, type Locale, type Task} from './model'
import {words} from './words'
import './focus-candle.css'

export function WaxCandle({lit, fraction=1}:{lit:boolean; fraction?:number}) {
  const top=36+(1-fraction)*19
  return <svg className="wax-candle" viewBox="0 0 72 84" fill="none" aria-hidden="true">
    {lit&&<ellipse className="candle-aura" cx="36" cy={top-11} rx="31" ry="28" fill="#f8ce72" opacity=".16"/>}
    <path d="M12 67q23-9 48 0l-3 6q-21 9-42-1z" fill="#776644" stroke="#372e22" strokeWidth="2"/>
    <ellipse cx="36" cy="67" rx="23" ry="5" fill="#c6a066" stroke="#635037" strokeWidth="1.5"/>
    <path d={`M26 ${top}q9-4 18 0V66q-9 5-18 0Z`} fill="#f2d294" stroke="#705735" strokeWidth="1.4"/>
    <path d={`M27 ${top+1}q7 2 8 0v6q1 3 3 0v-7l5-.5`} stroke="#ad8249" strokeWidth="1.5"/>
    <path d={`M36 ${top}l1-5`} stroke="#412c25" strokeWidth="2" strokeLinecap="round"/>
    {lit&&<g className="candle-flame"><path d={`M37 ${top-4}c-12-2-7-10-1-19-1 7 10 12 5 17z`} fill="#e7a14b"/><path d={`M36 ${top-5}q-4-3 2-10 5 6-1 10z`} fill="#fff1c1"/></g>}
  </svg>
}

function useRemaining(session:FocusSession) {
  const [now,setNow]=useState(Date.now)
  const ms=remaining(session,now)
  const ticking=session.until!==null && ms>0
  useEffect(()=>{
    const tick=()=>setNow(Date.now())
    tick()
    if(!ticking)return
    const timer=window.setInterval(tick,1000)
    document.addEventListener('visibilitychange',tick)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick)}
  },[session.id,session.until,ticking])
  return ms
}

export function SceneCandle({session}:{session:FocusSession}) {
  const time=useRemaining(session)
  return <WaxCandle lit={session.until!==null && time>0} fraction={time/candleLength}/>
}

export type CandleAction='pause'|'resume'|'stop'|'relight'
interface Props {
  session:FocusSession
  task:Task
  locale:Locale
  onChange:(session:FocusSession,action:CandleAction)=>Promise<boolean>
  onFinish:()=>Promise<void>
}

const clock=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')

// The tab title carries the candle, so it can be followed from the window where the work happens.
function useCandleTitle(text:string) {
  useEffect(()=>{
    const previous=document.title
    document.title=text
    return ()=>{document.title=previous}
  },[text])
}

export function FocusCandle({session,task,locale,onChange,onFinish}:Props) {
  const w=words(locale)
  const [busy,setBusy]=useState(false)
  const pending=useRef(false)
  const time=useRemaining(session), seconds=Math.ceil(time/1000)
  const ended=time===0, paused=session.until===null
  const title=displayTitle(task,locale)
  useCandleTitle((ended?w('Time’s up','时间到'):paused?w('Paused','已暂停'):clock(seconds))+' · '+title+' · TaskHaunt')
  async function act(action:CandleAction|'finish') {
    if(pending.current)return
    pending.current=true;setBusy(true)
    try{if(action==='finish')await onFinish();else await onChange(session,action)}
    finally{pending.current=false;setBusy(false)}
  }
  return <section id="focus-candle" className="focus-candle" aria-label={w('Focus candle','专注烛灯')} tabIndex={-1}>
    <div className="focus-art"><WaxCandle lit={!ended&&!paused} fraction={time/candleLength}/></div>
    <div className="focus-details"><span className="focus-label" role="status">{ended?w('Five minutes together','一起度过了五分钟'):paused?w('Candle paused','专注已暂停'):w('Focus candle','专注烛灯')}</span>
      <h2>{title}</h2>
      {ended?<p>{w('Did you finish what you set out to do?','这件事做完了吗？')}</p>:<span role="timer" aria-live="off" className="focus-time">{clock(seconds)}</span>}
    </div>
    <div className="focus-actions">
      <button disabled={busy} className="focus-finish" onClick={()=>void act('finish')}><Check size={14}/>{w('I finished this task','我完成了')}</button>
      <div className="focus-small">
      {!ended&&<button disabled={busy} onClick={()=>void act(paused?'resume':'pause')}>{paused?<Play size={12}/>:<Pause size={12}/>} {paused?w('Resume','继续'):w('Pause','暂停')}</button>}
      {ended&&<button disabled={busy} onClick={()=>void act('relight')}><Flame size={13}/>{w('Light another candle','再点一支烛灯')}</button>}
      <button disabled={busy} onClick={()=>void act('stop')}><Wind size={13}/>{ended?w('Leave task open','留待继续'):w('End session','结束专注')}</button></div>
    </div>
  </section>
}
