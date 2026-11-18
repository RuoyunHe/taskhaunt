import type { Area, Locale, Scene, Weather } from './model'

export const areaNames: Record<Area,[string,string]> = {
  study:['Writing desk','书桌'],home:['Housekeeping','家务角'],letters:['Window seat','窗边'],keepsakes:['Keepsake chest','储物箱']
}
export const spiritNames: Record<Area,[string,string]> = {
  study:['Page spirit','书页幽灵'],home:['Linen spirit','织物幽灵'],letters:['Letter spirit','信笺幽灵'],keepsakes:['Keeper spirit','藏物幽灵']
}
export const weatherNames: Record<Weather,[string,string]> = {
  quiet:['Quiet','宁静'],stirring:['Stirring','微微闹鬼'],haunted:['Haunted','鬼屋']
}
export const scenes: Record<Scene,[string,string]> = {
  empty:['Empty room','空屋'],three:['Three tasks','三件事'],eight:['Eight tasks','八件事'],backlog:['Days later','跨天积压']
}
export function words(locale:Locale) {
  return (en:string,zh:string)=>locale==='en'?en:zh
}
export function formatDay(day:string, locale:Locale, weekday=false) {
  return new Intl.DateTimeFormat(locale==='en'?'en-GB':'zh-CN',{timeZone:'UTC', ...(weekday?{weekday:'long' as const}:{}),month:weekday?'long':'short',day:'numeric'}).format(new Date(day+'T12:00:00Z'))
}
