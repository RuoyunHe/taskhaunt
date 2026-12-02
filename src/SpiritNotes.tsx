import { ArrowDownRight, ChevronLeft, ChevronRight, Feather } from 'lucide-react'
import { arrivalDay, displayTitle, waitingDays, type Locale, type Task } from './model'
import type { SeatMap } from './seating'
import { areaNames, spiritNames, words } from './words'
import './spirit-portraits.css'

const sprite = import.meta.env.BASE_URL + 'art/spirits.svg#'
const portraits = {
  study: ['study', 'study-notes'],
  home: ['home', 'home-basket'],
  letters: ['letters', 'letters-quill'],
  keepsakes: ['keepsakes-watch', 'keepsakes'],
} as const

export function spriteFor(task: Task) {
  return portraits[task.category][task.seed % 2 === 0 ? 0 : 1]
}

const descriptions = {
  study: ['Two loose pages circle an open book.', '两张散页围着摊开的书打转。'],
  'study-notes': ['Two loose pages follow a green spiral notebook.', '两张散页跟着一本绿色线圈笔记本。'],
  home: ['Two scraps of linen drift beside a folded quilt.', '两块布料在叠好的被子旁飘动。'],
  'home-basket': ['Two scraps of linen drift over its wicker laundry basket.', '两块布料在藤编衣篮上方飘动。'],
  letters: ['Two notes circle a wax-sealed letter.', '两张信笺绕着一封蜡封信打转。'],
  'letters-quill': ['Two notes follow its feather quill and square ink bottle.', '两张信笺跟着羽毛笔和方墨水瓶打转。'],
  keepsakes: ['Two little keys orbit a wooden keepsake box.', '两把小钥匙在纪念品木盒旁打转。'],
  'keepsakes-watch': ['Two little keys drift beside an old pocket watch.', '两把小钥匙在老怀表旁轻轻晃动。'],
} as const

const belongings = {
  study: ['two loose pages', '两张散页'],
  home: ['two scraps of linen', '两块布料'],
  letters: ['two little notes', '两张信笺'],
  keepsakes: ['two little keys', '两把小钥匙'],
} as const

export function describeSpirit(task: Task, locale: Locale, seat?: number) {
  const w = words(locale)
  // A spirit with the user's own image keeps its corner's belongings, but not the costume or bell.
  if (task.image) {
    const [en, zh] = belongings[task.category]
    return w(`It wears the image you chose, with ${en} beside it.`, `它换上了你选的图片，身边还有${zh}。`)
  }
  const [englishNote, chineseNote] = descriptions[spriteFor(task)]
  return w(englishNote, chineseNote) + (seat === 1 ? w(' A brass bell hangs at its side.', '腰边还系着一只黄铜铃。') : '')
}

interface PortraitProps {
  task: Task
  seat?: number
  farewell?: boolean
  className?: string
}

export function SpiritPortrait({ task, seat, farewell = false, className }: PortraitProps) {
  // The user's image replaces the costume everywhere the spirit appears: in the room, its farewell,
  // its card, the notes and the hidden-spirit list. It is never mirrored.
  if (task.image) return <svg className={[className, 'has-image'].filter(Boolean).join(' ')} viewBox="0 0 110 110" aria-hidden="true" focusable="false">
    <image href={task.image} x="4" y="4" width="102" height="102" preserveAspectRatio="xMidYMid meet"/>
  </svg>
  const glyph = spriteFor(task)
  const pose = farewell ? (glyph === 'study' ? 'farewell' : glyph + '-farewell') : glyph
  const carriesBell = seat === 1
  return <svg className={className} viewBox="0 0 110 110" aria-hidden="true" focusable="false">
    <g transform={carriesBell ? 'translate(110 0) scale(-1 1)' : undefined}>
      <use href={sprite + pose}/>
      {carriesBell && <g className="spirit-bell" strokeLinecap="round" strokeLinejoin="round">
        <path d="M29 64q1 6-4.3 9.6-5.7 3.9-8.7 8" fill="none" stroke="#725164" strokeWidth="3.8"/>
        <path d="M29 63.5q.7 5.5-4.9 9.2-5.4 3.8-8.2 8" fill="none" stroke="#c47c72" strokeWidth="2.1"/>
        <path d="M18.8 76q-6.6-6.4-9-3.3 1.2 3.8 7.4 4.9-1 5.1 1.5 6.2 3-1.3 1.2-6.5 5.3-.9 6.6-4.3-3-2.4-7.7 3Z" fill="#cc8876" stroke="#775d69" strokeWidth="1.15"/>
        <g transform="rotate(16 16 88)">
          <ellipse cx="16" cy="79.9" rx="2.4" ry="3" fill="none" stroke="#825e51" strokeWidth="1.65"/>
          <ellipse cx="16" cy="95.4" rx="2.7" ry="3.2" fill="#dba568" stroke="#755550" strokeWidth="1.5"/>
          <path d="M6.7 91.9c3-1.8 3.2-3.8 3.7-6.2.5-3.6 2.4-5.6 5.4-5.7 3.8-.1 5.9 2.7 6.1 6 .3 2.1.7 3.8 3.5 5.8l.4 2.2q-9 3-19.6-.1Z" fill="#dba563" stroke="#71545a" strokeWidth="1.65"/>
          <path d="M12.3 87.9q.5-4.3 3-5m-6.2 9.4q6.9 1.5 13.8-.1" fill="none" stroke="#ffe1a0" strokeWidth="1.35"/>
        </g>
      </g>}
    </g>
  </svg>
}

interface NotesProps {
  tasks: Task[]
  day: string
  selected: string | null
  locale: Locale
  seats?: SeatMap
  onSelect: (id: string) => void
  onLocate: (id: string) => void
}

export function SpiritNotes({ tasks, day, selected, locale, seats, onSelect, onLocate }: NotesProps) {
  const w = words(locale)
  if (!tasks.length) return null
  const chosen = tasks.findIndex(task => task.id === selected)
  // Suggest the longest-waiting spirit, but not one its owner has already planned for a later day.
  const planned = (t: Task) => t.planDate <= day
  const index = chosen >= 0 ? chosen : tasks.reduce((first, candidate, i) => {
    const best = tasks[first]
    if (planned(candidate) !== planned(best)) return planned(candidate) ? i : first
    return arrivalDay(candidate) < day && arrivalDay(candidate) < arrivalDay(best) ? i : first
  }, 0)
  const task = tasks[index]
  const seat = seats?.[task.id]?.seat
  const waiting = waitingDays(task, day)
  function step(offset: number) {
    onSelect(tasks[(index + offset + tasks.length) % tasks.length].id)
  }
  return <aside className="spirit-notes" aria-label={w('Spirit notes', '幽灵观察笔记')}>
    <div className="notes-head">
      <span><Feather size={13}/>{w('Spirit notes', '幽灵观察笔记')}</span>
      <div>
        <button disabled={tasks.length < 2} aria-label={w('Previous spirit', '上一只幽灵')} onClick={() => step(-1)}><ChevronLeft size={15}/></button>
        <small>{index + 1} / {tasks.length}</small>
        <button disabled={tasks.length < 2} aria-label={w('Next spirit', '下一只幽灵')} onClick={() => step(1)}><ChevronRight size={15}/></button>
      </div>
    </div>
    <div className="notes-body">
      <span className="specimen"><SpiritPortrait task={task} seat={seat}/></span>
      <div aria-live="polite" aria-atomic="true">
        <small>{w(...spiritNames[task.category])} · {w(...areaNames[task.category])}{waiting > 0 && <> · <span data-testid="spirit-wait">{w(`Waiting ${waiting} ${waiting === 1 ? 'day' : 'days'}`, `已等 ${waiting} 天`)}</span></>}</small>
        <h3>{displayTitle(task, locale)}</h3>
        <p>{describeSpirit(task, locale, seat)}</p>
      </div>
    </div>
    <div className="notes-actions">
      <button className="locate-note" onClick={() => onLocate(task.id)}>{w('Locate this task', '定位这件事')}<ArrowDownRight size={13}/></button>
    </div>
  </aside>
}
