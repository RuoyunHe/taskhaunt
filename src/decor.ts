const themes = ['lamplight', 'conservatory', 'observatory'] as const
const rugs = ['heirloom', 'botanical', 'celestial', 'none'] as const
const stools = ['oak', 'velvet', 'cane', 'none'] as const
export const positions = ['left', 'center', 'right'] as const
export type Position = typeof positions[number]
export type Piece = 'rug' | 'stool'

export interface RoomDecor {
  theme: typeof themes[number]
  rug: typeof rugs[number]
  stool: typeof stools[number]
  rugPosition: Position
  stoolPosition: Position
}

export const defaultDecor: RoomDecor = {
  theme: 'lamplight', rug: 'heirloom', rugPosition: 'center', stool: 'oak', stoolPosition: 'left'
}

function choice<T extends string>(options: readonly T[], value: unknown): T {
  const match = options.find(option => option === value)
  if (!match) throw new Error('invalid-room-decor')
  return match
}

export function readDecor(value: unknown): RoomDecor {
  if (!value || typeof value !== 'object') throw new Error('invalid-room-decor')
  const decor = value as Record<string, unknown>
  return {
    theme: choice(themes, decor.theme),
    rug: choice(rugs, decor.rug),
    rugPosition: choice(positions, decor.rugPosition),
    stool: choice(stools, decor.stool),
    stoolPosition: choice(positions, decor.stoolPosition)
  }
}
