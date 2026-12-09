import { shapeMap } from '@src/game/core/hex/mapShape'
import {
  HEX_CORNERS,
  decodeLocalKey,
  edgeEndpoints,
  inFrame,
  localKey,
  neighborCoord,
  tileCenter,
  type TileCoord,
  type TileFrame,
} from '@src/game/core/hex/coords'
import { GRID_FRAME } from '@src/game/core/hex/grid'

const BLOCK_FRAME: TileFrame = GRID_FRAME
const BLOCK_COLS = BLOCK_FRAME.cols
const BLOCK_ROWS = BLOCK_FRAME.rows
const BLOCK_W = Math.sqrt(3) * BLOCK_COLS
const BLOCK_H = 1.5 * BLOCK_ROWS
const GLOBAL_COLS = BLOCK_COLS * 2
const GLOBAL_ROWS = BLOCK_ROWS * 2
const PATCH_FILL = '#f6c88a'
const PATCH_STROKE = '#c2410c'

/** 2×2：左上当前、右上、右下、左下 */
const ORIGINS: readonly { readonly col: number; readonly row: number }[] = [
  { col: 0, row: 0 },
  { col: BLOCK_COLS, row: 0 },
  { col: BLOCK_COLS, row: BLOCK_ROWS },
  { col: 0, row: BLOCK_ROWS },
]

type SeamKind = 'vertical' | 'horizontal'
interface Seam { readonly a: number; readonly b: number; readonly kind: SeamKind }
const SEAMS: readonly Seam[] = [
  { a: 0, b: 1, kind: 'vertical' },
  { a: 0, b: 3, kind: 'horizontal' },
  { a: 1, b: 2, kind: 'horizontal' },
  { a: 3, b: 2, kind: 'vertical' },
]

interface Piece {
  readonly index: number
  readonly seed: number
  readonly origin: { readonly col: number; readonly row: number }
  /** 全局坐标键：这一块自己的原始陆地，永远不改 */
  readonly base: Set<string>
  /** 全局坐标键：补丁，算这一块的地，可能越过地块边界 */
  readonly patch: Set<string>
}

function keyOf(col: number, row: number): string {
  return `${col},${row}`
}

function coordOf(key: string): TileCoord {
  const [col, row] = key.split(',').map(Number)
  return { col: col!, row: row! }
}

function globalNeighbors(key: string): string[] {
  const coord = coordOf(key)
  const result: string[] = []
  for (let edge = 0; edge < 6; edge++) {
    const next = neighborCoord(coord.col, coord.row, edge)
    if (next.col < 0 || next.col >= GLOBAL_COLS || next.row < 0 || next.row >= GLOBAL_ROWS) continue
    result.push(keyOf(next.col, next.row))
  }
  return result
}

function basePiece(seed: number, index: number): Piece {
  const shape = shapeMap(BLOCK_FRAME, seed)
  const origin = ORIGINS[index]!
  const base = new Set<string>()
  for (const key of shape.inside) {
    const local = decodeLocalKey(BLOCK_FRAME, key)
    base.add(keyOf(local.col + origin.col, local.row + origin.row))
  }
  return { index, seed, origin, base, patch: new Set() }
}

function baseOwners(pieces: readonly Piece[]): Map<string, number> {
  const owners = new Map<string, number>()
  for (const piece of pieces) for (const key of piece.base) owners.set(key, piece.index)
  return owners
}

/**
 * 从新块的原始陆地出发，穿过空地，接到已拥有块的原始陆地。
 * 路上不碰第三块的陆地；补到空地里的格子记为新块的补丁。
 */
function connectTo(piece: Piece, owner: Piece, all: readonly Piece[]): void {
  const blocked = baseOwners(all)
  const parent = new Map<string, string | null>()
  const queue: string[] = []
  for (const key of piece.base) {
    parent.set(key, null)
    queue.push(key)
  }

  let hit: string | null = null
  for (let head = 0; head < queue.length && hit === null; head++) {
    const current = queue[head]!
    for (const next of globalNeighbors(current)) {
      if (owner.base.has(next)) {
        parent.set(next, current)
        hit = next
        break
      }
      if (parent.has(next)) continue
      // 第三块 / 别块的原始陆地不能穿
      if (blocked.has(next) && !piece.base.has(next)) continue
      parent.set(next, current)
      queue.push(next)
    }
  }
  if (hit === null) return

  const patch = new Set<string>()
  let current: string | null = parent.get(hit) ?? null
  while (current !== null) {
    if (!piece.base.has(current) && !owner.base.has(current)) patch.add(current)
    current = parent.get(current) ?? null
  }

  // 一条窄路再向两侧扩一圈，成一小片补丁而不是一个点
  const spread = new Set(patch)
  for (let pass = 0; pass < 4; pass++) {
    for (const key of [...spread]) {
      for (const next of globalNeighbors(key)) {
        if (blocked.has(next) || spread.has(next)) continue
        spread.add(next)
      }
    }
  }
  for (const key of spread) piece.patch.add(key)
}

function buildPieces(seed: number, order: readonly number[], connect: boolean): Piece[] {
  const pieces = [0, 1, 2, 3].map((index) => basePiece(seed + index, index))
  if (!connect) return pieces
  const owned = new Set<number>([order[0]!])
  for (const index of order.slice(1)) {
    const piece = pieces[index]!
    for (const seam of SEAMS) {
      const other = seam.a === index ? seam.b : seam.b === index ? seam.a : null
      if (other === null || !owned.has(other)) continue
      connectTo(piece, pieces[other]!, pieces)
    }
    owned.add(index)
  }
  return pieces
}

interface GlobalCell {
  readonly coord: TileCoord
  readonly owner: number
  readonly patch: boolean
}

function globalCells(pieces: readonly Piece[]): Map<string, GlobalCell> {
  const cells = new Map<string, GlobalCell>()
  for (const piece of pieces) {
    for (const key of piece.base) {
      cells.set(key, { coord: coordOf(key), owner: piece.index, patch: false })
    }
  }
  for (const piece of pieces) {
    for (const key of piece.patch) {
      if (cells.has(key)) continue
      cells.set(key, { coord: coordOf(key), owner: piece.index, patch: true })
    }
  }
  return cells
}

function globalOutline(cells: ReadonlyMap<string, GlobalCell>): string {
  let path = ''
  for (const cell of cells.values()) {
    const center = tileCenter(cell.coord.col, cell.coord.row)
    for (let edge = 0; edge < 6; edge++) {
      const next = neighborCoord(cell.coord.col, cell.coord.row, edge)
      if (cells.has(keyOf(next.col, next.row))) continue
      const [a, b] = edgeEndpoints(edge)
      path += `M${(center.x + a.x).toFixed(2)},${(center.z + a.z).toFixed(2)}L${(center.x + b.x).toFixed(2)},${(center.z + b.z).toFixed(2)}`
    }
  }
  return path
}

function cellPoints(coord: TileCoord): string {
  const center = tileCenter(coord.col, coord.row)
  return HEX_CORNERS.map(
    (corner) => `${(center.x + corner.x).toFixed(2)},${(center.z + corner.z).toFixed(2)}`,
  ).join(' ')
}

function landFill(cells: ReadonlyMap<string, GlobalCell>): string {
  let markup = ''
  for (const cell of cells.values()) {
    markup += `<polygon points="${cellPoints(cell.coord)}" fill="${cell.patch ? PATCH_FILL : '#e4edda'}" stroke="none"/>`
  }
  return markup
}

function patchMarkup(cells: ReadonlyMap<string, GlobalCell>): string {
  let markup = ''
  for (const cell of cells.values()) {
    if (!cell.patch) continue
    markup += `<polygon points="${cellPoints(cell.coord)}" fill="${PATCH_FILL}" stroke="${PATCH_STROKE}" stroke-width="0.35"/>`
  }
  return markup
}

function blockRect(index: number): { x: number; y: number; w: number; h: number } {
  const origin = ORIGINS[index]!
  return {
    x: (origin.col / BLOCK_COLS) * BLOCK_W,
    y: (origin.row / BLOCK_ROWS) * BLOCK_H,
    w: BLOCK_W,
    h: BLOCK_H,
  }
}

function blockLabel(
  piece: Piece,
  order: number,
  current: boolean,
  bounds: boolean,
): string {
  const rect = blockRect(piece.index)
  const badgeFill = current ? '#7f9a67' : '#f97316'
  const label = current ? '当前' : `第 ${order} 块`
  const patch = piece.patch.size
  return `<g>
    ${bounds ? `<rect x="${rect.x}" y="${rect.y}" width="${rect.w}" height="${rect.h}" fill="none" stroke="${current ? '#7f9a67' : '#aab4aa'}" stroke-width="${current ? 1 : 0.6}" ${current ? '' : 'stroke-dasharray="3 2"'}/>` : ''}
    <circle cx="${rect.x + 6}" cy="${rect.y + 6}" r="3.8" fill="${badgeFill}" stroke="#f8faf5" stroke-width="0.8"/>
    <text x="${rect.x + 6}" y="${rect.y + 7.4}" text-anchor="middle" font-size="3.2" font-weight="700" fill="#fff">${order}</text>
    <text x="${rect.x + 11.5}" y="${rect.y + 7.8}" font-size="3.4" font-weight="650" fill="${current ? '#334034' : '#5f6b63'}" stroke="#f8faf5" stroke-width="0.4" paint-order="stroke">${label}</text>
    <text x="${rect.x + rect.w / 2}" y="${rect.y + rect.h - 2.4}" text-anchor="middle" font-size="2.2" fill="#7c897f">seed +${piece.index} · ${piece.base.size}${patch > 0 ? ` + ${patch}` : ''} 格</text>
  </g>`
}

function svgMarkup(
  pieces: readonly Piece[],
  order: readonly number[],
  bounds: boolean,
): string {
  const cells = globalCells(pieces)
  const outline = globalOutline(cells)
  const blocks = [0, 1, 2, 3]
    .map((index) => blockLabel(pieces[index]!, order.indexOf(index) + 1, index === 0, bounds))
    .join('')

  const centers = [0, 1, 2, 3].map((index) => {
    const rect = blockRect(index)
    return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }
  })
  const arrows = order
    .map((slot, index) => {
      const next = order[(index + 1) % order.length]!
      const a = centers[slot]!
      const b = centers[next]!
      return `<path d="M${a.x},${a.y}L${b.x},${b.y}" stroke="#f97316" stroke-width="0.8" stroke-dasharray="2 1.5" opacity="0.35" marker-end="url(#order-arrow)"/>`
    })
    .join('')

  return `<svg viewBox="-4 -4 ${BLOCK_W * 2 + 8} ${BLOCK_H * 2 + 8}" role="img" aria-label="四格解锁">
    <defs><marker id="order-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L10 5L0 10z" fill="#f97316"/></marker></defs>
    ${landFill(cells)}
    <path d="${outline}" fill="none" stroke="#8aa37a" stroke-width="0.8" opacity="0.9" stroke-linejoin="round"/>
    ${blocks}
    ${patchMarkup(cells)}
    ${arrows}
  </svg>`
}

function render(): void {
  const seed = Number(document.querySelector<HTMLInputElement>('#seed')!.value) >>> 0
  const connect = document.querySelector<HTMLInputElement>('#stitch')!.checked
  const showBounds = document.querySelector<HTMLInputElement>('#bounds')!.checked
  const cwOrder = [0, 1, 2, 3] as const
  const ccwOrder = [0, 3, 2, 1] as const
  const cw = buildPieces(seed, cwOrder, connect)
  const ccw = buildPieces(seed, ccwOrder, connect)

  document.querySelector<HTMLElement>('#cw')!.innerHTML = svgMarkup(cw, cwOrder, showBounds)
  document.querySelector<HTMLElement>('#ccw')!.innerHTML = svgMarkup(ccw, ccwOrder, showBounds)
  document.querySelector<HTMLElement>('#summary')!.textContent =
    `顺: ${cw.map((piece) => `${piece.base.size}+${piece.patch.size}`).join(' / ')} · ` +
    `逆: ${ccw.map((piece) => `${piece.base.size}+${piece.patch.size}`).join(' / ')}`

  const url = new URL(window.location.href)
  url.searchParams.set('seed', String(seed))
  url.searchParams.set('stitch', connect ? '1' : '0')
  url.searchParams.set('bounds', showBounds ? '1' : '0')
  history.replaceState(null, '', url)
}

document.querySelector<HTMLInputElement>('#seed')!.addEventListener('change', render)
document.querySelector<HTMLInputElement>('#stitch')!.addEventListener('change', render)
document.querySelector<HTMLInputElement>('#bounds')!.addEventListener('change', render)
document.querySelector<HTMLButtonElement>('#random')!.addEventListener('click', () => {
  document.querySelector<HTMLInputElement>('#seed')!.value = String(
    Math.floor(Math.random() * 0x1_0000_0000) >>> 0,
  )
  render()
})
const params = new URLSearchParams(window.location.search)
const seedParam = params.get('seed')
if (seedParam !== null && /^\d+$/.test(seedParam)) {
  document.querySelector<HTMLInputElement>('#seed')!.value = seedParam
}
if (params.get('stitch') === '0') document.querySelector<HTMLInputElement>('#stitch')!.checked = false
if (params.get('bounds') === '0') document.querySelector<HTMLInputElement>('#bounds')!.checked = false
render()
