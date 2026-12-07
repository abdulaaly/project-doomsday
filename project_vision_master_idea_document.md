# Project: DOOMSDAY — 3D Open-World Web Action Game (Open Source)

> **Target Launch Window:** Before *Avengers: Doomsday* Theatrical Release (**Dec 16–18, 2026**)  
> **Build Engine:** Google Antigravity (Multi-Agent Swarm + Graph Workflows + Autonomous Goal Loops)  
> **Platform:** 100% Browser-Based 3D Web Game (Zero Download, 1-Click Play, Open Source on GitHub)  
> **Hardware Constraint:** Must build & test smoothly on an **8GB RAM laptop** without crashing.

---

## 1. Core Vision: What We Are Building

Ek viral, open-source **3D Open-World / Action-Arena Web Game** jo *Avengers: Doomsday* ke hype aur official trailer footages par based hoga.  
Jaise log GTA ya Free Fire mein open map par ghoomte hain, missions/challenges lete hain, aur combat karte hain—waise hi is game mein har Marvel fan apne browser mein 1 click karke **Multiverse Incursion Map** mein enter kar sakega, apna favorite character select kar sakega, aur **Doctor Doom** ke khilaaf iconic trailer moments ko khud khel sakega.

### Why Web-Based 3D (Instead of Unreal Engine)?
1. **Viral Factor (Zero Friction):** 5GB–20GB ki `.exe` file koi download nahi karta. Ek **Web URL** (Vercel / GitHub Pages) par log phone ya PC se turant khel sakte hain—yehi cheez internet par blow up hoti hai.
2. **8GB RAM Friendly:** Unreal Engine 5 tumhare 8GB RAM laptop par hang/crash ho jayega. **Three.js / React Three Fiber (WebGL/WebGPU)** lightweight hai, fast compile hota hai, aur Antigravity ke `[/browser](slashCommand;browser)` subagent se live test aur visually verify ho sakta hai.
3. **Open-Source Friendly:** Clean TypeScript/React codebase ko koi bhi GitHub par fork karke naye characters, skins, aur missions add kar sakta hai.

---

## 2. Research Summary: *Avengers: Doomsday* (Dec 2026)

### Confirmed Release Dates
- **UK Cinemas:** December 16, 2026
- **India Cinemas:** December 17, 2026
- **US Cinemas:** December 18, 2026
- **Our Target Launch:** **December 14–15, 2026** (Peak pre-release hype window)

### Confirmed Factions & Playable Roster Strategy
Movie mein 27+ major characters hain. 3–5 din mein high quality maintain karne ke liye hum **Tiered Roster** rakhenge (Phase 1 MVP mein 5–6 iconic playable heroes + Doctor Doom, aur modular architecture taaki baaki characters rapidly add ho sakein):

| Faction | Priority Playable Characters (MVP) | Core Signature Powers |
| :--- | :--- | :--- |
| **Main Villain (Playable / Boss)** | **Doctor Doom** (Victor von Doom) | Green Kirby-Crackle Magic Blasts, Arcane Shield, Doombot Summon, Teleport |
| **The Avengers** | **Thor** | Stormbreaker Throw & Recall, Lightning AoE Strike, Flight |
| **The Avengers** | **Steve Rogers / Sam Wilson** | Vibranium Shield Throw & Block, Super-Soldier Dash / Wing Boost |
| **The X-Men** | **Magneto** | Magnetic Pull/Throw (Metal Debris, Mask Pull Mechanic), Levitation |
| **The X-Men** | **Cyclops** | Continuous Optic Blast Beam, Tactical Roll |
| **Fantastic Four** | **Human Torch / Mister Fantastic** | Fireball Barrage & Flight / Elastic Grapple |
| **Avengers / Shang-Chi** | **Shang-Chi** | Ten Rings Energy Shockwave & Rapid Melee Combos |

---

## 3. Iconic Trailer Scenes → Playable Game Missions

Game mein sirf random fighting nahi hogi, balki **GTA-style Mission Markers** honge jo directly trailer ke hyped scenes ko playable banayenge:

1. **Mission 1 — The Throne Room Clash (Thor & Steve vs. Doom):**
   - Location: *Doom's Castle Throne Room* (green stained-glass lighting, grand staircase).
   - Gameplay: Thor Stormbreaker le kar charge karta hai, Doom apni green magic se attack rokta hai. Player ko dodge, parry, aur combo se Doom ki shield todni hogi.
2. **Mission 2 — "He Is Extinction" (Magneto vs. Doom's Mask):**
   - Location: *Shattered Multiverse Planet*.
   - Gameplay: Magneto ki magnetic pull ability se Doom ke mask aur metal debris ko control karna, jabki Doom apni green magical strands se resist karta hai.
3. **Mission 3 — Sentinel / Doombot Swarm Survival:**
   - Location: *Open-World Incursion City / Ruins*.
   - Gameplay: Free Fire / Wave-Survival style combat jahan Doombots aur Sentinels aate hain aur player ko apni powers + environment use karke survive karna hota hai.
4. **Mission 4 — The Incursion Climax (All Heroes vs. Doom):**
   - Location: *Colliding Earths Skybox* (Aasmaan mein do planets takra rahe hain, debris gir rahi hai).
   - Gameplay: AI-controlled ally heroes ke saath mil kar final boss Doctor Doom ko defeat karna.

---

## 4. Technical Stack (Lightweight, High-Visuals, 8GB RAM Safe)

| Layer | Technology | Why This Choice? |
| :--- | :--- | :--- |
| **Frontend / Framework** | **Vite + React + TypeScript** | Instant hot-reload, low RAM usage, modular code. |
| **3D Engine** | **Three.js + React Three Fiber (`@react-three/fiber`) + `@react-three/drei`** | Industry-standard Web 3D; supports PBR textures, shadows, bloom, post-processing (`@react-three/postprocessing`), and GLB/GLTF models. |
| **Physics & Movement** | **Rapier3D (`@react-three/rapier`)** | Fast WebAssembly physics for GTA/Free Fire style 3rd-person movement, collisions, and projectiles. |
| **3D Models & Animations** | **GLB / GLTF + Mixamo Rigging** | Characters code-blocks se nahi banenge—proper rigged `.glb` 3D models + Mixamo idle/run/attack/fly animations use honge. |
| **AI Asset Pipeline** | **Tripo3D / Meshy.ai / Sketchfab (CC0) / Poly Haven** | Antigravity browser access se free/CC0 3D models, HDRI skyboxes, aur textures fetch ya generate kar sakta hai. |
| **Audio & Voice** | **Web Audio API + Howler.js** | Epic cinematic BGM, lightning/magic/metal SFX, aur dramatic voice-over lines. |
| **State Management** | **Zustand** | Lightweight state for health, energy, active character, missions, and HUD. |
| **Hosting & Open Source** | **GitHub + Vercel** | Instant global deployment, free bandwidth, open-source repo. |

---

## 5. How Google Antigravity Will Build This (Multi-Agent Architecture)

Is project ko hum single prompt se nahi, balki **Antigravity Universal Agent System** ke 4-stage pipeline se build karwayenge:

1. **Stage 1 — Alignment & Blueprint (`[/plan](slashCommand;plan)` + `[/grill-me](slashCommand;grill-me)`):**
   - Antigravity poora folder structure, interfaces, aur asset manifest plan karega.
2. **Stage 2 — Parallel Module Build (`[/swarm](slashCommand;swarm)`):**
   - `@architect`: Core types, Zustand store, aur event bus define karega.
   - `@world-builder`: Open-world Incursion terrain, Doom's Castle, skybox, lighting, aur bloom shaders.
   - `@character-engine`: 3rd-person camera controller, GLB loader, Mixamo animation state machine, aur character switcher.
   - `@combat-vfx`: Powers system (Stormbreaker, Green Magic, Magnetic Pull, Optic Blast), enemy AI (Doombots & Boss Doom).
   - `@ui-audio`: GTA/Free Fire style HUD (minimap, health/power bars, mission tracker, character wheel) + SFX/Voice engine.
   - `@verifier`: TypeScript build, console errors, aur FPS performance audit karega.
3. **Stage 3 — Automated Fix & Visual Verification Loop (`[/run-workflow](slashCommand;run-workflow)` + `[/browser](slashCommand;browser)`):**
   - Graph loop: Build → Run in headless/live browser via `[/browser](slashCommand;browser)` → Capture screenshots & check console/WebGL errors → Fix failures → Repeat until 0 errors and smooth FPS.
4. **Stage 4 — End-to-End Polish (`[/goal](slashCommand;goal)`):**
   - Autonomous goal loop jo tab tak nahi rukega jab tak saare missions playable, models properly rendered, aur Vercel/GitHub deployment ready na ho jaye.

---

## 6. Realistic 4-Day Execution Roadmap (Before Launch)

- **Day 1 (Foundation & World):** Vite + R3F + Rapier setup, Open-World Incursion Map, Doom's Castle landmark, 3rd-person camera, basic GLB character movement.
- **Day 2 (Heroes, Powers & Combat):** 5–6 playable characters with distinct VFX powers, Doombot enemy AI, Boss Doctor Doom AI with magic shield.
- **Day 3 (Iconic Missions, HUD & Audio):** 4 trailer-based missions, GTA-style minimap & mission markers, sound effects, voice lines, cinematic camera intros.
- **Day 4 (Optimization, Polish & Viral Launch):** Low-spec FPS optimization (LOD, compressed GLB/Draco), mobile/desktop controls check via `[/browser](slashCommand;browser)`, GitHub open-source release + Vercel live deploy.

---

## 7. Important Open-Source / Fan-Game Disclaimer

Kyunki yeh ek **non-commercial, open-source fan tribute project** hai:
- Game mein koi monetization, ads, ya paid items nahi honge.
- Start screen aur GitHub README par clear **Fan-Made Tribute Disclaimer** hoga (not affiliated with Marvel Studios / Disney).
- Real movie clips/leaked video files directly repo mein host nahi karenge—unke *scenes ko 3D engine mein recreate* karenge taaki DMCA takedown ka risk minimum rahe.