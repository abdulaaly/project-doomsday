# Project DOOMSDAY — Open-Source 3D Web Action Game

A non-commercial, open-source browser-based 3D action-arena fan tribute inspired by *Avengers: Doomsday*, built with **Vite + React 19 + TypeScript + Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`) + Rapier3D (`@react-three/rapier`) + Zustand + Howler.js**.

> **Fan-Made Tribute Disclaimer:** This project is a non-commercial, open-source fan tribute created for educational and entertainment purposes only. It is not affiliated with, endorsed by, or connected to Marvel Studios or The Walt Disney Company. All characters and references remain the property of their respective owners.

---

## Features

- **Continuous Open-World Incursion Map:** Explore Doom's Castle, the Shattered Multiverse Rift, Incursion City Ruins, and the Colliding Earths Convergence Altar with zero loading screens.
- **6 Playable Characters (`1–6` or `Tab` Character Wheel):**
  1. **Thor** — Stormbreaker Cleave, Boomerang Throw & Recall, Lightning AoE, Bifrost Slam, Flight
  2. **Captain America** — Vibranium Bash, Shield Ricochet, Aegis Burst, Assemble Shockwave
  3. **Magneto** — Ferrous Lance, Magnetic Pull (disrupts Doom's Mask Resonance), Polarity Field, He Is Extinction, Flight
  4. **Cyclops** — Optic Snap Shot, Continuous Optic Blast (hold `Q`), Ricochet Sweep, Full-Aperture Mega Beam
  5. **Shang-Chi** — Ten Rings Strike, Rings Chain Launch, Whirlwind Guard, Dragon Spiral Shockwave
  6. **Doctor Doom** — Latverian Arcane Bolt, Kirby-Crackle Barrage, Arcane Sovereign Shield, Doomsday Singularity, Flight
- **4 Trailer-Inspired Missions:**
  1. *The Throne Room Clash* (Doom's Castle)
  2. *He Is Extinction* (Shattered Multiverse Rift)
  3. *Sentinel & Doombot Swarm* (Incursion City Ruins)
  4. *The Incursion Climax* (Convergence Altar with AI Allies)
- **8GB RAM & Mobile Optimization:** Low/High graphics presets, object-pooled VFX & projectiles, instanced ruins/debris, single `1024x1024` shadow light, and responsive Free Fire-style touch controls.
- **Zero-404 2-Layer Asset Pipeline:** Immediately playable with stylized articulated 3D rigs and Web Audio procedural SFX/music, with manifest-driven Layer 2 drop-in support in `public/assets-manifest.json`.

---

## Controls

### Desktop
- **Move:** `W A S D` / Arrow Keys
- **Camera:** Click canvas for Pointer Lock + Mouse Move
- **Jump / Fly:** `Space` (Double-tap `Space` to toggle flight on Thor, Magneto, Doctor Doom)
- **Basic Attack:** `Left Click`
- **Block / Dodge:** `Right Click` (Block) / `Shift` (Dodge Dash)
- **Powers:** `Q` (Power 1), `E` (Power 2), `R` (Ultimate)
- **Switch Hero:** `1–6` or `Tab` (Character Wheel)
- **Start Nearby Mission:** `F` (or walk into beacon core)
- **Pause:** `Esc`

### Mobile Touch
- Auto-detected on touch screens (or toggle **Controls: Mobile** on the Main Menu):
  - **Left Thumb:** Virtual movement joystick
  - **Right Screen:** Drag to orbit camera + circular action buttons (`ATK`, `Q`, `E`, `R`, `JUMP`, `FLY`, `DODGE`, `HERO`, `ACT`)

---

## Development & Verification

```bash
npm install
npm run dev        # Start local dev server at http://localhost:5173
npm run typecheck  # TypeScript strict check
npm test           # Vitest unit tests
npm run build      # Production build
```

### Adding Layer-2 `.glb` Models or `.mp3` Audio
Drop compressed Draco `.glb` files into `public/models/...` or `.mp3` files into `public/audio/...` and register their paths in `public/assets-manifest.json`. Any unregistered entries automatically use the Layer-1 articulated 3D rigs and Web Audio synthesizer with zero 404 errors.
