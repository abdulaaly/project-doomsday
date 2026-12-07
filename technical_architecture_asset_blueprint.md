# ARCHITECTURE.md — Project DOOMSDAY (3D Open-World Web Action Game)

> **Engine:** Vite + React 19 + TypeScript + Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`) + Rapier3D (`@react-three/rapier`)
> **Target Devices:** Desktop (Keyboard + Mouse) & Mobile (Free Fire / GTA-style Touch Joystick + Action Buttons)
> **Hardware Budget:** Must develop & run smoothly at **45–60 FPS** on an **8GB RAM / Integrated GPU** laptop and mid-range Android/iOS phones.

---

## 1. Repository & Folder Structure

```text
doomsday-web3d/
├── public/
│   ├── models/                 # Compressed .glb (Draco) rigged characters & landmarks
│   │   ├── heroes/             # thor.glb, doom.glb, magneto.glb, cap.glb, cyclops.glb
│   │   ├── enemies/            # doombot.glb, sentinel.glb
│   │   └── world/              # doom_castle.glb, debris.glb
│   ├── textures/               # Low-res (512px–1024px) PBR textures & skybox
│   └── audio/                  # Compressed .mp3/.ogg SFX, BGM, and voice lines
├── src/
│   ├── main.tsx
│   ├── App.tsx                 # Top-level Canvas + HUD + Menu overlay
│   ├── types/
│   │   └── game.ts             # Shared interfaces (Character, Power, Mission, Enemy, Store)
│   ├── store/
│   │   └── useGameStore.ts     # Zustand store (HP, Energy, Active Hero, Mission State, FPS)
│   ├── data/
│   │   ├── characters.ts       # Roster stats, powers, cooldowns, VFX colors
│   │   └── missions.ts         # 4 Trailer-inspired mission definitions & triggers
│   ├── world/
│   │   ├── IncursionWorld.tsx  # Open-world terrain, colliding Earths skybox, lighting
│   │   ├── DoomCastle.tsx      # Throne Room landmark & stained-glass green lighting
│   │   └── MissionMarkers.tsx  # GTA-style glowing mission beacons on the map
│   ├── entities/
│   │   ├── PlayerController.tsx # 3rd-person Rapier physics, camera orbit, character switcher
│   │   ├── CharacterModel.tsx   # GLB + Mixamo animation loader with stylized fallback mesh
│   │   ├── EnemyAI.tsx          # Doombot & Sentinel wave AI (patrol, chase, attack)
│   │   └── BossDoomAI.tsx       # Doctor Doom boss phases (shield, magic blasts, teleport)
│   ├── combat/
│   │   ├── PowerSystem.tsx      # Projectiles, Stormbreaker throw/recall, Magneto pull, Optic Beam
│   │   └── VFXManager.tsx       # Pooled particles, green Kirby-crackle, lightning, screen shake
│   ├── ui/
│   │   ├── HUD.tsx              # Health/Energy bars, Minimap, Mission Objective tracker
│   │   ├── CharacterWheel.tsx   # GTA-style quick character switcher (Tab / UI button)
│   │   ├── MobileControls.tsx   # Virtual Joystick + Power/Jump/Dodge touch buttons
│   │   └── MainMenu.tsx         # Title screen, Graphics quality toggle, Fan-Tribute Disclaimer
│   └── audio/
│       └── SoundManager.ts      # Howler.js wrapper for SFX, BGM, and dramatic voice cues
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 2. 3D Asset Pipeline (Zero-Blocker Strategy)

AI agents ko kabhi bhi missing `.glb` files ki wajah se rukna nahi chahiye. Isliye hum **2-Layer Asset Strategy** use karenge:

1. **Layer 1 — Stylized Procedural Fallback (Day 1 Immediate Playability):**
   - Har character (`CharacterModel.tsx`) sabse pehle check karega ki kya `public/models/heroes/<id>.glb` मौजूद hai.
   - Agar `.glb` abhi nahi hai, toh ek **high-contrast stylized articulated 3D rig** (cape, glowing visor/eyes, weapon mesh, emissive aura) automatically render hoga—taaki physics, combat, VFX, aur missions Day 1 se 100% playable aur testable hon.
2. **Layer 2 — Real Rigged 3D Models (`.glb` + Draco Compression):**
   - **Sources:** Sketchfab (CC0 / Creative Commons), Mixamo (free rigged humanoids + Idle/Run/Jump/Attack/Fly animations), Poly Haven (HDRI skyboxes & ground textures), ya AI 3D generators (Tripo3D / Meshy.ai free tier).
   - **Optimization Rule:** Har `.glb` file `< 3 MB` aur `< 25,000 triangles` honi chahiye, Draco compression enabled ke saath, taaki mobile browser 3 second mein load kar le.

---

## 3. Core Gameplay & Controls Specification

### Desktop Controls
- **Move:** `W A S D` / Arrow Keys
- **Camera:** Mouse Move (Pointer Lock)
- **Jump / Fly Toggle:** `Space` (Double-tap `Space` for Flight on Thor/Magneto/Doom)
- **Basic Attack / Combo:** `Left Click`
- **Block / Dodge Roll:** `Right Click` / `Shift`
- **Signature Power 1:** `Q` (e.g., Stormbreaker Throw / Green Magic Blast / Magnetic Pull)
- **Signature Power 2:** `E` (e.g., Lightning AoE / Arcane Shield / Optic Beam)
- **Ultimate Ability:** `R`
- **Switch Character Wheel:** `Tab` or `1–6`

### Mobile Touch Controls (`MobileControls.tsx`)
- Auto-detected on touch devices (`'ontouchstart' in window`).
- **Left Half:** Floating Virtual Joystick (movement).
- **Right Half:** Touch-drag camera orbit + Free Fire style circular buttons for **Attack, Jump/Fly, Power 1, Power 2, Ultimate, and Switch Hero**.

---

## 4. Performance & 8GB RAM Guardrails

1. **No Heavy Real-Time Shadows Everywhere:** Sirf ek directional sun/incursion light par `1024x1024` shadow map use karo; baaki lights shadow-free ya baked emissive hon.
2. **Object Pooling for VFX & Projectiles:** Combat mein naye Three.js meshes har frame create/destroy mat karo—pre-allocated pools use karo taaki garbage collection lag na aaye.
3. **Graphics Preset Toggle:** Main Menu mein **Low (Mobile / 8GB Laptop)** aur **High (Bloom + Particles)** toggle zaroori hai.
4. **Instanced Meshes:** Ruins, debris, aur Doombot swarms ke liye `InstancedMesh` use karo.

---

## 5. Verification & Quality Gates (For Antigravity `@verifier`)

Har milestone par yeh 4 checks pass hone zaroori hain:
1. `npm run typecheck` (`tsc --noEmit`) — **0 TypeScript errors**.
2. `npm run build` (`vite build`) — **0 bundler errors**, bundle chunk warnings resolved.
3. **Live Browser Check (`[/browser](slashCommand;browser)`):**
   - App `http://localhost:5173` par load ho, **0 console errors**, **0 WebGL context lost errors**.
   - Main Menu → Start Game → Character Switch → Power Cast → Mission Trigger sab visually screenshot se verified hon.
4. **Responsive Viewport Check:** Desktop (`1280x720`) aur Mobile (`390x844`) dono viewports par HUD overlap na ho.