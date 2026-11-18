import type { Weather } from './model'

// v1. Scene comparisons use the same eight tasks before and after days pass.
export const atmosphere = {
  freshPerTask: 1, maximumFreshWeight: 9,
  ageSteps: [1, 3, 7], stirringAt: 5, hauntedAt: 12,
  farewellMs: 1500, transitionMs: 650
} as const

export function weatherFromAges(ages: readonly number[]): Weather {
  const density = Math.min(atmosphere.maximumFreshWeight, ages.length * atmosphere.freshPerTask)
  const lingering = ages.reduce((total, days) =>
    total + atmosphere.ageSteps.filter(threshold => days >= threshold).length, 0)
  const weight = density + lingering
  return weight >= atmosphere.hauntedAt ? 'haunted' : weight >= atmosphere.stirringAt ? 'stirring' : 'quiet'
}
