import test from 'node:test'
import assert from 'node:assert/strict'
import type { Board, Move } from '../src/core/board'
import { CELLS, SIZE, POT, adjacent, hints, isPlayable, moves, newBoard, play, runs, validMove } from '../src/core/board'

// Seeded local generator makes any regression reproducible.
function random(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}
const row = (i: number) => Math.floor(i / SIZE)
function deadlock(): Board {
  return Array.from({length: CELLS}, (_, i) => (i % SIZE + row(i) * 2) % POT)
}

test('rejects corrupt or sparse board data and non-cell moves', () => {
  const b = newBoard(random(49))
  for (const v of [null, {}, b.slice(1), [...b, 5], new Array(CELLS), Array(CELLS).fill(0)]) {
    assert.equal(isPlayable(v), false)
  }
  for (const t of [-1, NaN, 2.1, POT + 1, Infinity]) {
    const copy = b.slice()
    copy[6] = t
    assert.equal(isPlayable(copy), false)
  }
  const sparse = b.slice()
  delete sparse[10]
  assert.equal(isPlayable(sparse), false)
  for (const [a,c] of [[-1,0],[1.5,2.5],[0,0],[SIZE-1,SIZE],[0,SIZE+1],[CELLS-1,CELLS]]) {
    assert.equal(adjacent(a,c), false)
    assert.equal(validMove(b,a,c), false)
    assert.equal(play(b,[a,c],1), null)
  }
})

test('move search agrees with exhaustive swap-and-scan and does not change the input', () => {
  const rng = random(450)
  for (let trial = 0; trial < 125; trial++) {
    const board = newBoard(rng)
    if (trial % 2) board[trial % CELLS] = POT
    const before = board.slice()
    const expected: Move[] = []
    for (let a = 0; a < CELLS; a++) {
      for (const c of [a+1, a+SIZE]) {
        if (c >= CELLS || (a+1 === c && row(c) !== row(a))) continue
        const swap = board.slice()
        ;[swap[a], swap[c]] = [swap[c], swap[a]]
        const ok = board[a] === POT || board[c] === POT || runs(swap).length > 0
        if (ok) expected.push([a,c])
        assert.equal(validMove(board,c,a), ok)
      }
    }
    assert.deepEqual(moves(board), expected)
    assert.deepEqual(board, before)
  }
})

test('a four-match makes one golden pot at the drop point and raises earnings immediately', () => {
  const b = deadlock()
  b[0] = b[2] = b[3] = 1
  b[1] = 3
  b[SIZE+1] = 1
  assert.equal(isPlayable(b), true)
  const turn = play(b, [SIZE+1,1], 1, random(67))!
  const upgraded = play(b, [SIZE+1,1], 1.5, random(67))!
  assert.deepEqual(turn.waves[0].created, [1])
  assert.equal(turn.waves[0].board[1], POT)
  assert.equal(turn.waves[0].tea, 4)
  assert.equal(upgraded.waves[0].tea, 6)
  assert.deepEqual(turn.board, upgraded.board)
})

test('golden pots burst with a tap or swap, chain once each and stay within the edges', () => {
  const b = deadlock()
  b[0] = POT
  assert.deepEqual(play(b,[0,0],1,random(1))!.waves[0].removed.sort((a,c) => a-c), [0,1,SIZE,SIZE+1])
  assert.equal(play(b,[0,SIZE],1,random(2))!.waves[0].removed.length, 6)
  b[SIZE+1] = POT
  const wave = play(b,[0,0],1,random(3))!.waves[0]
  assert.equal(wave.burst, true)
  assert.equal(wave.tea, 9)
  assert.equal(wave.removed.length, 9)
})

test('hints and bunny helpers favor open tea orders without consuming any board pieces', () => {
  const rng = random(557)
  for (let test = 0; test < 100; test++) {
    const board = newBoard(rng)
    if (test % 2) board[test % CELLS] = POT
    const before = board.slice()
    const allowed = moves(board).filter(([a,c]) => board[a] !== POT && board[c] !== POT)
    if (test % 2) allowed.push([test % CELLS, test % CELLS])
    const clear = allowed.map(m => {
      const turn = play(board,m,1,rng)!
      return turn.waves[0].removed.map(i => turn.swapped[i])
    })
    for (let target = 0; target < POT; target++) {
      const counts = clear.map(pieces => pieces.filter(x=>x === target).length)
      const best = Math.max(...counts)
      const tips = hints(board,target)
      assert.ok(tips.length)
      for (const [i,j] of tips) {
        assert.equal(counts[allowed.findIndex(([a,c])=>a === i && c === j)], best)
      }
    }
    assert.deepEqual(board,before)
  }
})

test('a legal move settles into a forced deadlock, then automatically reshuffles', () => {
  const end = deadlock()
  assert.deepEqual(runs(end), [])
  assert.deepEqual(moves(end), [])
  const b = end.slice()
  b[0] = b[1] = b[SIZE+2] = 1
  b[2] = 4
  const fill = [0,1/POT,2/POT]
  const rng = random(92)
  const result = play(b,[SIZE+2,2],1,() => fill.shift() ?? rng())!
  assert.equal(result.shuffle, true)
  assert.equal(result.tea, 3)
  assert.deepEqual(result.waves[0].board, end)
  assert.deepEqual(result.board.slice().sort(), end.slice().sort())
  assert.equal(isPlayable(result.board), true)
})

test('a pathological refill source still terminates with a legal position', () => {
  const rng = () => 0
  const b = newBoard(rng)
  const turn = play(b, moves(b)[0], 1, rng)!
  assert.equal(isPlayable(turn.board), true)
  assert.equal(turn.shuffle, true)
  assert.ok(turn.waves.length <= 50)
})

test('3,000 turns stay legal, preserve earned tea, and allow exact replay of each falling piece', () => {
  const rng = random(973)
  let b = newBoard(rng), chains = 0, pots = 0
  for (let i = 0; i < 3000; i++) {
    const prev = b.slice()
    const list = moves(b)
    const move = list[Math.floor(rng() * list.length)]
    const weight = (i % 4 + 2) / 2
    const turn = play(b,move,weight,rng)!
    assert.deepEqual(prev,b)
    assert.ok(turn.waves.length)
    if (turn.waves.length > 1) chains++
    let state = turn.swapped, total = 0
    for (const [index,w] of turn.waves.entries()) {
      if (w.created.length) pots++
      const frame = state.slice()
      assert.equal(w.removed.length, new Set(w.removed).size)
      for (const j of w.removed) frame[j] = -1
      for (const j of w.created) frame[j] = POT
      const src = frame.slice()
      for (const {from, to, tile} of w.falls) {
        assert.equal(to % SIZE, (from % SIZE + SIZE) % SIZE)
        assert.ok(from < to)
        if (from >= 0) assert.equal(src[from], tile)
        frame[to] = tile
      }
      assert.deepEqual(frame,w.board)
      assert.equal(w.tea, Math.round(w.removed.length * weight * (1 + Math.min(index, 6) * 0.25)))
      total += w.tea
      state = w.board
    }
    assert.equal(total,turn.tea)
    assert.equal(isPlayable(turn.board),true)
    b = turn.board
  }
  assert.ok(chains > 300 && pots > 100)
})

