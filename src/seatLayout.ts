import type {Area} from './model'

/** A seat in the 1000 × 560 room picture: centre x, centre y and the spirit's scale. */
export type SeatPoint = readonly [x: number, y: number, scale: number]

// Seats 0 and 1 are the original two places in each corner and keep their exact positions.
// Seats 2–5 are smaller spirits close to the corner, 6–11 smaller still, filling the space around it.
// A newcomer always takes the lowest free seat, so a corner fills outward from its centre.
export const seatPoints: Record<Area, readonly SeatPoint[]> = {
  study: [
    [235, 268, 1], [357, 283, 1],
    [130, 262, .82], [290, 172, .82], [172, 160, .82], [440, 190, .82],
    [60, 195, .66], [365, 160, .66], [100, 128, .66], [232, 122, .66], [412, 98, .66], [318, 92, .66],
  ],
  home: [
    [121, 376, 1], [240, 405, 1],
    [55, 470, .82], [175, 478, .82], [300, 468, .82], [235, 520, .82],
    [112, 528, .66], [365, 525, .66], [415, 455, .66], [32, 395, .66], [470, 520, .66], [300, 528, .66],
  ],
  letters: [
    [633, 218, 1], [741, 237, 1],
    [540, 160, .82], [690, 115, .82], [610, 62, .82], [505, 262, .82],
    [570, 275, .66], [480, 80, .66], [790, 140, .66], [760, 50, .66], [965, 205, .66], [900, 200, .66],
  ],
  keepsakes: [
    [776, 375, 1], [865, 399, 1],
    [700, 470, .82], [820, 490, .82], [940, 480, .82], [870, 300, .82],
    [640, 520, .66], [760, 528, .66], [880, 528, .66], [965, 400, .66], [960, 300, .66], [700, 395, .66],
  ],
}

/** The original two seats per corner. Legacy task slots only map onto these. */
export const primarySeats = 2

export function seatCapacity(area: Area): number {
  return seatPoints[area].length
}
