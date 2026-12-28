import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Actors } from '../src/core/actors'
import { combo } from '../src/core/catalog'
import { arrange, fresh } from '../src/core/game'
import { onFloor, plot, plots } from '../src/core/land'
import { distance, room } from '../src/core/layout'

test('a call to each unopened garden leads to a visit and a walk home without changing progress', () => {
  for (const { id, center } of plots.slice(1)) {
    const s = fresh()
    const before = structuredClone(s)
    const actors = new Actors()
    actors.reset(s, 0)
    const a = actors.invite(s, 0, id, center)
    assert(a && a.duration > 0)
    assert.equal(a.outing, id)
    assert.deepEqual(a.goal, center)
    const arrival = a.next
    let previous = { x: a.x, y: a.y }
    for (let i = 1; i <= Math.ceil(arrival * 30); i++) {
      actors.tick(s, Math.min(arrival, i / 30))
      assert(distance(previous, a) < 20, 'jump on the way to plot ' + id)
      assert(Number.isFinite(a.hop) && a.hop >= 0)
      previous = { x: a.x, y: a.y }
    }
    assert(distance(a, center) < 1e-6)
    assert.equal(a.phase, 'care')
    actors.tick(s, a.next)
    assert.equal(a.phase, 'idle')
    assert.equal(a.outing, id)
    actors.tick(s, a.next)
    assert.equal(a.outing, undefined)
    assert(onFloor(a.goal, 1))
    actors.tick(s, a.next)
    assert(onFloor(a, 1))
    assert.deepEqual(s, before)
  }
})

test('redirecting a specific traveler begins at its current position and care keeps it at the new stop', () => {
  const s = fresh()
  const actors = new Actors()
  actors.reset(s, 0)
  const a = actors.invite(s, 0, 5, plot(5).center)!
  const midway = a.duration * .55
  actors.tick(s, midway)
  const position = { x: a.x, y: a.y }
  assert(distance(a, a.start) > 10 && distance(a, a.goal) > 10)
  assert.equal(actors.invite(s, midway, 3, plot(3).center, a.id), a)
  assert.deepEqual(a.start, position)
  assert.deepEqual(a.path[0], position)
  actors.tick(s, a.next)
  assert(onFloor(a, 3))
  const arrival = { x: a.x, y: a.y }
  actors.react(s, a.id, 'pet', a.startTime + .2)
  assert.equal(a.reacts, 'pet')
  assert.equal(a.outing, 3)
  assert.equal(distance(arrival, a), 0)
})

test('successive calls share the outing between residents and leave space around the first landing', () => {
  const s = fresh()
  const actors = new Actors()
  actors.reset(s, 0)
  const target = plot(8).center
  const a = actors.invite(s, 0, 8, target)!
  const b = actors.invite(s, .01, 8, target)!
  assert.notEqual(a.id, b.id)
  assert(onFloor(a.goal, 8) && onFloor(b.goal, 8))
  assert(distance(a.goal, b.goal) > 40)
  const cast = structuredClone(actors.list)
  assert.equal(actors.invite(s, .1, 8, plot(4).center), undefined)
  assert.equal(actors.invite(s, .1, 8, target, 'not-a-resident'), undefined)
  assert.deepEqual(actors.list, cast)
})

test('a general call leaves a requested scene alone, while choosing its lead explicitly releases the prop', () => {
  const s = fresh()
  assert(arrange(s, combo.read))
  const actors = new Actors()
  actors.reset(s, 0)
  actors.play(s, combo.read, 0)
  const lead = actors.list.find(a => a.id === combo.read.bunny)!
  for (const id of [2, 3]) {
    const traveler = actors.invite(s, .01 * id, id, plot(id).center)
    assert(traveler && traveler !== lead)
    assert.equal(lead.play, combo.read)
  }
  actors.tick(s, lead.next)
  actors.tick(s, lead.next)
  assert.equal(actors.current(), combo.read)
  assert.equal(lead.rest, combo.read.to)
  assert.equal(actors.invite(s, lead.startTime + .1, 9, plot(9).center, lead.id), lead)
  assert(!lead.rest && !lead.play && !actors.current())
})

test('reduced motion arrives immediately, and changing the active garden ends an outing', () => {
  const s = fresh()
  s.settings.reduced = true
  const actors = new Actors()
  actors.reset(s, 0)
  const a = actors.invite(s, 0, 10, plot(10).center)!
  assert.equal(a.duration, 0)
  assert.equal(a.hop, 0)
  assert(onFloor(a, 10))
  s.stage = s.visiting = 2
  s.rooms[2] = room(2)
  actors.moveIn(s, 1)
  assert(actors.list.includes(a))
  assert(actors.list.every(b => !b.outing && !b.duration && onFloor(b, 2)))
})
