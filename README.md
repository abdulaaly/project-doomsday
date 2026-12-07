# Project DOOMSDAY — Open-Source 3D Web Action Game

A non-commercial, open-source browser-based 3D action-arena fan tribute inspired by *Avengers: Doomsday*, built with **Vite + React 19 + TypeScript + Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`) + Rapier3D (`@react-three/rapier`) + Zustand + Howler.js**.

> **Fan-Made Tribute Disclaimer:** This project is a non-commercial, open-source fan tribute created for educational and entertainment purposes only. It is not affiliated with, endorsed by, or connected to Marvel Studios or The Walt Disney Company. All characters and references remain the property of their respective owners.

---

## Features

- **Live 3D Latveria Battleworld Showcase & AAA UI:** Translucent chamfered Latverian HUD overlaid on a live rotating 3D preview of Doctor Doom's Gothic Throne, trailing damage-drain HP bar, octagonal radar minimap, combo counter, and zero-overlap mobile controls (`390x844` + `1280x720`).
- **Continuous Open-World Incursion Map:** Explore the Gothic Latverian Citadel (glowing emerald floor magic circles, stained-glass god-rays, banners, `doom_throne.glb`), Shattered Multiverse Rift, Incursion City Ruins, and Convergence Altar separated by glowing Stitched-Domain borders beneath the Colliding Earths skybox.
- **6 Playable Characters (`1–6` or `Tab` Character Wheel):**
  1. **Thor** — Mixamo-rigged 3D model, Stormbreaker Cleave, Boomerang Throw & Recall, Lightning AoE, Bifrost Slam, Flight
  2. **Captain America** — Vibranium Bash, Shield Ricochet, Aegis Burst, Assemble Shockwave
  3. **Magneto** — Ferrous Lance, Magnetic Pull (lifts & hurls interactive metal crates + disrupts Doom's Mask Resonance), Polarity Field, He Is Extinction, Flight
  4. **Cyclops** — Optic Snap Shot, Continuous Optic Blast (hold `Q`), Ricochet Sweep, Full-Aperture Mega Beam
  5. **Shang-Chi** — Ten Rings Strike, Rings Chain Launch, Whirlwind Guard, Dragon Spiral Shockwave
  6. **Doctor Doom** — Mixamo-rigged 3D model, Latverian Arcane Bolt, Kirby-Crackle Barrage, Arcane Sovereign Shield, Doomsday Singularity, Flight
- **Visceral Combat Feel & Cinematics:** 40ms/65ms hit-stop, pooled floating damage numbers, camera trauma shake, jagged lightning & shield-shatter crystal VFX, interactive throwable metal crates, destructible cover, and 2.3s mission intro cinematic pans (`[Space]` skip).
- **8GB RAM & Mobile Optimization:** Low/High graphics presets, object-pooled VFX & projectiles, instanced terrain props, `ACESFilmicToneMapping` + procedural `<Environment>` IBL, and Free Fire-style mobile touch controls.
- **Zero-404 2-Layer Asset & Audio Pipeline:** Manifest-driven `.glb` loader (`public/assets-manifest.json`) with Mixamo bone animation, automatic `Box3` grounding, stylized articulated rig fallbacks, and layered Web Audio synthesis + Howler.js support.

---

## Controls

### Desktop
- **Move:** `W A S D` / Arrow Keys
- **Camera:** Click canvas for Pointer Lock + Mouse Move
- **Jump / Fly:** `Space` (Double-tap `Space` or `V` to toggle flight on Thor, Magneto, Doctor Doom)
- **Basic Attack:** `Left Click`
- **Block / Dodge:** `Right Click` (Block) / `Shift` (Dodge Dash)
- **Powers:** `Q` (Power 1), `E` (Power 2), `R` (Ultimate)
- **Switch Hero:** `1–6` or `Tab` (Character Wheel)
- **Start Nearby Mission:** `F` (or walk into beacon core)
- **Skip Cinematic / Pause:** `Space` (skip intro) / `Esc` (pause)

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
Drop compressed `.glb` files into `public/models/...` or `.mp3` files into `public/audio/...` and register their paths in `public/assets-manifest.json`. Any unregistered entries automatically use the Layer-1 articulated 3D rigs and Web Audio synthesizer with zero 404 errors.

---

## License

Released under the [MIT License](LICENSE).
