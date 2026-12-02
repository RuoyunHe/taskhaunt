import {useEffect,useId,useRef,useState,type ReactNode} from 'react'
import {ArrowDownToLine, ArrowUpFromLine, BookOpen, CalendarDays, Check, Feather, FlaskConical, Ghost, ImagePlus, RotateCcw, ShieldCheck, X} from 'lucide-react'
import {areas,arrivalDay,displayTitle,exportRoom,hasArrived,readRoomBackup,repeats,type Area,type Draft,type Locale,type Repeat,type Room,type Task} from './model'
import {areaNames,formatDay,repeatNames,words} from './words'
import {areaIcons} from './RoomScene'
import {SpiritPortrait} from './SpiritNotes'
import {acceptedImageTypes,prepareSpiritImage,SpiritImageError,type SpiritImageProblem} from './spiritImage'

const imageProblems:Record<SpiritImageProblem,[string,string]>={
  type:['Choose a PNG, JPEG, WebP or GIF image.','请选择 PNG、JPEG、WebP 或 GIF 图片。'],
  size:['That image is larger than 15 MB. Choose a smaller one.','这张图片超过 15 MB，请换一张小一些的。'],
  decode:['This image couldn’t be read. Try another file.','无法读取这张图片，请换一个文件。'],
  encode:['This image couldn’t be made small enough. Try a simpler one.','这张图片无法压缩到足够小，请换一张简单些的。'],
}
// The spirit's look: its corner's costume by default, or an image the user chose.
function SpiritImageField({task,category,image,locale,onChange,onBusy}:{task?:Task;category:Area;image?:string;locale:Locale;onChange:(image:string|undefined)=>void;onBusy:(busy:boolean)=>void}){
  const w=words(locale), file=useRef<HTMLInputElement>(null)
  const [problem,setProblem]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState('')
  const preview:Task={...(task??{id:'preview',title:'',status:'open',planDate:'',createdAt:0,updatedAt:0,closedAt:null,slot:0,seed:0}),category,image}
  async function choose(chosen:File|undefined){
    if(!chosen)return
    setProblem('');setStatus('');setBusy(true);onBusy(true)
    try{onChange(await prepareSpiritImage(chosen));setStatus(w('New image ready. Save the task to keep it.','新图片已就绪，保存任务后生效。'))}
    catch(error){setProblem(w(...imageProblems[error instanceof SpiritImageError?error.problem:'decode']))}
    finally{setBusy(false);onBusy(false);if(file.current)file.current.value=''}
  }
  return <fieldset className="spirit-image-field"><legend>{w('Spirit image','幽灵的样子')}</legend>
    <div className="spirit-image-row">
      <span className="spirit-image-preview" data-custom={!!image} aria-hidden="true"><SpiritPortrait className="ghost-body" task={preview}/></span>
      <div className="spirit-image-body">
        <p>{image?w('Your image stands in for the spirit in the room and on its card.','你的图片会代替幽灵出现在小屋和它的卡片上。')
          :w('It wears its corner’s costume. Upload an image to use your own.','它穿着所在角落的装扮。也可以上传一张自己的图片。')}</p>
        <div className="spirit-image-actions">
          <input ref={file} type="file" className="visually-hidden" tabIndex={-1} aria-label={w('Spirit image file','幽灵图片文件')}
            accept={acceptedImageTypes.join(',')} onChange={e=>void choose(e.target.files?.[0])}/>
          <button type="button" className="secondary" disabled={busy} onClick={()=>file.current?.click()}><ImagePlus size={15}/>
            {busy?w('Preparing image…','正在处理图片…'):image?w('Replace image','更换图片'):w('Upload image','上传图片')}</button>
          {image&&<button type="button" className="plain" onClick={()=>{onChange(undefined);setProblem('');setStatus(w('The default spirit is back. Save the task to keep it.','已换回默认幽灵，保存任务后生效。'))}}><RotateCcw size={13}/>{w('Use the default spirit','换回默认幽灵')}</button>}
        </div>
        <p className="spirit-image-status" aria-live="polite">{status}</p>
        {problem&&<p className="error" role="alert">{problem}</p>}
      </div>
    </div>
  </fieldset>
}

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
  const [repeat,setRepeat]=useState<Repeat|''>((recovered?recovered.draft.repeat:task?.repeat)??'')
  const [image,setImage]=useState<string|undefined>(recovered?recovered.draft.image:task?.image),[imageBusy,setImageBusy]=useState(false)
  // A task already in the room keeps its spirit, and its wait, when it moves to a later date.
  const staying=!!task&&task.status==='open'&&hasArrived(task,day)&&!!date&&date>day
  return <Dialog title={task?w('Edit task','编辑任务'):w('Add a task','添加一件事')} onClose={onClose}>
    <form className="form" onSubmit={async e=>{
      e.preventDefault()
      if(saving||imageBusy)return
      setSaving(true)
      const result=await onSave({title:task&&title===displayTitle(task,locale)?task.title:title,category,planDate:date,repeat:repeat||undefined,image},!!demoDay&&toPersonal)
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
      <div className="form-pair">
        <label>{w('Planned date','计划日期')}<input type="date" required min="1000-01-01" max="9999-12-31" value={date} onChange={e=>{dateEdited.current=true;setDate(e.target.value)}}/></label>
        <label>{w('Repeats','重复')}<select value={repeat} onChange={e=>setRepeat(e.target.value as Repeat|'')}>
          <option value="">{w('Doesn’t repeat','不重复')}</option>
          {repeats.map(r=><option key={r} value={r}>{w(...repeatNames[r])}</option>)}
        </select></label>
      </div>
      {staying&&<p className="form-note"><Ghost size={14} aria-hidden="true"/>{w('The task moves to Upcoming. Its spirit stays in the room, waiting since '+formatDay(arrivalDay(task!),locale)+', until you complete it.','任务会移到「未来」。它的幽灵仍留在小屋，从 '+formatDay(arrivalDay(task!),locale)+' 起一直等到你完成它。')}</p>}
      {repeat&&<p className="form-note"><CalendarDays size={14} aria-hidden="true"/>{repeat==='daily'
        ?w('The next one is planned for the day after you complete it.','下一次会安排在你完成它的第二天。')
        :w('The next one is planned one week after the day you complete it.','下一次会安排在你完成它的一周后。')}</p>}
      <SpiritImageField task={task} category={category} image={image} locale={locale} onChange={setImage} onBusy={setImageBusy}/>
      {err&&<p className="error" role="alert">{err}</p>}
      <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>{w('Close','关闭')}</button><button className="primary" disabled={saving||imageBusy||!title.trim()||!date}><Check size={16}/>{w('Save task','保存任务')}</button></div>
    </form>
  </Dialog>
}
export function Guide({locale,onClose,onDemo}:{locale:Locale;onClose:()=>void;onDemo?:()=>void}){
  const w=words(locale)
  const steps=[
    {icon:Ghost,title:w('Give a task a home','给任务安个家'),copy:w('Pick a corner when you add a task. Its spirit carries a book, linen, letter, or keepsake. Tap it and it greets you, with its task on a card under the room. From there, focus on it or open it in the ledger. Every unfinished task gets its own spirit.','添加时选一个角落，幽灵会拿着书、织物、信或藏物。点它一下，它会跟你打招呼，小屋下方的卡片会写出它牵挂的事；可以直接陪它专注，或在任务簿中打开。每件未完成的事都有自己的幽灵。')},
    {icon:CalendarDays,title:w('Return tomorrow','明天再回来'),copy:w('An unfinished task keeps its place after midnight in Singapore. More work fills the room. Several lingering tasks draw out the cobwebs. Choose Tomorrow in a task’s row to move it to Upcoming. Its spirit keeps its seat and keeps counting the days.','新加坡时间过了午夜，未完成的事还留在原位。任务越多，小屋越热闹；多件事跨天，角落才会结网。在任务那一行选「明天」，它会移到「未来」；幽灵仍坐在原位，继续数着日子。')},
    {icon:Ghost,title:w('Spend five minutes together','陪它专注五分钟'),copy:w('Tap a spirit and choose Focus for 5 min on its card, or use the same button in its task’s row, to light its candle. The browser tab shows the time left. You can pause it, come back later, or light another candle when it burns down.','点一只幽灵，在它的卡片上选「陪它专注 5 分钟」，或在任务那一行选同一个按钮，点亮专注烛灯。浏览器标签页会显示剩余时间。中途可以暂停、稍后回来，烛灯燃尽后还能再点一支。')},
    {icon:Feather,title:w('Let one spirit go','让一只幽灵释怀'),copy:w('Finish the real task, then mark it complete. Only completing puts a spirit to rest, and its own belongings settle. Undo brings it back. A repeating task plans its next visit a day or a week after the day you complete it. The Journal keeps completed and cancelled entries.','在现实中做完，再勾选完成。只有完成才能让幽灵释怀，它的物件随之归位。撤销可以请它回来。重复的事会从你完成的那天起，安排在一天或一周后。手记保留完成和取消的记录。')}
  ]
  return <Dialog title={w('Field guide','小屋指南')} onClose={onClose}><div className="guide">{steps.map(({icon:I,title,copy})=><section key={title}><I/><div><h3>{title}</h3><p>{copy}</p></div></section>)}
    {onDemo&&<section className="guide-demo"><FlaskConical/><div><h3>{w('Try the demo room','逛逛演示房间')}</h3><p>{w('Sample tasks on a practice calendar show a crowded, haunted room. Nothing there touches My room.','演示房间里有示例任务和可调的日历，能看到热闹甚至闹鬼的小屋。它不会改动「我的小屋」。')}</p>
      <button className="secondary" onClick={onDemo}><FlaskConical size={15}/>{w('Open the demo room','打开演示房间')}</button></div></section>}
    <button className="primary" onClick={onClose}><BookOpen size={16}/>{w('Back to the room','回到小屋')}</button></div></Dialog>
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
