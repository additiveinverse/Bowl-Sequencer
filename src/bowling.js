import { Body, Box, Cylinder, Material, ContactMaterial, Sphere, Vec3, World } from 'cannon-es'

export const PIN_LAYOUT = [
  { id: 0, x: 0, y: 0.55 },
  { id: 1, x: -0.05, y: 0.63 }, { id: 2, x: 0.05, y: 0.63 },
  { id: 3, x: -0.1, y: 0.71 }, { id: 4, x: 0, y: 0.71 }, { id: 5, x: 0.1, y: 0.71 },
  { id: 6, x: -0.15, y: 0.79 }, { id: 7, x: -0.05, y: 0.79 },
  { id: 8, x: 0.05, y: 0.79 }, { id: 9, x: 0.15, y: 0.79 },
]

export const SHOT_DURATION = 2.8
export const MAX_THROW_ANGLE = 20
const STEP = 1 / 60
const BALL_RADIUS = 0.035
const PIN_HEIGHT = 0.12

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function addBox(world, material, halfExtents, position) {
  const body = new Body({ mass: 0, material, shape: new Box(new Vec3(...halfExtents)) })
  body.position.set(...position)
  world.addBody(body)
}

export function simulateThrow({ standingPins, aim, angle = 0, power, spin, weight = 12, bumpers = false }) {
  const world = new World({ gravity: new Vec3(0, -9.82, 0) })
  world.allowSleep = false
  const surface = new Material('surface')
  const bumperMaterial = new Material('bumper')
  const ballMaterial = new Material('ball')
  const pinMaterial = new Material('pin')
  world.addContactMaterial(new ContactMaterial(surface, ballMaterial, { friction: 0.08, restitution: 0.25 }))
  world.addContactMaterial(new ContactMaterial(bumperMaterial, ballMaterial, { friction: 0, restitution: 0.95 }))
  world.addContactMaterial(new ContactMaterial(surface, pinMaterial, { friction: 0.2, restitution: 0.05 }))
  world.addContactMaterial(new ContactMaterial(ballMaterial, pinMaterial, { friction: 0.2, restitution: 0.25 }))
  world.addContactMaterial(new ContactMaterial(pinMaterial, pinMaterial, { friction: 0.2, restitution: 0.45 }))

  addBox(world, surface, [0.5, 0.1, 5], [0, -0.1, 4.5])
  for (const side of [-1, 1]) {
    addBox(world, surface, [0.1, 0.1, 5], [side * 0.6, -0.19, 4.5])
    addBox(world, surface, [0.02, 0.3, 5], [side * 0.72, 0, 4.5])
    if (bumpers) addBox(world, bumperMaterial, [0.02, 0.12, 5], [side * 0.52, 0.08, 4.5])
  }

  const ball = new Body({ mass: clamp(weight, 6, 16) * 0.453592, material: ballMaterial, shape: new Sphere(BALL_RADIUS), linearDamping: 0.01 })
  ball.position.set(clamp(aim, -1, 1) * 0.4, BALL_RADIUS, 0)
  const speed = 1.5 + clamp(power, 0.2, 1) * 0.8
  const launchAngle = clamp(angle, -1, 1) * MAX_THROW_ANGLE * Math.PI / 180
  ball.velocity.set(speed * Math.sin(launchAngle), 0, speed * Math.cos(launchAngle))
  ball.angularVelocity.set(ball.velocity.z / BALL_RADIUS, spin * 10, 0)
  world.addBody(ball)

  const pinBodies = standingPins.map((id) => {
    const layout = PIN_LAYOUT[id]
    const body = new Body({ mass: 0.16, material: pinMaterial, linearDamping: 0.08, angularDamping: 0.08 })
    const shape = new Cylinder(0.019, 0.031, PIN_HEIGHT, 12)
    body.addShape(shape)
    body.position.set(layout.x, PIN_HEIGHT / 2 + 0.001, layout.y + 1)
    world.addBody(body)
    return { id, body }
  })

  const snapshots = []
  const pinImpactFrames = new Map()
  for (const { id, body } of pinBodies) {
    body.addEventListener('collide', (event) => {
      if ((event.body === ball || pinBodies.some((pin) => pin.body === event.body)) && !pinImpactFrames.has(id)) {
        pinImpactFrames.set(id, snapshots.length)
      }
    })
  }
  let gutter = false
  let firstPinHit = null
  let impactX = 0
  let impactY = 1
  let impactFrame = null
  ball.addEventListener('collide', (event) => {
    const hit = pinBodies.find(({ body }) => body === event.body)
    if (hit && firstPinHit === null && !gutter) {
      firstPinHit = hit.id
      impactX = ball.position.x
      impactY = clamp(ball.position.z / 2, 0, 1)
      impactFrame = snapshots.length
    }
  })

  for (let index = 0; index <= Math.round(SHOT_DURATION / STEP); index += 1) {
    const progress = clamp(ball.position.z / 2, 0, 1)
    if (!bumpers && Math.abs(ball.position.x) > 0.5) gutter = true
    if (gutter) {
      ball.applyForce(new Vec3(Math.sign(ball.position.x) * ball.mass * 1.5, 0, 0))
    } else {
      const hook = clamp((progress - 0.2) / 0.8, 0, 1)
      ball.applyForce(new Vec3(spin * hook * ball.mass * 0.8, 0, 0))
    }
    const pinStates = pinBodies.map(({ id, body }) => {
      const up = body.quaternion.vmult(new Vec3(0, 1, 0))
      return {
        id,
        x: body.position.x,
        y: body.position.z - 1,
        tilt: Math.acos(clamp(up.y, -1, 1)),
        direction: Math.sign(up.x) || 1,
      }
    })
    snapshots.push({ ball: { x: ball.position.x, y: ball.position.z - 1, height: ball.position.y }, pins: pinStates })
    world.step(STEP)
  }

  const finalPins = snapshots.at(-1).pins
  const knockedPins = finalPins.filter((pin) => {
    const spot = PIN_LAYOUT[pin.id]
    return pin.tilt > Math.PI / 4 || Math.hypot(pin.x - spot.x, pin.y - spot.y) > 0.035
  }).map((pin) => pin.id)
  const pinImpacts = knockedPins.map((id) => {
    const frame = pinImpactFrames.get(id)
    if (frame === undefined || frame >= snapshots.length) {
      throw new Error(`Missing impact for knocked pin ${id}`)
    }
    return { id, frame }
  })
  return {
    snapshots,
    knockedPins,
    pinImpacts,
    remainingPins: standingPins.filter((id) => !knockedPins.includes(id)),
    firstPinHit,
    impactX,
    impactY,
    impactFrame,
    gutter,
  }
}
