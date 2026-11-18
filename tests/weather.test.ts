import { describe, expect, it } from 'vitest'
import { weatherFromAges } from '../src/weather'

describe('how the room feels', () => {
  it('keeps ordinary fresh work gentle; a backlog changes the same room', () => {
    expect(weatherFromAges([])).toBe('quiet')
    expect(weatherFromAges([0,0,0])).toBe('quiet')
    expect(weatherFromAges(Array(8).fill(0))).toBe('stirring')
    expect(weatherFromAges([1,3,7,1,0,0,0,0])).toBe('haunted')
    expect(weatherFromAges([365])).not.toBe('haunted')
  })
  it('adding or aging a task cannot calm the room', () => {
    const ranks = {quiet:0, stirring:1, haunted:2}
    for (let count=0; count<18; count++) for (let days=0; days<12; days++) {
      const ages = Array.from({length:count}, (_, i) => i % 4)
      const before = ranks[weatherFromAges(ages)]
      const after = ranks[weatherFromAges([...ages, days])]
      expect(after).toBeGreaterThanOrEqual(before)
      expect(ranks[weatherFromAges([...ages, days+1])]).toBeGreaterThanOrEqual(after)
    }
  })
})
