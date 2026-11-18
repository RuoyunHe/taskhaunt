import {ArrowDownRight,ChevronLeft,ChevronRight,Feather} from 'lucide-react'
import type {Locale,Task} from './model'
import {displayTitle} from './model'
import {areaNames,spiritNames,words} from './words'

export function spriteFor(t:Task) {
  return t.category==='study'&&t.seed%2===1?'study-notes':t.category
}
const props={
  study:['Two loose pages circle an open book.','两张散页围着摊开的书打转。'],
  home:['Two scraps of linen hover above a folded bundle.','两块布料飘在叠好的织物旁。'],
  letters:['Two notes drift around a wax-sealed letter.','两张信笺绕着一封蜡封信打转。'],
  keepsakes:['Two small keys orbit a keepsake box.','两把钥匙在小木盒旁轻轻晃动。']
} as const
export function SpiritNotes({tasks,selected,locale,onSelect,onLocate}:{tasks:Task[];selected:string|null;locale:Locale;onSelect:(id:string)=>void;onLocate:(id:string)=>void}){
  const w=words(locale),index=Math.max(0,tasks.findIndex(t=>t.id===selected)),task=tasks[index]
  if(!task)return null
  const glyph=spriteFor(task)
  const [englishNote,chineseNote]=props[task.category]
  const note=glyph==='study-notes'?w('Two loose pages follow a green spiral notebook.','两张散页跟着一本绿色线圈笔记本。'):w(englishNote,chineseNote)
  function step(n:number){onSelect(tasks[(index+n+tasks.length)%tasks.length].id)}
  return <aside className="spirit-notes" aria-label={w('Spirit notes','幽灵观察笔记')}>
    <div className="notes-head"><span><Feather size={13}/>{w('Spirit notes','幽灵观察笔记')}</span><div><button disabled={tasks.length<2} aria-label={w('Previous spirit','上一只幽灵')} onClick={()=>step(-1)}><ChevronLeft size={15}/></button><small>{index+1} / {tasks.length}</small><button disabled={tasks.length<2} aria-label={w('Next spirit','下一只幽灵')} onClick={()=>step(1)}><ChevronRight size={15}/></button></div></div>
    <div className="notes-body"><span className="specimen"><svg viewBox="0 0 110 110" aria-hidden="true"><use href={import.meta.env.BASE_URL+'art/spirits.svg#'+glyph}/></svg></span><div><small>{w(...spiritNames[task.category])} · {w(...areaNames[task.category])}</small><h3>{displayTitle(task,locale)}</h3><p>{note}</p></div></div>
    <button className="locate-note" onClick={()=>onLocate(task.id)}>{w('Locate this task','定位这件事')}<ArrowDownRight size={13}/></button>
  </aside>
}
