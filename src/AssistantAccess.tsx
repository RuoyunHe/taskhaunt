import {useEffect, useRef, useState} from 'react'
import {Bot} from 'lucide-react'
import type {Locale} from './model'
import {formatDay, words} from './words'
import {Dialog} from './Dialogs'
import {checkRoom, claimed, forgetPairing, pairingInLink, releaseRoom, runBridge, samePairing, savedPairing, savePairing, setClaim,
  type BridgeActivity, type BridgeState, type ChosenRoom, type Intent, type Pairing, type RoomInfo} from './assistantBridge'

/** A pairing the user has not answered yet. `info` says which room the assistant uses, once checked. */
export interface Offer { pairing: Pairing; checked: boolean; info: RoomInfo | null }

export interface AssistantLink {
  pairing: Pairing | null
  offer: Offer | null
  state?: BridgeState
  /** The room the assistant uses, when it is another browser profile's. */
  chosen?: ChosenRoom | null
  last?: BridgeActivity
  allow: () => void
  decline: () => void
  disconnect: () => void
  /** Footer action: use this room. If the assistant uses another room, the user is asked first. */
  useHere: () => void
}

function clearPairingFromAddress() {
  if (!/(^|[#&])assistant=/.test(location.hash)) return
  const url = new URL(location.href)
  url.hash = ''
  history.replaceState(history.state, '', url)
}
const unchecked = (pairing: Pairing): Offer => ({pairing, checked:false, info:null})

export function useAssistantBridge(): AssistantLink {
  const [pairing, setPairing] = useState<Pairing | null>(savedPairing)
  const [offer, setOffer] = useState<Offer | null>(() => { const link = pairingInLink(); return link ? unchecked(link) : null })
  const [state, setState] = useState<BridgeState>()
  const [chosen, setChosen] = useState<ChosenRoom | null>()
  const [last, setLast] = useState<BridgeActivity>()
  // Restarting the bridge applies a new choice at once instead of at the next check.
  const [run, setRun] = useState(0)
  // What the user agreed to: choose this room if none is chosen, or replace the one they were shown.
  const intent = useRef<Intent | null>(claimed() ? {replace:null} : null)
  // The pairing code leaves the address bar straight away, whatever the user decides. A link opened
  // in a tab already showing TaskHaunt only changes the fragment, so listen for that too.
  useEffect(() => {
    clearPairingFromAddress()
    const opened = () => {
      const link = pairingInLink()
      if (!link) return
      clearPairingFromAddress()
      setOffer(unchecked(link))
    }
    addEventListener('hashchange', opened)
    return () => removeEventListener('hashchange', opened)
  }, [])
  // Before asking, find out whether the assistant already uses another room, so the question can say so.
  useEffect(() => {
    if (!offer || offer.checked) return
    let cancelled = false
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 1_500)
    void checkRoom(offer.pairing, controller.signal).then(result => {
      clearTimeout(timer)
      if (cancelled) return
      const info = result === 'rejected' || result === 'outdated' ? null : result
      if (info?.room === 'this' && samePairing(offer.pairing, savedPairing())) { setOffer(null); return }
      setOffer({...offer, checked:true, info})
    })
    return () => { cancelled = true; clearTimeout(timer); controller.abort() }
  }, [offer])
  useEffect(() => {
    if (!pairing) { setState(undefined); setChosen(undefined); return }
    return runBridge(pairing, {
      state: (next, info) => { setState(next); if (info) setChosen(info.room === 'other' ? info.chosen : null) },
      activity: activity => { if (activity.tool !== 'list_tasks') setLast(activity) },
      intent: () => intent.current,
      chose: () => { intent.current = null; setClaim(false) },
    })
  }, [pairing, run])
  // Pairing or disconnecting in one tab applies to the others.
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === 'taskhaunt:assistant' || event.key === null) setPairing(savedPairing()) }
    addEventListener('storage', sync)
    return () => removeEventListener('storage', sync)
  }, [])
  return {pairing, offer, state, chosen, last,
    allow() {
      if (!offer) return
      const other = offer.info?.room === 'other' ? offer.info.chosen : null
      intent.current = {replace:other?.key ?? null}
      // Choosing a room when none is chosen can wait for the server. A switch applies only to the choice just shown.
      setClaim(!other)
      savePairing(offer.pairing); setPairing(offer.pairing); setOffer(null); setLast(undefined); setRun(n => n + 1)
    },
    decline() { setOffer(null) },
    disconnect() {
      if (pairing) releaseRoom(pairing)
      intent.current = null
      forgetPairing(); setPairing(null); setLast(undefined)
    },
    useHere() {
      if (!pairing) return
      if (state === 'unchosen') { intent.current = {replace:null}; setClaim(true); setRun(n => n + 1); return }
      setOffer(unchecked(pairing))
    }}
}

const moment = (time: number, locale: Locale) => new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'zh-CN',
  {timeZone:'Asia/Singapore', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', hourCycle:'h23'}).format(time)

export function AssistantConsent({link, locale}: {link: AssistantLink; locale: Locale}) {
  const offer = link.offer!
  const w = words(locale), notNow = useRef<HTMLButtonElement>(null)
  // The safe choice starts focused. This runs after the dialog opens, which would otherwise focus its close button.
  useEffect(() => { notNow.current?.focus() }, [])
  const switching = offer.info?.room === 'other', other = switching ? offer.info!.chosen : null
  const replacing = !switching && !!link.pairing && !samePairing(link.pairing, offer.pairing)
  const where = other ? w(` (${other.browser ? other.browser + ', ' : ''}chosen ${moment(other.since, locale)})`,
    `（${other.browser ? other.browser + '，' : ''}${moment(other.since, locale)} 选定）`) : ''
  return <Dialog title={switching ? w('Switch the assistant to this My room?', '让助手改用这个「我的小屋」？') : w('Let an assistant manage My room?', '允许助手管理「我的小屋」？')} onClose={link.decline}>
    <div className="form assistant-consent">
      <p>{w('Your tasks are stored in this browser. If you allow it, the assistant you authorize, such as Codex or Claude Code, can read and modify the tasks in My room: list, add, edit, reschedule and complete them.',
        '你的任务保存在这个浏览器里。如果你允许，你授权的助手（例如 Codex 或 Claude Code）就可以读取和修改「我的小屋」里的任务：查看、添加、编辑、改期和完成。')}</p>
      <p>{w(`It connects through 127.0.0.1:${offer.pairing.port} while this page is open. It works with one My room at a time and never touches the demo room. You can disconnect at the bottom of the page at any time.`,
        `它在本页打开时通过 127.0.0.1:${offer.pairing.port} 连接。它一次只使用一个「我的小屋」，不会改动演示房间。你随时可以在页面底部断开。`)}</p>
      {switching && <p className="assistant-switch">{w(`The assistant is using My room in another browser or browser profile${where}. If you switch, it reads and modifies the tasks here instead and stops using the other room. That room keeps its tasks.`,
        `助手正在使用另一个浏览器或浏览器用户资料里的「我的小屋」${where}。如果切换，它会改为读取和修改这里的任务，不再使用那个小屋。那个小屋的任务会保留。`)}</p>}
      {replacing && <p>{w('This replaces the assistant connection you allowed before.', '这会替换之前允许的助手连接。')}</p>}
      <div className="modal-actions">
        <button ref={notNow} type="button" className="secondary" onClick={link.decline}>{w('Not now', '暂不')}</button>
        <button type="button" className="primary" onClick={link.allow}><Bot size={16}/>{switching ? w('Switch to this room', '切换到这里') : w('Allow', '允许')}</button>
      </div>
    </div>
  </Dialog>
}

function describe(activity: BridgeActivity, locale: Locale) {
  const w = words(locale), t = activity.title ?? ''
  if (!activity.ok) return w('A request from the assistant was not applied', '助手的一个请求没有生效')
  switch (activity.tool) {
  case 'create_task': return w(`Assistant added “${t}”`, `助手添加了「${t}」`)
  case 'edit_task': return w(`Assistant edited “${t}”`, `助手编辑了「${t}」`)
  case 'reschedule_task': return w(`Assistant moved “${t}” to ${activity.planDate ? formatDay(activity.planDate, locale) : 'another day'}`,
    `助手把「${t}」改到${activity.planDate ? ' ' + formatDay(activity.planDate, locale) : '另一天'}`)
  case 'complete_task': return w(`Assistant completed “${t}”`, `助手完成了「${t}」`)
  default: return ''
  }
}

/** Footer status while an assistant is paired, with the way to disconnect it. */
export function AssistantStatus({link, locale}: {link: AssistantLink; locale: Locale}) {
  if (!link.pairing) return null
  const w = words(locale), state = link.state ?? 'connecting'
  const label = state === 'connected' ? w('Assistant connected', '助手已连接')
    : state === 'elsewhere' ? w('Assistant is using My room in another browser or profile', '助手正在使用另一个浏览器或用户资料里的小屋')
    : state === 'unchosen' ? w('Assistant paired, not using this room yet', '助手已配对，尚未使用这个小屋')
    : state === 'offline' ? w('Assistant offline, reconnects when it starts', '助手未运行，启动后自动连接')
    : state === 'rejected' ? w('Assistant link no longer valid, open a new one', '助手链接已失效，请打开新链接')
    : state === 'outdated' ? w('Assistant bridge is out of date. Restart it, then refresh this page.', '助手桥接服务版本过旧。请重启它，然后刷新本页。')
    : w('Connecting to the assistant…', '正在连接助手…')
  const action = state === 'connected' && link.last && describe(link.last, locale)
  return <span className={'assistant-status is-' + state}>
    <Bot size={13} aria-hidden="true"/>
    <span role="status" title={action || undefined}>{label}{action ? ' · ' + action : ''}</span>
    {(state === 'elsewhere' || state === 'unchosen') && <button type="button" onClick={link.useHere}>{w('Use this room', '使用这个小屋')}</button>}
    <button type="button" onClick={link.disconnect}>{w('Disconnect', '断开')}</button>
  </span>
}
