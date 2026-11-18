import {useRef, useState, type PointerEvent} from 'react'
import {positions, type Piece, type Position, type RoomDecor} from './decor'
import type {Locale} from './model'
import {words} from './words'
import './room-decor.css'

const art = import.meta.env.BASE_URL + 'art/'
const layout = {
  rug: {width: 520, height: 116, left: [136, 428], center: [246, 416], right: [350, 428]},
  stool: {width: 110, height: 92.4, left: [286, 354], center: [470, 374], right: [626, 369]}
} as const
const descriptions = {
  lamplight: ['A lamplit cottage with a writing desk and an arched window.', '灯火小屋，书桌旁开着一扇拱窗。'],
  conservatory: ['A glasshouse with climbing plants and a writing desk.', '玻璃花房，攀缘的绿植围绕着书桌。'],
  observatory: ['A starlit observatory with a desk beneath the night sky.', '星象阁，书桌上方铺展着夜空。']
} as const

interface Props {
  decor: RoomDecor
  locale: Locale
  onPlace?: (piece: Piece, position: Position) => void
}

interface Drag {
  id: number
  piece: Piece
  clientStart: number
  xStart: number
  scale: number
}

export function RoomBackdrop({decor, locale, onPlace}: Props) {
  const layer = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [offset, setOffset] = useState<{piece: Piece; x: number} | null>(null)
  const w = words(locale)

  function begin(event: PointerEvent<SVGRectElement>, piece: Piece, x: number) {
    const width = layer.current?.getBoundingClientRect().width
    if (!width || !onPlace || event.button !== 0 || drag.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {id: event.pointerId, piece, clientStart: event.clientX, xStart: x, scale: 1000 / width}
  }
  function move(event: PointerEvent<SVGRectElement>, drop = false) {
    const active = drag.current
    if (!active || active.id !== event.pointerId) return
    const floor = layout[active.piece]
    const x = Math.max(floor.left[0], Math.min(floor.right[0], active.xStart + (event.clientX - active.clientStart) * active.scale))
    if (!drop) { setOffset({piece: active.piece, x}); return }
    const nearest = positions.reduce((best, pos) => Math.abs(floor[pos][0] - x) < Math.abs(floor[best][0] - x) ? pos : best)
    drag.current = null
    setOffset(null)
    onPlace?.(active.piece, nearest)
  }
  function cancel(id: number) {
    if (drag.current?.id === id) { drag.current = null; setOffset(null) }
  }
  function furnish(piece: Piece) {
    if (decor[piece] === 'none') return null
    const floor = layout[piece], position = piece === 'rug' ? decor.rugPosition : decor.stoolPosition
    let [x,y]: [number,number] = [...floor[position]]
    if (offset?.piece === piece) {
      x = offset.x
      const [a,b] = x <= floor.center[0] ? [floor.left, floor.center] : [floor.center, floor.right]
      y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    }
    return <g data-piece={piece} data-style={decor[piece]} data-position={position} transform={`translate(${x} ${y})`}>
      <use href={art + 'furnishings.svg#' + piece + '-' + decor[piece]} width={floor.width} height={floor.height}/>
      {onPlace && <rect className="furniture-grip" data-drag-piece={piece} width={floor.width} height={floor.height}
        fill="transparent" onPointerDown={e => begin(e, piece, x)} onPointerMove={e => move(e)} onPointerUp={e => move(e, true)}
        onPointerCancel={e => cancel(e.pointerId)} onLostPointerCapture={e => cancel(e.pointerId)}/>}
    </g>
  }
  return <div className="room-backdrop room-engraving" data-room-theme={decor.theme}>
    <img src={art + 'room.svg'} alt={w(descriptions[decor.theme][0], descriptions[decor.theme][1])} draggable={false} width="1000" height="560"/>
    <svg className="interior-layers" viewBox="0 0 1000 560" aria-hidden="true" ref={layer}>
      {decor.theme !== 'lamplight' && <image href={art + decor.theme + '.svg'} width="1000" height="560"/>}
      {furnish('rug')}{furnish('stool')}
    </svg>
  </div>
}
