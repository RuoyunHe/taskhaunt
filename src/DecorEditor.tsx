import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Check, Hand, LampFloor, Minus, RotateCcw, Sprout, Telescope } from 'lucide-react'
import { defaultDecor, type RoomDecor } from './decor'
import { Dialog } from './Dialogs'
import type { Locale } from './model'
import { RoomBackdrop } from './RoomBackdrop'
import { words } from './words'
import './decor-editor.css'

type Piece = 'rug' | 'stool'
type DecorPosition = RoomDecor['rugPosition']
type Bilingual = readonly [string, string]

const themes = [
  { value: 'lamplight', label: ['Lamplit cottage', '灯火小屋'], icon: LampFloor },
  { value: 'conservatory', label: ['Glasshouse', '玻璃花房'], icon: Sprout },
  { value: 'observatory', label: ['Star observatory', '星象阁'], icon: Telescope }
] as const
const rugs = [
  { value: 'heirloom', label: ['Heirloom', '传家纹'] },
  { value: 'botanical', label: ['Botanical', '植物纹'] },
  { value: 'celestial', label: ['Celestial', '星月纹'] },
  { value: 'none', label: ['No rug', '无地毯'] }
] as const
const stools = [
  { value: 'oak', label: ['Oak', '橡木凳'] },
  { value: 'velvet', label: ['Velvet', '丝绒凳'] },
  { value: 'cane', label: ['Cane', '藤编凳'] },
  { value: 'none', label: ['No stool', '无凳子'] }
] as const
const positions = [
  { value: 'left', label: ['Left', '靠左'] },
  { value: 'center', label: ['Center', '居中'] },
  { value: 'right', label: ['Right', '靠右'] }
] as const

interface FurnitureProps<Kind extends Piece> {
  piece: Kind
  locale: Locale
  style: RoomDecor[Kind]
  position: DecorPosition
  choices: ReadonlyArray<{value: RoomDecor[Kind]; label: Bilingual}>
  onStyle: (style: RoomDecor[Kind]) => void
  onPlace: (position: DecorPosition) => void
}

function Furniture<Kind extends Piece>({piece, style, position, locale, choices, onStyle, onPlace}: FurnitureProps<Kind>) {
  const group = useId(), w = words(locale)
  const name = piece === 'rug' ? w('Rug', '地毯') : w('Stool', '凳子')
  return <div className="decor-furniture">
    <fieldset className="decor-options">
      <legend>{name}</legend>
      <div className="decor-materials">
        {choices.map(choice => <label key={choice.value} className={'decor-material' + (choice.value === style ? ' is-picked' : '')}>
          <input type="radio" name={group + '-style'} value={choice.value} checked={choice.value === style}
            onChange={() => onStyle(choice.value)} />
          <span aria-hidden="true" className={'decor-sample sample-' + piece + ' material-' + choice.value}>
            {choice.value === 'none' ? <Minus size={15}/> : <span/>}
          </span>
          <span>{w(...choice.label)}</span>
        </label>)}
      </div>
    </fieldset>
    {style !== 'none' && <fieldset className="decor-position-options">
      <legend className="decor-sr">{name}{w(' position','位置')}</legend>
      <span aria-hidden="true" className="decor-position-caption">{w('Placement', '位置')}</span>
      <div className="decor-positions">
        {positions.map(item => <label key={item.value} className={position === item.value ? 'is-picked' : ''}>
          <input type="radio" name={group + '-position'} value={item.value} checked={position === item.value}
            aria-label={name + (locale === 'en' ? ' ' + item.value : item.label[1])} onChange={() => onPlace(item.value)}/>
          {w(item.label[0], item.label[1])}
        </label>)}
      </div>
    </fieldset>}
  </div>
}

interface EditorProps {
  value: RoomDecor
  locale: Locale
  onClose: () => void
  onSave: (changes: Partial<RoomDecor>) => Promise<boolean>
}

function difference(base: RoomDecor, next: RoomDecor): Partial<RoomDecor> {
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== base[key as keyof RoomDecor]))
}

export function DecorEditor({value, locale, onClose, onSave}: EditorProps) {
  const w = words(locale), themeGroup = useId()
  const [changes, setChanges] = useState<Partial<RoomDecor>>({})
  const [saving, setSaving] = useState(false), [failed, setFailed] = useState(false)
  const pending = useRef(false)
  const [opener] = useState(() => document.activeElement instanceof HTMLElement ? document.activeElement : null)
  useEffect(() => () => { if (opener?.isConnected) opener.focus({preventScroll: true}) }, [opener])
  const draft: RoomDecor = {...value, ...changes}

  function adjust(changed: Partial<RoomDecor>) {
    setChanges(previous => difference(value, {...value, ...previous, ...changed}))
    setFailed(false)
  }
  function place(piece: Piece, position: DecorPosition) {
    adjust(piece === 'rug' ? {rugPosition: position} : {stoolPosition: position})
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const patch = difference(value, draft)
    if (Object.keys(patch).length === 0) { onClose(); return }
    pending.current = true
    setSaving(true)
    setFailed(false)
    try {
      if (await onSave(patch)) onClose()
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }
  return <Dialog title={w('Decorate room', '装饰小屋')} onClose={() => {if (!pending.current) onClose()}}>
    <form className="decor-editor" onSubmit={submit} aria-busy={saving}
      onKeyDownCapture={event => {if (pending.current && event.key === 'Escape') event.preventDefault()}}>
      <div className="decor-scroll" inert={saving}>
        <div className="decor-layout">
          <div className="decor-theme-panel">
            <div className="decor-preview" role="group" aria-label={w('Room preview', '小屋预览')}>
              <RoomBackdrop locale={locale} decor={draft} onPlace={place}/>
            </div>
            <p className="decor-drag-hint"><Hand size={13} aria-hidden="true"/>{w('Drag the rug or stool to the left, center or right.', '拖动地毯或凳子，可摆在左侧、中间或右侧。')}</p>
            <fieldset className="decor-options decor-theme-options"><legend>{w('Room theme','房间主题')}</legend>
              <div className="decor-themes">{themes.map(({value: theme, label, icon: Icon}) =>
                <label key={theme} className={'decor-theme theme-' + theme + (draft.theme === theme ? ' is-picked' : '')}>
                  <input type="radio" name={themeGroup} value={theme} checked={draft.theme === theme} onChange={() => adjust({theme})}/>
                  <span className="decor-theme-band" aria-hidden="true"><Icon size={21} strokeWidth={1.65}/>{draft.theme === theme && <Check size={12} className="decor-theme-check"/>}</span>
                  <span className="decor-theme-name">{w(label[0], label[1])}</span>
                </label>)}</div>
            </fieldset>
          </div>
          <div className="decor-furnishings">
            <Furniture piece="rug" choices={rugs} style={draft.rug} position={draft.rugPosition} locale={locale}
              onStyle={rug => adjust({rug})} onPlace={position => place('rug', position)}/>
            <Furniture piece="stool" choices={stools} style={draft.stool} position={draft.stoolPosition} locale={locale}
              onStyle={stool => adjust({stool})} onPlace={position => place('stool', position)}/>
          </div>
        </div>
      </div>
      {failed && <p role="alert" className="decor-error">{w('Your changes could not be saved. Try saving again.', '装饰未能保存，请重试。')}</p>}
      <div className="decor-footer">
        <button type="button" className="decor-reset" disabled={saving} onClick={() => adjust(defaultDecor)}><RotateCcw size={14}/>{w('Reset to defaults', '恢复默认')}</button>
        <button type="button" className="secondary" disabled={saving} onClick={onClose}>{w('Cancel', '取消')}</button>
        <button type="submit" className="primary" disabled={saving}><Check size={15}/>{saving ? w('Saving…', '保存中…') : w('Save changes', '保存装饰')}</button>
      </div>
    </form>
  </Dialog>
}
