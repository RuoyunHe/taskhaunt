import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {ArrowDownToLine, ArrowUpFromLine, BookOpen, CalendarDays, Check, Feather, Ghost, ShieldCheck, X} from 'lucide-react'
import {areas,displayTitle,exportRoom,readRoomBackup,type Area,type Draft,type Locale,type Room,type Task} from './model'
import {areaNames,words} from './words'
import {areaIcons} from './RoomScene'

export function Dialog({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  const ref=useRef<HTMLDialogElement>(null), id=useId()
  useEffect(()=>{const box=ref.current!;box.showModal();return ()=>box.close()},[])
  return <dialog ref={ref} aria-labelledby={id} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose()}}}>
    <header className="modal-head"><Feather aria-hidden="true" size={20}/><h2 id={id}>{title}</h2><button className="icon" type="button" aria-label="Close / 关闭" onClick={onClose}><X size={19}/></button></header>{children}
  </dialog>
}
export type RecoveredDraft={draft:Draft;toPersonal:boolean;message:string}
export function TaskForm({task,day,demoDay,recovered,locale,onSave,onClose}:{task?:Task;day:string;demoDay?:string;recovered?:RecoveredDraft;locale:Locale;onSave:(draft:Draft,toPersonal?:boolean)=>Promise<boolean|string>;onClose:()=>void}){
  const w=words(locale)
  const [toPersonal,setToPersonal]=useState(recovered?.toPersonal??true)
  const dateEdited=useRef(!!recovered)
  const [title,setTitle]=useState(recovered?.draft.title??(task?displayTitle(task,locale):'')),[category,setCategory]=useState<Area>(recovered?.draft.category??task?.category??'study'),[date,setDate]=useState(recovered?.draft.planDate??task?.planDate??day),[saving,setSaving]=useState(false),[err,setErr]=useState(recovered?.message??'')
  return <Dialog title={task?w('Edit task','编辑任务'):w('Add a task','添加一件事')} onClose={onClose}>
    <form className="form" onSubmit={async e=>{
      e.preventDefault()
      if(saving)return
      setSaving(true)
      const result=await onSave({title:task&&title===displayTitle(task,locale)?task.title:title,category,planDate:date},!!demoDay&&toPersonal)
      if(result!==true){
        setSaving(false)
        setErr(typeof result==='string'?result:w('Could not save. Your previous tasks are safe. Try again.','保存失败，原有任务仍在。请重试。'))
      }
    }}>
      <label>{w('Task name','任务名称')}<input autoFocus maxLength={140} required value={title} onChange={e=>setTitle(e.target.value)} placeholder={w('What’s on your mind?','有什么事正挂在心上？')}/></label>
      <fieldset><legend>{w('Where it belongs','它会住在哪里')}</legend><div className="area-picker">{areas.map(a=>{const I=areaIcons[a];return <label className={'area-choice '+(category===a?'picked':'')} key={a}><input type="radio" name="area" value={a} checked={category===a} onChange={()=>setCategory(a)}/><I size={17}/>{w(...areaNames[a])}</label>})}</div></fieldset>
      {demoDay&&<label>{w('Save to','保存位置')}<select value={toPersonal?'personal':'demo'} onChange={e=>{
        const personal=e.target.value==='personal'
        setToPersonal(personal)
        if(!dateEdited.current)setDate(personal?day:demoDay)
      }}><option value="personal">{w('My room','我的小屋')}</option><option value="demo">{w('Demo room','演示房间')}</option></select></label>}
      <label>{w('Planned date','计划日期')}<input type="date" required min="1000-01-01" max="9999-12-31" value={date} onChange={e=>{dateEdited.current=true;setDate(e.target.value)}}/></label>
      {err&&<p className="error" role="alert">{err}</p>}
      <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>{w('Close','关闭')}</button><button className="primary" disabled={saving||!title.trim()||!date}><Check size={16}/>{w('Save task','保存任务')}</button></div>
    </form>
  </Dialog>
}
export function Guide({locale,onClose}:{locale:Locale;onClose:()=>void}){
  const w=words(locale)
  const steps=[
    {icon:Ghost,title:w('Give a task a home','给任务安个家'),copy:w('Pick a corner when you add a task. Its spirit carries a book, linen, letter, or keepsake. Select it to find the matching entry.','添加时选一个角落，幽灵会拿着书、织物、信或藏物。点它就能找到对应任务。')},
    {icon:CalendarDays,title:w('Return tomorrow','明天再回来'),copy:w('An unfinished task keeps its place after midnight in Singapore. More work fills the room. Several lingering tasks draw out the cobwebs.','新加坡时间过了午夜，未完成的事还留在原位。任务越多，小屋越热闹；多件事跨天，角落才会结网。')},
    {icon:Ghost,title:w('Spend five minutes together','陪它专注五分钟'),copy:w('The spirit notes open on the task that has waited longest. Pick a spirit and light its focus candle. You can pause it or come back later.','观察笔记会先翻到等得最久的那只幽灵。选一只，点亮它的专注烛灯。中途可以暂停，也可以稍后回来。')},
    {icon:Feather,title:w('Let one spirit go','让一只幽灵释怀'),copy:w('Finish the real task, then mark it complete. Its own belongings settle. Undo brings it back. The Journal keeps completed and cancelled entries.','在现实中做完，再勾选完成。只有这只幽灵的物件归位。撤销可以请它回来，手记保留完成和取消的记录。')}
  ]
  return <Dialog title={w('Field guide','小屋指南')} onClose={onClose}><div className="guide">{steps.map(({icon:I,title,copy})=><section key={title}><I/><div><h3>{title}</h3><p>{copy}</p></div></section>)}<button className="primary" onClick={onClose}><BookOpen size={16}/>{w('Back to the room','回到小屋')}</button></div></Dialog>
}
export function BackupDialog({room,locale,onRestore,onClose}:{room:Room;locale:Locale;onRestore:(snapshot:Pick<Room,'tasks'|'decor'>)=>Promise<boolean>;onClose:()=>void}){
  const w=words(locale),file=useRef<HTMLInputElement>(null)
  const [pending,setPending]=useState<ReturnType<typeof readRoomBackup>|null>(null),[problem,setProblem]=useState(''),[busy,setBusy]=useState(false)
  const name=room.space==='demo'?w('Demo room','演示房间'):w('My room','我的小屋')
  const download=()=>{
    const blob=new Blob([JSON.stringify(exportRoom(room),null,2)],{type:'application/json'})
    const url=URL.createObjectURL(blob),link=document.createElement('a')
    link.href=url;link.download='TaskHaunt-'+room.space+'-backup.json';link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1500)
  }
  async function choose(f?:File){
    setProblem('');setPending(null);if(!f)return
    try{setPending(readRoomBackup(JSON.parse(await f.text())))}
    catch{setProblem(w('This file is not a valid TaskHaunt backup. Your room is unchanged.','文件未通过校验，小屋仍保留原数据。'))}
  }
  return <Dialog title={w('Room backup','小屋备份')} onClose={onClose}><div className="backup">
    <p><ShieldCheck size={17}/>{name} · {room.tasks.length} {w('saved entries','条本机记录')}</p>
    <p>{w('Your tasks and room decor live in this browser. Export a backup to take them to another device.','任务和房间布置保存在当前浏览器。导出备份，就能把它们一起带到其他设备。')}</p>
    <button className="secondary wide" onClick={download}><ArrowDownToLine size={17}/>{w('Export JSON backup','导出 JSON 备份')}</button>
    <input type="file" ref={file} hidden accept=".json,application/json" onChange={e=>{void choose(e.target.files?.[0]);e.target.value=''}}/>
    <button className="secondary wide" onClick={()=>file.current?.click()}><ArrowUpFromLine size={17}/>{w('Choose backup to restore','选择备份以恢复')}</button>
    {problem&&<p role="alert" className="error">{problem}</p>}
    {pending&&<div className="restore-review"><strong>{w('Replace this room?','替换这个房间？')}</strong><p>{w('Restore '+pending.tasks.length+' entries into '+name+', replacing its '+room.tasks.length+' current entries.','将 '+pending.tasks.length+' 条记录恢复到「'+name+'」，替换其中现有的 '+room.tasks.length+' 条记录。')} {pending.decor?w('The saved decor will also be restored.','同时恢复备份中的房间布置。'):w('Your current decor will be kept.','沿用当前房间布置。')}</p><button className="primary" disabled={busy} onClick={async()=>{setBusy(true);if(!await onRestore(pending)){setBusy(false);setProblem(w('Restore failed. Try again.','恢复失败，请重试。'))}}}>{w('Replace and restore','确认替换并恢复')}</button></div>}
  </div></Dialog>
}
