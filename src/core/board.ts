import rules from '../data/match3.json'

export const SIZE = rules.size
export const POT = rules.tiles.length
export const CELLS = SIZE ** 2
export type Board = number[]
export type Move = [number, number]
export type Fall = { from: number, to: number, tile: number }
export type Wave = { board: Board, removed: number[], created: number[], falls: Fall[], tea: number, burst: boolean }
export type Turn = { board: Board, swapped: Board, waves: Wave[], shuffle: boolean, tea: number }
type Random = () => number
const xOf = (i: number) => i % SIZE
const yOf = (i: number) => Math.floor(i / SIZE)
export function adjacent(a: number, b: number) {
  return Number.isInteger(a) && Number.isInteger(b) && a >= 0 && a < CELLS && b >= 0 && b < CELLS &&
    Math.abs(xOf(a) - xOf(b)) + Math.abs(yOf(a) - yOf(b)) === 1
}

export function runs(b: Board): number[][] {
  const lines: number[][] = []
  for (const step of [1, SIZE]) {
    for (let j = 0; j < SIZE; j++) {
      const start = step === 1 ? j * SIZE : j
      for (let i = 0; i < SIZE;) {
        const first = start + i * step
        let end = i + 1
        while (end < SIZE && b[start + end * step] === b[first]) end++
        if (b[first] < POT && b[first] >= 0 && end - i >= 3) {
          lines.push(Array.from({ length: end - i }, (_, k) => first + k * step))
        }
        i = end
      }
    }
  }
  return lines
}
function swap(b: Board, a: number, c: number) {
  const v = b[a]
  b[a] = b[c]
  b[c] = v
}
function matchedAt(b: Board, i: number) {
  for (const step of [1, SIZE]) {
    const pos = step === 1 ? xOf(i) : yOf(i)
    let count = 1
    for (let k = 1; k <= pos && b[i - k * step] === b[i]; k++) count++
    for (let k = 1; k + pos < SIZE && b[i + k * step] === b[i]; k++) count++
    if (count >= 3) return true
  }
  return false
}
export function validMove(b: Board, a: number, c: number): boolean {
  if (a === c) return b[a] === POT
  if (!adjacent(a, c)) return false
  if (b[a] === POT || b[c] === POT) return true
  if (b[a] === b[c]) return false
  swap(b, a, c)
  const valid = matchedAt(b, a) || matchedAt(b, c)
  swap(b, a, c)
  return valid
}
export function moves(b: Board): Move[] {
  const list: Move[] = []
  for (let i = 0; i < CELLS; i++) {
    if (validMove(b, i, i + 1)) list.push([i, i + 1])
    if (validMove(b, i, i + SIZE)) list.push([i, i + SIZE])
  }
  return list
}
export function isPlayable(b: unknown): b is Board {
  if (!Array.isArray(b) || b.length !== CELLS) return false
  // Array#every skips holes; imported boards must contain all 49 actual pieces.
  for (const tile of b) if (!Number.isInteger(tile) || tile < 0 || tile > POT) return false
  return !runs(b).length && moves(b).length > 0
}
export function newBoard(random: Random = Math.random): Board {
  for (let trial = 0; trial < 32; trial++) {
    const b: Board = []
    for (let i = 0; i < CELLS; i++) {
      const options = rules.tiles.map((_, j) => j).filter(t =>
        !(xOf(i) >= 2 && b[i - 1] === t && b[i - 2] === t) &&
        !(yOf(i) >= 2 && b[i - SIZE] === t && b[i - SIZE * 2] === t))
      b.push(options[Math.floor(random() * options.length)])
    }
    if (moves(b).length) return b
  }
  // Even a constant test RNG has a finite escape route.
  const b = Array.from({ length: CELLS }, (_, i) => (xOf(i) + 2*yOf(i)) % POT)
  b[2] = 0
  b[1 + SIZE] = 0
  return b
}
function reshuffle(b: Board, random: Random): Board {
  const copy = b.slice()
  for (let attempt = 0; attempt < 50; attempt++) {
    for (let i = CELLS - 1; i > 0; i--) swap(copy, i, Math.floor(random() * (i + 1)))
    if (isPlayable(copy)) return copy
  }
  return newBoard(random)
}
function drop(b: Board, random: Random): Fall[] {
  const falls: Fall[] = []
  for (let x = 0; x < SIZE; x++) {
    let dest = CELLS - SIZE + x
    for (let i = dest; i >= 0; i -= SIZE) {
      if (b[i] < 0) continue
      if (dest !== i) {
        falls.push({ from: i, to: dest, tile: b[i] })
        b[dest] = b[i]
      }
      dest -= SIZE
    }
    for (let src = x - SIZE; dest >= 0; dest -= SIZE, src -= SIZE) {
      b[dest] = Math.floor(random() * POT)
      falls.push({ from: src, to: dest, tile: b[dest] })
    }
  }
  return falls
}

// Shared by actual turns and move suggestions. Never roll random refills for a hint.
function clearing(b: Board, activate?: Move) {
  const lines = runs(b)
  const clear = new Set(lines.flat())
  if (activate) for (const i of activate) if (b[i] === POT) clear.add(i)
  let burst = false
  // Iterating the growing set chains adjacent golden pots once each.
  for (const i of clear) {
    if (b[i] !== POT) continue
    burst = true
    for (let y = Math.max(0, yOf(i) - 1); y <= Math.min(SIZE - 1, yOf(i) + 1); y++)
      for (let x = Math.max(0, xOf(i) - 1); x <= Math.min(SIZE - 1, xOf(i) + 1); x++) clear.add(y * SIZE + x)
  }
  return { lines, clear, burst }
}

/** Prefer the most requested pieces in the first wave. A pot suggestion is a direct tap. */
export function hints(b: Board, target = -1): Move[] {
  const pots: Move[] = []
  b.forEach((v, i) => { if (v === POT) pots.push([i,i]) })
  const legal = moves(b).filter(([i,j]) => b[i] !== POT && b[j] !== POT)
  if (target >= 0 && target < POT) {
    const best: Move[] = []
    let previous = 0
    const copy = b.slice()
    for (const move of [...pots, ...legal]) {
      const [a,c] = move
      if (a !== c && b[a] !== target && b[c] !== target) continue
      swap(copy,a,c)
      let score = 0
      for (const i of clearing(copy,move).clear) if (copy[i] === target) score++
      swap(copy,a,c)
      if (score === 0 || score < previous) continue
      if (score > previous) best.length = 0
      previous = score
      best.push(move)
    }
    if (best.length) return best
  }
  return pots.length ? pots : legal
}

/** Resolve first, animate the returned waves separately. The persisted board is always settled. */
export function play(before: Board, [a, c]: Move, mult: number, random: Random = Math.random): Turn | null {
  if (!validMove(before, a, c)) return null
  const b = before.slice()
  swap(b, a, c)
  const swapped = b.slice()
  const waves: Wave[] = []
  let tea = 0
  for (let step = 0; step < 50; step++) {
    const {lines, clear, burst} = clearing(b, step === 0 ? [a,c] : undefined)
    if (!clear.size) break
    const created: number[] = []
    for (const line of lines) {
      if (line.length < 4 || line.some(i => created.includes(i))) continue
      const index = !step && line.includes(c) ? c : !step && line.includes(a) ? a : line[Math.floor(line.length / 2)]
      created.push(index)
    }
    const reward = Math.round(clear.size * mult * (1 + Math.min(step, 6) * 0.25))
    tea += reward
    for (const i of clear) b[i] = -1
    for (const i of created) b[i] = POT
    const falls = drop(b, random)
    waves.push({ board: b.slice(), removed: [...clear], created, falls, tea: reward, burst })
  }
  const shuffle = !isPlayable(b)
  return { board: shuffle ? reshuffle(b, random) : b, swapped, waves, shuffle, tea }
}

