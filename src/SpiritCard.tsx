import type {CSSProperties, KeyboardEvent, Ref} from 'react'
import {useId} from 'react'
import {BookOpen, Check, Flame, X} from 'lucide-react'
import {displayTitle, waitingDays, type Locale, type Task} from './model'
import {areaNames, dayLabel, repeatNames, words} from './words'
import {SpiritPortrait} from './SpiritNotes'
import './spirit-card.css'

export type Mood = 'fresh' | 'waiting' | 'restless'
/** How a spirit greets you depends only on its own task: how long it has been waiting. */
export function moodOf(task: Task, day: string): Mood {
  const days = waitingDays(task, day)
  return days >= 3 ? 'restless' : days > 0 ? 'waiting' : 'fresh'
}

interface Props {
  id: string
  task: Task
  seat?: number
  day: string
  locale: Locale
  /** Changes on every tap, so the portrait greets you again. */
  greet: number
  greeting: boolean
  /** The spirit's horizontal position in the picture, in percent. The card points to it. */
  from?: number
  /** A candle is already lit, so the action shows it instead of lighting a second one. */
  focusing: boolean
  panelRef: Ref<HTMLElement>
  onComplete: (id: string) => void
  onFocus: (id: string) => void
  onLocate: (id: string) => void
  onClose: (returnFocus: boolean) => void
}

// The card under the picture for the spirit you just tapped.
export function SpiritCard({id, task, seat, day, locale, greet, greeting, from, focusing, panelRef, onComplete, onFocus, onLocate, onClose}: Props) {
  const w = words(locale), titleId = useId(), metaId = useId(), moodId = useId()
  const mood = moodOf(task, day), days = waitingDays(task, day)
  const line = mood === 'fresh' ? w('It perks up to say hello.', '它精神一振，向你打招呼。')
    : mood === 'waiting' ? w(`It has waited ${days} ${days === 1 ? 'day' : 'days'} and is glad to see you.`, `它等了 ${days} 天，很高兴见到你。`)
    : w(`It has waited ${days} days and is getting restless.`, `它已经等了 ${days} 天，有些坐立不安。`)
  function keys(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    // Close the card only, not the enlarged room around it.
    event.preventDefault(); event.stopPropagation()
    onClose(true)
  }
  return <section id={id} ref={panelRef} className={'spirit-card mood-' + mood + (from === undefined ? '' : ' points')} role="group"
    aria-labelledby={titleId} aria-describedby={metaId + ' ' + moodId} tabIndex={-1} data-card-task={task.id}
    style={from === undefined ? undefined : {'--from': from + '%'} as CSSProperties} onKeyDown={keys}>
    {/* The card picks its layout from its own width (see spirit-card.css), not the screen's. */}
    <div className="spirit-card-body">
      <span className="spirit-card-portrait" aria-hidden="true">
        <span key={greet} className={'spirit-card-figure' + (greeting ? ' is-greeting' : '')}><SpiritPortrait className="ghost-body" task={task} seat={seat}/></span>
      </span>
      <div className="spirit-card-text">
        <h3 id={titleId}>{displayTitle(task, locale)}</h3>
        <p id={metaId} className="spirit-card-meta">{[w(...areaNames[task.category]), dayLabel(task, day, locale), task.repeat && w(...repeatNames[task.repeat])].filter(Boolean).join(' · ')}</p>
        <p id={moodId} className="spirit-card-mood">{line}</p>
      </div>
      <div className="spirit-card-actions">
        <button type="button" className="spirit-card-complete" onClick={() => onComplete(task.id)}><Check size={16} aria-hidden="true"/>{w('I finished it', '我完成了')}</button>
        <button type="button" className="spirit-card-focus" onClick={() => onFocus(task.id)}><Flame size={15} aria-hidden="true"/>{focusing ? w('View focus candle', '查看专注烛灯') : w('Focus for 5 min', '陪它专注 5 分钟')}</button>
        <button type="button" className="spirit-card-open" onClick={() => onLocate(task.id)}><BookOpen size={15} aria-hidden="true"/>{w('Open in ledger', '在任务簿中打开')}</button>
      </div>
    </div>
    <button type="button" className="spirit-card-close" aria-label={w('Close spirit card', '关闭幽灵卡片')} onClick={() => onClose(true)}><X size={16}/></button>
  </section>
}
