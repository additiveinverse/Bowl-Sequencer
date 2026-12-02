import assert from 'node:assert/strict'
import test from 'node:test'
import { simulateThrow } from './bowling.js'

const rack = Array.from({ length: 10 }, (_, index) => index)

function bowl(overrides = {}) {
  return simulateThrow({
    standingPins: rack,
    aim: 0,
    power: 1,
    spin: 0,
    weight: 12,
    bumpers: false,
    ...overrides,
  })
}

test('a centered shot hits the head pin and produces physical pinfall', () => {
  const result = bowl()
  assert.equal(result.firstPinHit, 0)
  assert.ok(result.knockedPins.length > 1)
  assert.equal(result.remainingPins.length + result.knockedPins.length, 10)
  assert.ok(result.snapshots.some((frame) => frame.pins.some((pin) => pin.tilt > Math.PI / 4)))
  assert.deepEqual(result.pinImpacts.map((impact) => impact.id), result.knockedPins)
  assert.equal(result.pinImpacts.find((impact) => impact.id === result.firstPinHit).frame, result.impactFrame)
  assert.ok(result.pinImpacts.every((impact) => impact.frame > 0 && impact.frame < result.snapshots.length))
})

test('a selectable high-power shot can still produce a strike', () => {
  const result = bowl({ spin: 1 })
  assert.equal(result.knockedPins.length, 10)
  assert.deepEqual(result.remainingPins, [])
})

test('a miss leaves the standing pins on their spots', () => {
  const result = bowl({ aim: 1 })
  assert.deepEqual(result.knockedPins, [])
  assert.deepEqual(result.pinImpacts, [])
  assert.deepEqual(result.remainingPins, rack)
  assert.equal(result.firstPinHit, null)
  assert.equal(result.gutter, false)
})

test('a gutter ball drops below the lane and cannot hit the pins', () => {
  const result = bowl({ aim: 1, spin: 1 })
  assert.equal(result.gutter, true)
  assert.deepEqual(result.knockedPins, [])
  assert.ok(result.snapshots.some((frame) => frame.ball.height < 0))
})

test('bumpers keep the same shot on the lane', () => {
  const result = bowl({ aim: 1, spin: 1, bumpers: true })
  assert.equal(result.gutter, false)
  assert.ok(result.snapshots.every((frame) => frame.ball.x < 0.5))
  assert.ok(result.snapshots.some((frame, index) => index > 0 && frame.ball.x < result.snapshots[index - 1].ball.x))
})

test('release position and angle can send a spinning ball across to the back pins', () => {
  const result = bowl({ aim: 0.7, angle: -0.25, spin: -1 })
  assert.equal(result.snapshots[0].ball.x, 0.7 * 0.4)
  assert.equal(result.firstPinHit, 9)
})

test('an angled shot can bank off a bumper into a pin', () => {
  const result = bowl({ aim: 1, angle: 0.75, spin: -1, bumpers: true })
  const beforeImpact = result.snapshots.slice(0, result.impactFrame).map((frame) => frame.ball.x)
  assert.equal(result.firstPinHit, 9)
  assert.ok(Math.max(...beforeImpact) > 0.45)
  assert.ok(beforeImpact.at(-1) < 0.25)
})

test('spin curves the ball in the chosen direction before pin contact', () => {
  const right = bowl({ spin: 1 }).snapshots[30].ball.x
  const left = bowl({ spin: -1 }).snapshots[30].ball.x
  assert.ok(right > 0)
  assert.ok(left < 0)
})

test('ball weight changes collisions and shots are deterministic', () => {
  const light = bowl({ weight: 6 })
  const heavy = bowl({ weight: 16 })
  assert.notDeepEqual(light.knockedPins, heavy.knockedPins)
  assert.deepEqual(light, bowl({ weight: 6 }))
})

test('only standing pins participate in the next roll', () => {
  const result = bowl({ standingPins: [7, 9] })
  assert.deepEqual(result.snapshots[0].pins.map((pin) => pin.id), [7, 9])
  assert.ok(result.knockedPins.every((id) => [7, 9].includes(id)))
})
