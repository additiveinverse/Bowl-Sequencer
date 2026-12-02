<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { MAX_THROW_ANGLE, PIN_LAYOUT, SHOT_DURATION, simulateThrow } from './bowling.js'
import { getFrameTransition, getScorecard } from './scoring.js'
import { playPinImpact, setSoundMuted, startRollSound, stopRollSound } from './sound.js'

const canvas = ref(null)
const aim = ref(0)
const angle = ref(0)
const power = ref(0.72)
const spin = ref(0)
const weight = ref(12)
const bumpers = ref(false)
const pins = ref(Array.from({ length: 10 }, (_, index) => index))
const frames = ref(Array.from({ length: 10 }, () => ({ rolls: [], complete: false })))
const currentFrame = ref(0)
const phase = ref('ready')
const soundEnabled = ref(true)
const ballProgress = ref(0)
const lastRoll = ref(null)
const trail = ref([])
const impactFlash = ref(null)
const gamepadConnected = ref(false)
const BURST_DURATION = 0.75
const PIN_RADIUS = 10.125

let animationFrame = 0
let throwStartedAt = 0
let shotEndTime = SHOT_DURATION
let reducedMotion = false
let resizeObserver
let shot = null
let impactPlayed = false
let previousGamepadButton = false
let lastAnimationTime = 0

const scorecard = computed(() => getScorecard(frames.value))
const currentFrameState = computed(() => frames.value[currentFrame.value])
const throwNumber = computed(() => currentFrameState.value.rolls.length + 1)
const totalScore = computed(() => {
  const resolved = [...scorecard.value].reverse().find((frame) => frame.cumulative !== null)
  const hasThrown = frames.value.some((frame) => frame.rolls.length > 0)
  return resolved?.cumulative ?? (hasThrown ? '—' : 0)
})

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function pinScale(y) {
  return clamp(0.82 + (y - 0.55) * 0.55, 0.7, 1.2)
}

function getRollLabel(frameIndex, previousRolls, pinsDown, gutter) {
  const rollNumber = previousRolls.length + 1
  if (frameIndex < 9) {
    if (rollNumber === 1 && pinsDown === 10) return 'STRIKE!'
    if (rollNumber === 2 && previousRolls[0] + pinsDown === 10) return 'SPARE!'
  } else {
    if (rollNumber === 2 && previousRolls[0] === 10 && pinsDown === 10) return 'DOUBLE!'
    if (rollNumber === 2 && previousRolls[0] < 10 && previousRolls[0] + pinsDown === 10) return 'SPARE!'
    if (rollNumber === 3 && previousRolls[0] === 10 && previousRolls[1] < 10 && previousRolls[1] + pinsDown === 10) return 'SPARE!'
    if (pinsDown === 10) return 'STRIKE!'
  }
  if (pinsDown === 0) return gutter ? 'GUTTER' : 'NO CONTACT'
  return `${pinsDown} DOWN`
}

function launch() {
  if (phase.value !== 'ready') return
  shot = simulateThrow({
    standingPins: pins.value,
    aim: aim.value,
    angle: angle.value,
    power: power.value,
    spin: spin.value,
    weight: weight.value,
    bumpers: bumpers.value,
  })
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const lastImpact = Math.max(0, ...shot.pinImpacts.map(({ frame }) => frame))
  shotEndTime = Math.max(SHOT_DURATION, lastImpact * SHOT_DURATION / (shot.snapshots.length - 1) + (reducedMotion ? 0 : BURST_DURATION))
  phase.value = 'rolling'
  ballProgress.value = 0
  trail.value = []
  impactFlash.value = null
  impactPlayed = false
  startRollSound()
  throwStartedAt = performance.now()
}

function finishThrow() {
  stopRollSound()
  const frameIndex = currentFrame.value
  const previousRolls = currentFrameState.value.rolls
  const simulation = shot
  const pinsDown = simulation.knockedPins.length
  const rolls = [...previousRolls, pinsDown]
  const transition = getFrameTransition(frameIndex, rolls)

  frames.value[frameIndex] = { rolls, complete: transition.frameComplete }
  pins.value = simulation.remainingPins
  lastRoll.value = {
    frame: frameIndex + 1,
    throw: rolls.length,
    pinsDown,
    pinsStanding: pins.value.length,
    label: getRollLabel(frameIndex, previousRolls, pinsDown, simulation.gutter),
    transition,
  }

  phase.value = 'result'
}

function advance() {
  if (phase.value === 'gameover') {
    restartGame()
    return
  }
  if (phase.value !== 'result') return

  const { transition } = lastRoll.value
  if (transition.gameOver) {
    phase.value = 'gameover'
    return
  }

  if (transition.frameComplete) {
    currentFrame.value += 1
    pins.value = Array.from({ length: 10 }, (_, index) => index)
  } else if (transition.newRack) {
    pins.value = Array.from({ length: 10 }, (_, index) => index)
  }

  lastRoll.value = null
  ballProgress.value = 0
  trail.value = []
  shot = null
  impactFlash.value = null
  phase.value = 'ready'
}

function restartGame() {
  stopRollSound()
  aim.value = 0
  angle.value = 0
  power.value = 0.72
  spin.value = 0
  weight.value = 12
  pins.value = Array.from({ length: 10 }, (_, index) => index)
  frames.value = Array.from({ length: 10 }, () => ({ rolls: [], complete: false }))
  currentFrame.value = 0
  phase.value = 'ready'
  ballProgress.value = 0
  lastRoll.value = null
  shot = null
  trail.value = []
  impactFlash.value = null
}

function toggleSound() {
  soundEnabled.value = !soundEnabled.value
  setSoundMuted(!soundEnabled.value)
}

function drawPin(context, x, y, scale, rotation, alpha, radius) {
  context.save()
  context.translate(x, y)
  context.rotate(rotation)
  context.globalAlpha = alpha
  context.shadowColor = '#ff5baf'
  context.shadowBlur = 12 * scale
  context.fillStyle = '#fffaff'
  context.beginPath()
  context.moveTo(-radius * 0.3, radius * 1.3)
  context.bezierCurveTo(-radius * 0.46, radius * 1.25, -radius * 0.53, radius * 0.83, -radius * 0.47, radius * 0.43)
  context.bezierCurveTo(-radius * 0.43, radius * 0.1, -radius * 0.2, -radius * 0.18, -radius * 0.2, -radius * 0.52)
  context.bezierCurveTo(-radius * 0.2, -radius * 0.73, -radius * 0.28, -radius * 0.87, -radius * 0.27, -radius * 1.05)
  context.bezierCurveTo(-radius * 0.26, -radius * 1.36, -radius * 0.14, -radius * 1.48, 0, -radius * 1.48)
  context.bezierCurveTo(radius * 0.14, -radius * 1.48, radius * 0.26, -radius * 1.36, radius * 0.27, -radius * 1.05)
  context.bezierCurveTo(radius * 0.28, -radius * 0.87, radius * 0.2, -radius * 0.73, radius * 0.2, -radius * 0.52)
  context.bezierCurveTo(radius * 0.2, -radius * 0.18, radius * 0.43, radius * 0.1, radius * 0.47, radius * 0.43)
  context.bezierCurveTo(radius * 0.53, radius * 0.83, radius * 0.46, radius * 1.25, radius * 0.3, radius * 1.3)
  context.quadraticCurveTo(0, radius * 1.38, -radius * 0.3, radius * 1.3)
  context.fill()
  context.shadowBlur = 0
  context.clip()
  context.fillStyle = '#ff4fa6'
  context.fillRect(-radius * 0.3, -radius * 0.65, radius * 0.6, radius * 0.12)
  context.fillRect(-radius * 0.3, -radius * 0.42, radius * 0.6, radius * 0.12)
  context.restore()
}

function drawBall(context, x, y, radius, rotation) {
  context.save()
  context.translate(x, y)
  context.rotate(rotation)
  context.shadowColor = '#55efff'
  context.shadowBlur = 23
  const gradient = context.createRadialGradient(-radius * 0.34, -radius * 0.38, 1, 0, 0, radius)
  gradient.addColorStop(0, '#ffffff')
  gradient.addColorStop(0.3, '#8ef8ff')
  gradient.addColorStop(1, '#3485ff')
  context.fillStyle = gradient
  context.beginPath()
  context.arc(0, 0, radius, 0, Math.PI * 2)
  context.fill()
  context.shadowBlur = 0
  context.strokeStyle = 'rgba(8, 36, 87, 0.65)'
  context.lineWidth = Math.max(1.5, radius * 0.13)
  context.beginPath()
  context.ellipse(-radius * 0.08, 0, radius * 0.32, radius * 0.82, 0.28, 0, Math.PI * 2)
  context.stroke()
  context.fillStyle = 'rgba(9, 33, 75, 0.7)'
  for (const [holeX, holeY] of [[-0.25, -0.2], [0.1, -0.3], [0.28, 0.03]]) {
    context.beginPath()
    context.arc(holeX * radius, holeY * radius, radius * 0.09, 0, Math.PI * 2)
    context.fill()
  }
  context.restore()
}

function drawPinBurst(context, x, y, scale, id, progress) {
  const colors = ['#ffffff', '#71f4ff', '#ff64ce', '#8e8cff']
  context.save()
  context.globalAlpha = 1 - progress
  context.shadowBlur = 9
  for (let pixel = 0; pixel < 18; pixel += 1) {
    const angle = pixel * 2.399 + id * 1.7
    const distance = (20 + (pixel % 5) * 8) * scale * progress
    const size = (2 + pixel % 3) * scale * (1 - progress * 0.5)
    const pixelX = x + Math.cos(angle) * distance
    const pixelY = y + Math.sin(angle) * distance + progress * progress * 18 * scale
    context.fillStyle = colors[pixel % colors.length]
    context.shadowColor = context.fillStyle
    context.fillRect(pixelX - size / 2, pixelY - size / 2, size, size)
  }
  context.restore()
}

function drawLane(now = performance.now()) {
  const element = canvas.value
  if (!element) return
  const context = element.getContext('2d')
  const bounds = element.getBoundingClientRect()
  const ratio = Math.min(window.devicePixelRatio || 1, 2)

  if (element.width !== Math.round(bounds.width * ratio) || element.height !== Math.round(bounds.height * ratio)) {
    element.width = Math.round(bounds.width * ratio)
    element.height = Math.round(bounds.height * ratio)
  }

  const width = bounds.width
  // The canvas extends below the frame to leave room for the ball and underglow.
  const height = element.parentElement.getBoundingClientRect().height
  const centerX = width / 2
  const laneTop = height * 0.2
  const laneBottom = height * 0.96
  const laneHeight = laneBottom - laneTop
  const gridRows = 7
  const headDepth = (PIN_LAYOUT[0].y + 1) / 2
  const headFoot = PIN_RADIUS * pinScale(PIN_LAYOUT[0].y) * 1.34
  const releaseDepth = 1 / gridRows
  const headProjectedDepth = 1 - 1 / gridRows + headFoot / laneHeight
  const depthCurve = (headProjectedDepth - releaseDepth - (1 - releaseDepth) * headDepth) / (headDepth * (1 - headDepth))
  const laneY = (progress) => {
    const depth = clamp(progress, 0, 1)
    // Align the release and head pin to their grid lines with a shared projection.
    const projectedDepth = releaseDepth + (1 - releaseDepth) * progress + depthCurve * depth * (1 - depth)
    return laneTop + (1 - projectedDepth) * laneHeight
  }
  const topHalf = Math.max(width * 0.09, 50)
  const bottomHalf = width * 0.44
  const topGutter = topHalf * 0.4
  const bottomGutter = width * 0.05
  const depthAt = (y) => clamp((y - laneTop) / laneHeight, 0, 1)
  const laneWidthAt = (y) => 2 * (topHalf + (bottomHalf - topHalf) * depthAt(y))
  // Compress only the gutters so they remain visible beside the wide release end.
  const projectX = (x, y) => {
    const halfWidth = laneWidthAt(y) / 2
    const distance = Math.abs(x)
    if (distance <= 0.5) return centerX + x * halfWidth * 2
    const gutterWidth = topGutter + (bottomGutter - topGutter) * depthAt(y)
    return centerX + Math.sign(x) * (halfWidth + clamp((distance - 0.5) / 0.2, 0, 1) * gutterWidth)
  }

  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, element.width, element.height)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)

  const flashAge = impactFlash.value ? now - impactFlash.value.startedAt : Infinity
  const shake = flashAge < 220 ? Math.sin(flashAge * 0.12) * (1 - flashAge / 220) * 4 : 0
  context.save()
  context.translate(shake, shake * 0.35)

  const laneGradient = context.createLinearGradient(0, laneTop, 0, laneBottom)
  laneGradient.addColorStop(0, '#20274c')
  laneGradient.addColorStop(0.45, '#17213d')
  laneGradient.addColorStop(1, '#25244b')

  context.beginPath()
  context.moveTo(centerX - topHalf - topGutter, laneTop)
  context.lineTo(centerX + topHalf + topGutter, laneTop)
  context.lineTo(centerX + bottomHalf + bottomGutter, laneBottom)
  context.lineTo(centerX - bottomHalf - bottomGutter, laneBottom)
  context.closePath()
  context.fillStyle = '#101426'
  context.fill()

  for (const side of [-1, 1]) {
    context.beginPath()
    context.moveTo(centerX + side * (topHalf + topGutter * 0.1), laneTop)
    context.lineTo(centerX + side * (bottomHalf + bottomGutter * 0.1), laneBottom)
    context.lineTo(centerX + side * (bottomHalf + bottomGutter * 0.9), laneBottom)
    context.lineTo(centerX + side * (topHalf + topGutter * 0.9), laneTop)
    context.closePath()
    context.fillStyle = '#070916'
    context.fill()
  }

  context.beginPath()
  context.moveTo(centerX - topHalf, laneTop)
  context.lineTo(centerX + topHalf, laneTop)
  context.lineTo(centerX + bottomHalf, laneBottom)
  context.lineTo(centerX - bottomHalf, laneBottom)
  context.closePath()
  context.shadowColor = '#4ae9ff'
  context.shadowBlur = 24
  context.fillStyle = laneGradient
  context.fill()
  context.shadowBlur = 0
  context.beginPath()
  context.moveTo(centerX - bottomHalf, laneBottom)
  context.lineTo(centerX - topHalf, laneTop)
  context.lineTo(centerX + topHalf, laneTop)
  context.lineTo(centerX + bottomHalf, laneBottom)
  context.strokeStyle = 'rgba(89, 231, 255, 0.48)'
  context.lineWidth = 1.5
  context.stroke()
  if (bumpers.value) {
    context.strokeStyle = '#ff70c8'
    context.shadowColor = '#ff70c8'
    context.shadowBlur = 12
    context.lineWidth = 5
    for (const side of [-1, 1]) {
      context.beginPath()
      context.moveTo(centerX + side * topHalf, laneTop)
      context.lineTo(centerX + side * bottomHalf, laneBottom)
      context.stroke()
    }
    context.shadowBlur = 0
  }

  context.save()
  context.beginPath()
  context.moveTo(centerX - topHalf, laneTop)
  context.lineTo(centerX + topHalf, laneTop)
  context.lineTo(centerX + bottomHalf, laneBottom)
  context.lineTo(centerX - bottomHalf, laneBottom)
  context.closePath()
  context.clip()
  for (let line = -3; line <= 3; line += 1) {
    const nearX = centerX + line * bottomHalf * 0.28
    const farX = centerX + line * topHalf * 0.28
    context.strokeStyle = line === 0 ? 'rgba(104, 217, 255, 0.12)' : 'rgba(104, 217, 255, 0.055)'
    context.lineWidth = 1
    context.beginPath()
    context.moveTo(farX, laneTop)
    context.lineTo(nearX, laneBottom)
    context.stroke()
  }
  for (let marker = 1; marker < gridRows; marker += 1) {
    const y = laneTop + laneHeight * marker / gridRows
    const halfWidth = laneWidthAt(y) / 2
    context.strokeStyle = 'rgba(176, 190, 255, 0.075)'
    context.beginPath()
    context.moveTo(centerX - halfWidth, y)
    context.lineTo(centerX + halfWidth, y)
    context.stroke()
  }

  const arrowY = laneTop + laneHeight * 0.58
  for (let arrow = -3; arrow <= 3; arrow += 1) {
    const x = centerX + arrow * laneWidthAt(arrowY) * 0.125
    context.fillStyle = arrow === 0 ? 'rgba(91, 233, 255, 0.5)' : 'rgba(184, 197, 255, 0.24)'
    context.beginPath()
    context.moveTo(x, arrowY + 8)
    context.lineTo(x - 4, arrowY - 2)
    context.lineTo(x + 4, arrowY - 2)
    context.closePath()
    context.fill()
  }
  context.restore()

  if (phase.value === 'ready') {
    context.setLineDash([5, 9])
    context.lineWidth = 1
    context.strokeStyle = 'rgba(87, 238, 255, 0.22)'
    context.beginPath()
    for (let index = 0; index <= 10; index += 1) {
      const progress = index / 10 * 0.2
        const y = laneY(progress)
      const direction = Math.tan(angle.value * MAX_THROW_ANGLE * Math.PI / 180)
      const x = projectX(aim.value * 0.4 + direction * progress * 2, y)
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.stroke()
    context.setLineDash([])
  }

  for (const point of trail.value) {
    const age = now - point.at
    if (age < 0 || age > 340) continue
    const y = laneY(point.progress)
    const x = projectX(point.x, y)
    const alpha = (1 - age / 340) * 0.4
    context.globalAlpha = alpha
    context.fillStyle = '#59eeff'
    context.shadowColor = '#59eeff'
    context.shadowBlur = 16
    context.beginPath()
    context.arc(x, y, 4 + alpha * 7, 0, Math.PI * 2)
    context.fill()
    context.shadowBlur = 0
  }
  context.globalAlpha = 1

  const snapshot = shot && phase.value !== 'ready'
    ? shot.snapshots[Math.min(Math.floor(ballProgress.value * (shot.snapshots.length - 1)), shot.snapshots.length - 1)]
    : null
  const visiblePins = snapshot ? snapshot.pins : pins.value.map((id) => ({ ...PIN_LAYOUT[id], tilt: 0, direction: 1 }))
  const shotElapsed = (now - throwStartedAt) / 1000
  for (const position of visiblePins) {
    const knocked = shot?.knockedPins.includes(position.id)
    if (knocked && (phase.value === 'result' || phase.value === 'gameover')) continue
    const progress = (position.y + 1) / 2
    const y = laneY(progress)
    const x = projectX(position.x, y)
    const scale = pinScale(position.y)
    const impact = !reducedMotion && phase.value === 'rolling' ? shot.pinImpacts.find((hit) => hit.id === position.id) : null
    const age = impact ? shotElapsed - impact.frame * SHOT_DURATION / (shot.snapshots.length - 1) : -1
    if (age < 0.12) {
      const alpha = age < 0 ? 1 : 1 - age / 0.12
      drawPin(context, x, y, scale, position.direction * position.tilt, alpha, PIN_RADIUS * scale)
    }
  }

  if (shot && phase.value === 'rolling' && !reducedMotion) {
    for (const impact of shot.pinImpacts) {
      const age = shotElapsed - impact.frame * SHOT_DURATION / (shot.snapshots.length - 1)
      if (age < 0 || age >= BURST_DURATION) continue
      const position = shot.snapshots[impact.frame].pins.find((pin) => pin.id === impact.id)
      const y = laneY((position.y + 1) / 2)
      const x = projectX(position.x, y)
      const scale = pinScale(position.y)
      drawPinBurst(context, x, y, scale, impact.id, age / BURST_DURATION)
    }
  }

  if (impactFlash.value && flashAge < 620) {
    const y = laneY(impactFlash.value.progress)
    const x = projectX(impactFlash.value.x, y)
    const progress = flashAge / 620
    context.globalAlpha = 1 - progress
    context.strokeStyle = '#8df8ff'
    context.lineWidth = 2
    context.shadowColor = '#61edff'
    context.shadowBlur = 24
    context.beginPath()
    context.arc(x, y, 11 + progress * 56, 0, Math.PI * 2)
    context.stroke()
    context.fillStyle = '#fff'
    context.beginPath()
    context.arc(x, y, Math.max(0, 10 * (1 - progress)), 0, Math.PI * 2)
    context.fill()
    context.shadowBlur = 0
    context.globalAlpha = 1
  }

  const ballPosition = snapshot ? snapshot.ball : { x: aim.value * 0.4, y: -1 }
  const ballT = (ballPosition.y + 1) / 2
  const ballY = laneY(ballT)
  const ballX = projectX(ballPosition.x, ballY)
  const ballRadius = clamp(laneWidthAt(ballY) * 0.035, 3.5, 16)
  if (ballT <= 1) drawBall(context, ballX, ballY, ballRadius, ballProgress.value * Math.PI * (10 + spin.value * 3.5))

  context.restore()
}

function animate(now) {
  const elapsed = lastAnimationTime ? Math.min((now - lastAnimationTime) / 1000, 0.1) : 0
  lastAnimationTime = now
  const gamepad = navigator.getGamepads ? [...navigator.getGamepads()].find((pad) => pad?.mapping === 'standard') : null
  gamepadConnected.value = Boolean(gamepad)
  if (gamepad) {
    if (phase.value === 'ready') {
      const positionDirection = Number(Boolean(gamepad.buttons[15]?.pressed)) - Number(Boolean(gamepad.buttons[14]?.pressed))
      aim.value = clamp(aim.value + positionDirection * elapsed * 0.8, -1, 1)
      if (gamepad.buttons[10]?.pressed) angle.value = 0
      else if (Math.abs(gamepad.axes[0]) > 0.15) angle.value = clamp(gamepad.axes[0], -1, 1)
      if (gamepad.buttons[11]?.pressed) spin.value = 0
      else if (Math.abs(gamepad.axes[2]) > 0.15) spin.value = clamp(gamepad.axes[2], -1, 1)
      if (Math.abs(gamepad.axes[1]) > 0.15) power.value = clamp(power.value - gamepad.axes[1] * elapsed * 0.5, 0.2, 1)
    }
    const pressed = Boolean(gamepad.buttons[0]?.pressed)
    if (pressed && !previousGamepadButton) {
      if (phase.value === 'ready') launch()
      else if (phase.value === 'result' || phase.value === 'gameover') advance()
    }
    previousGamepadButton = pressed
  } else {
    previousGamepadButton = false
  }

  if (phase.value === 'rolling') {
    const shotElapsed = (now - throwStartedAt) / 1000
    ballProgress.value = clamp(shotElapsed / SHOT_DURATION, 0, 1)
    const frame = Math.min(Math.floor(ballProgress.value * (shot.snapshots.length - 1)), shot.snapshots.length - 1)
    const position = shot.snapshots[frame].ball
    const progress = (position.y + 1) / 2
    if (progress <= 1 && shotElapsed < SHOT_DURATION) trail.value.push({ x: position.x, progress, at: now })
    trail.value = trail.value.filter((point) => now - point.at < 340)
    if (!impactPlayed && shot.impactFrame !== null && frame >= shot.impactFrame) {
      impactPlayed = true
      playPinImpact(shot.knockedPins.length || 1)
      impactFlash.value = { startedAt: now, progress: shot.impactY, x: shot.impactX }
    }
    if (shotElapsed >= shotEndTime) finishThrow()
  }
  drawLane(now)
  animationFrame = requestAnimationFrame(animate)
}

function onKeydown(event) {
  const angleShortcut = event.shiftKey && (event.code === 'ArrowLeft' || event.code === 'ArrowRight')
  if ((event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) && !angleShortcut) return
  if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
    if (phase.value !== 'ready') return
    event.preventDefault()
    const change = event.code === 'ArrowLeft' ? -0.04 : 0.04
    if (event.shiftKey) angle.value = clamp(angle.value + change, -1, 1)
    else aim.value = clamp(aim.value + change, -1, 1)
  } else if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
    if (phase.value !== 'ready') return
    event.preventDefault()
    spin.value = clamp(spin.value + (event.code === 'ArrowUp' ? 0.04 : -0.04), -1, 1)
  } else if (event.code === 'Space') {
    event.preventDefault()
    launch()
  } else if (event.code === 'Enter' && phase.value === 'result') {
    advance()
  } else if (event.code === 'Enter' && phase.value === 'gameover') {
    restartGame()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  resizeObserver = new ResizeObserver(() => drawLane())
  if (canvas.value) resizeObserver.observe(canvas.value)
  animationFrame = requestAnimationFrame(animate)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  resizeObserver?.disconnect()
  cancelAnimationFrame(animationFrame)
  stopRollSound()
})
</script>

<template>
  <main class="shell">
    <header class="topbar">
      <a class="wordmark" href="#" aria-label="Neon Bowl home">
        <span class="logo-mark">◉</span>
        <span>NEON BOWL</span>
      </a>
      <div class="topbar-right">
        <span class="arcade-tag"><i></i> ARCADE / SINGLE PLAYER</span>
        <button class="sound-button" :aria-pressed="soundEnabled" @click="toggleSound">
          {{ soundEnabled ? 'SOUND ON' : 'SOUND OFF' }}
        </button>
        <button class="restart-button" @click="restartGame">NEW GAME <span>↻</span></button>
      </div>
    </header>

    <section class="scorecard" aria-label="Bowling scorecard">
      <div class="scorecard-label">
        <span class="eyebrow">YOUR GAME</span>
        <strong>10 FRAME SCORECARD</strong>
      </div>
      <div class="frames-strip">
        <div
          v-for="(score, index) in scorecard"
          :key="index"
          class="frame-cell"
          :class="{ active: currentFrame === index && phase !== 'gameover' }"
        >
          <span class="frame-number">{{ String(index + 1).padStart(2, '0') }}</span>
          <div class="frame-marks">
            <span v-for="(mark, markIndex) in score.marks" :key="markIndex">{{ mark }}</span>
          </div>
          <strong>{{ score.cumulative ?? '·' }}</strong>
        </div>
      </div>
      <div class="score-total">
        <span>SCORE</span>
        <strong>{{ totalScore }}</strong>
      </div>
    </section>

    <section class="game-layout">
      <div class="lane-column">
        <div class="game-heading">
          <div>
            <p class="eyebrow">FRAME {{ String(Math.min(currentFrame + 1, 10)).padStart(2, '0') }} <span>·</span> BALL {{ phase === 'result' ? lastRoll.throw : throwNumber }}</p>
            <h1>Make it <span>count.</span></h1>
          </div>
          <div class="game-status" :class="{ rolling: phase === 'rolling' }">
            <i></i>{{ phase === 'rolling' ? 'BALL IN PLAY' : phase === 'gameover' ? 'GAME COMPLETE' : 'LANE READY' }}
          </div>
        </div>

        <div class="lane-frame">
          <canvas ref="canvas" class="lane-canvas" aria-label="Neon bowling lane with ball and pins"></canvas>
          <div class="lane-caption lane-caption-top"><span>PIN DECK</span><b>10</b></div>
          <div class="lane-caption lane-caption-bottom"><span>RELEASE</span><b>{{ phase === 'rolling' ? 'ROLLING' : 'READY' }}</b></div>
          <div v-if="phase === 'result' && ['STRIKE!', 'SPARE!', 'DOUBLE!'].includes(lastRoll.label)" class="lane-banner">
            {{ lastRoll.label }}
          </div>
        </div>

        <div class="lane-footnote">
          <span><b>←</b><b>→</b> POSITION</span>
          <span><b>SHIFT + ← / →</b> ANGLE</span>
          <span><b>↑</b><b>↓</b> SPIN</span>
          <span><b>SPACE</b> ROLL</span>
          <span><b>ENTER</b> CONTINUE</span>
        </div>
        <p class="gamepad-hint">{{ gamepadConnected ? 'GAMEPAD CONNECTED' : 'STANDARD GAMEPAD' }} · D-PAD POSITION · LEFT STICK ANGLE / POWER · RIGHT STICK SPIN · CLICK STICK TO CENTER · A ROLL / CONTINUE</p>
      </div>

      <aside class="control-panel">
        <div class="roll-result" :class="{ celebration: phase === 'result' && ['STRIKE!', 'SPARE!', 'DOUBLE!'].includes(lastRoll.label) }">
          <span class="eyebrow">{{ phase === 'gameover' ? 'FINAL SCORE' : phase === 'result' ? `FRAME ${String(lastRoll.frame).padStart(2, '0')} / BALL ${lastRoll.throw}` : 'UP NEXT' }}</span>
          <h2>{{ phase === 'gameover' ? totalScore : phase === 'result' ? lastRoll.label : 'Your turn.' }}</h2>
          <p v-if="phase === 'result'">{{ lastRoll.pinsDown }} down <span>·</span> {{ lastRoll.pinsStanding }} standing</p>
          <p v-else-if="phase === 'gameover'">That’s a full game. Nice bowling.</p>
          <p v-else>Set your line and send it.</p>
        </div>

        <div class="shot-controls" :class="{ disabled: phase !== 'ready' }">
          <label class="control">
            <span class="control-title">POSITION <b>{{ aim < -0.02 ? 'LEFT' : aim > 0.02 ? 'RIGHT' : 'CENTER' }}</b></span>
            <input v-model.number="aim" type="range" min="-1" max="1" step="0.01" :disabled="phase !== 'ready'" aria-label="Position" />
          </label>
          <label class="control">
            <span class="control-title">ANGLE <b>{{ Math.round(angle * MAX_THROW_ANGLE) }}°</b></span>
            <input v-model.number="angle" type="range" min="-1" max="1" step="0.01" :disabled="phase !== 'ready'" aria-label="Throw angle" />
          </label>
          <label class="control">
            <span class="control-title">POWER <b>{{ Math.round(power * 100) }}%</b></span>
            <input v-model.number="power" type="range" min="0.2" max="1" step="0.01" :disabled="phase !== 'ready'" aria-label="Power" />
          </label>
          <label class="control">
            <span class="control-title">SPIN <b>{{ spin < -0.02 ? 'LEFT' : spin > 0.02 ? 'RIGHT' : 'NONE' }}</b></span>
            <input v-model.number="spin" type="range" min="-1" max="1" step="0.01" :disabled="phase !== 'ready'" aria-label="Spin" />
          </label>
          <label class="control">
            <span class="control-title">BALL WEIGHT <b>{{ weight }} LB</b></span>
            <input v-model.number="weight" type="range" min="6" max="16" step="1" :disabled="phase !== 'ready'" aria-label="Ball weight in pounds" />
          </label>
          <label class="bumper-control">
            <span>BUMPERS {{ bumpers ? 'ON' : 'OFF' }}</span>
            <input v-model="bumpers" type="checkbox" :disabled="phase !== 'ready'" />
          </label>
        </div>

        <div class="rack-status">
          <span>PINS STILL UP</span>
          <strong>{{ phase === 'result' ? lastRoll.pinsStanding : pins.length }}<small> / 10</small></strong>
        </div>

        <button v-if="phase === 'ready'" class="roll-button" @click="launch">
          <span>ROLL BALL</span><b>↗</b>
        </button>
        <button v-else-if="phase === 'rolling'" class="roll-button" disabled>
          <span>ROLLING…</span><b>◌</b>
        </button>
        <button v-else-if="phase === 'result'" class="roll-button" @click="advance">
          <span>{{ lastRoll.transition.gameOver ? 'FINAL SCORE' : lastRoll.transition.frameComplete ? 'NEXT FRAME' : lastRoll.transition.newRack ? 'BONUS BALL' : 'SECOND BALL' }}</span><b>↗</b>
        </button>
        <button v-else class="roll-button" @click="restartGame">
          <span>PLAY AGAIN</span><b>↻</b>
        </button>
        <p class="control-hint">{{ phase === 'ready' ? 'AIM. COMMIT. LET IT FLY.' : phase === 'rolling' ? 'WATCH THE LINE.' : phase === 'gameover' ? 'PERFECT GAME? RUN IT BACK.' : lastRoll.transition.frameComplete ? 'NEXT FRAME AWAITS.' : lastRoll.transition.newRack ? 'BONUS BALL READY.' : 'PICK UP WHAT’S LEFT.' }}</p>
      </aside>
    </section>

    <footer class="footer">
      <span>ONE MORE ROLL.</span>
      <span>NEON BOWL <b>·</b> FREE PLAY</span>
    </footer>
  </main>
</template>
