# Bowl-Sequencer

An experimental arcade bowling game that generates drum patterns from gameplay.

Bowl-Sequencer started with a simple question:

> What if discovering a groove felt more like playing an arcade game than programming a sequencer?

Instead of editing notes directly, players bowl.

Every frame generates structured data from the outcome of the game. That data can then be interpreted as rhythms, velocity maps, accents, visual artifacts, or future musical structures.

The bowling game comes first.

The music system exists to reward play.

---

## Current Status

Early prototype.

Run `npm install` and `npm run dev`, then open the local URL printed by Vite.

### Playing

- Set release position, throw angle, power, spin, and ball weight before each roll. Weight is in pounds and affects the ball's mass and collisions.
- Turn bumpers on to bank the ball off the lane edges; with bumpers off, balls can fall into the gutters.
- Use the sliders, or use left/right arrows for position, Shift + left/right for angle, up/down for spin, Space to roll, and Enter to continue. Outside Shift + left/right, shortcuts work when a control is not focused.
- A standard browser gamepad uses the D-pad left/right for position, the left stick for angle and power, the right stick left/right for spin, and the south face button (A on Xbox) to roll or continue. Move the sticks to set a value; releasing them keeps that setting. Click a stick to center its angle or spin.

Ball and pin motion use a gravity-driven 3D rigid-body simulation projected onto the 2D lane. Spin-induced hook is an arcade approximation, not motion sensing or an exact Wii Remote simulation. A pin counts as down if it tips over or moves off its spot; remaining pins are respotted for the next roll.
Pins that count as down burst into glowing pixels at impact; reduced-motion mode keeps the physical pin animation instead.

Current focus:

- Arcade bowling gameplay
- Controller support
- Bowling physics
- Capture of gameplay data
- Drum pattern generation from game outcomes

Future ideas include:

- MIDI output
- Hardware drum machine integration
- Artifact export
- Data paintings
- Alternative interpretation engines

---

## Design Goals

- Fun bowling game first
- Music second
- Lightweight and portable
- Raspberry Pi friendly
- Controller friendly
- Deterministic but surprising

---

## Philosophy

Bowling creates artifacts.

Artifacts create music.

Keep these responsibilities separate.

---

## Inspiration

- Arcade bowling cabinets
- Cosmic bowling
- Tempest
- Frequency
- Amplitude
- Experimental sequencers
- Generative systems

---

## Development Status

Everything is subject to change.

The project is currently exploring the intersection of:

```txt
Arcade Games
Bowling
Procedural Systems
Rhythm Generation
Experimental Instruments
```

---

## Why?

Because discovering a great groove might be more fun than programming one.