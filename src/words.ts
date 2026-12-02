import { hasArrived, shiftDay, waitingDays, zone, type Area, type Locale, type Repeat, type Scene, type Task, type Weather } from './model'

export const areaNames: Record<Area,[string,string]> = {
  study:['Writing desk','书桌'],home:['Housekeeping','家务角'],letters:['Window seat','窗边'],keepsakes:['Keepsake chest','储物箱']
}
export const spiritNames: Record<Area,[string,string]> = {
  study:['Page spirit','书页幽灵'],home:['Linen spirit','织物幽灵'],letters:['Letter spirit','信笺幽灵'],keepsakes:['Keeper spirit','藏物幽灵']
}
export const weatherNames: Record<Weather,[string,string]> = {
  quiet:['Quiet','宁静'],stirring:['Stirring','微微闹鬼'],haunted:['Haunted','鬼屋']
}
export const repeatNames: Record<Repeat,[string,string]> = {daily:['Every day','每天'],weekly:['Every week','每周']}
export const scenes: Record<Scene,[string,string]> = {
  empty:['Empty room','空屋'],three:['Three tasks','三件事'],eight:['Eight tasks','八件事'],backlog:['Days later','跨天积压']
}
export function words(locale:Locale) {
  return (en:string,zh:string)=>locale==='en'?en:zh
}
export function formatDay(day:string, locale:Locale, weekday=false) {
  return new Intl.DateTimeFormat(locale==='en'?'en-GB':'zh-CN',{timeZone:'UTC', ...(weekday?{weekday:'long' as const}:{}),month:weekday?'long':'short',day:'numeric'}).format(new Date(day+'T12:00:00Z'))
}
const archiveCalendar = {
  en: new Intl.DateTimeFormat('en-GB',{timeZone:zone,day:'numeric',month:'short',year:'numeric'}),
  zh: new Intl.DateTimeFormat('zh-CN',{timeZone:zone,day:'numeric',month:'numeric',year:'numeric'})
}
/** The day line shown in a ledger row and on a spirit's card, e.g. "Tomorrow · 2d carried over". */
export function dayLabel(t:Task,day:string,locale:Locale) {
  const w=words(locale)
  if(t.status!=='open'&&t.closedAt!==null) return archiveCalendar[locale].format(t.closedAt)
  if(!hasArrived(t,day))return formatDay(t.planDate,locale)
  const days=waitingDays(t,day)
  const waiting=days>0?w(days+'d carried over','已跨天 '+days+' 天'):''
  // Planned again for a later day: the spirit is still here, so the wait still shows.
  if(t.planDate>day)return [t.planDate===shiftDay(day,1)?w('Tomorrow','明天'):formatDay(t.planDate,locale),waiting].filter(Boolean).join(' · ')
  return waiting||w('Today','今天')
}
