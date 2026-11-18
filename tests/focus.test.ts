import {describe,expect,it} from 'vitest'
import {adjustFocus,availableFocus,candleLength,lightFocus,remaining} from '../src/focus'
import {exportRoom, sampleRoom} from '../src/model'
const day='2026-11-18', room=sampleRoom('three',day)
const first=()=>lightFocus(room,'sample-A',day,1000,'first')
describe('focus candles',()=>{
  it('one room keeps a single eligible task and its deadline',()=>{
    const r=first()
    expect(r.focus?.until).toBe(1000+candleLength)
    expect(lightFocus(r,'sample-B',day,4000,'next')).toBe(r)
    expect(lightFocus(room,'missing',day,4000,'next')).toBe(room)
    expect(lightFocus(room,'sample-A','2026-11-17',4000,'next')).toBe(room)
  })
  it('restores the remaining time from the clock, including after sleep',()=>{
    const r=first()
    expect(remaining(r.focus!,11_000)).toBe(290_000)
    expect(remaining(r.focus!,2*candleLength)).toBe(0)
    expect(r.tasks).toBe(room.tasks)
  })
  it('pauses and resumes once, rejecting stale tab actions',()=>{
    const r=first(), paused=adjustFocus(r,r.focus!,'pause',11000)
    expect(paused.focus).toMatchObject({remaining:290000,until:null})
    expect(remaining(paused.focus!,100000)).toBe(290000)
    const resumed=adjustFocus(paused,paused.focus!,'resume',20000)
    expect(resumed.focus?.until).toBe(310000)
    expect(adjustFocus(resumed,paused.focus!,'stop',22000)).toBe(resumed)
    const stopped=adjustFocus(resumed,resumed.focus!,'stop',22000)
    expect(stopped.focus).toBeUndefined()
    expect(stopped.tasks).toBe(room.tasks)
  })
  it('completing or rescheduling its task makes the session ineligible',()=>{
    const r=first()
    expect(availableFocus({...r,tasks:r.tasks.filter(t=>t.id!==r.focus!.taskId)},day)).toBeUndefined()
    expect(availableFocus(r,'2026-11-17')).toBeUndefined()
  })
  it('keeps the live timer on its originating device and outside the backup',()=>{
    expect(exportRoom(first())).not.toHaveProperty('focus')
  })
})
