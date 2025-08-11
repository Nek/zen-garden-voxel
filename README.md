# Zen Garden — voxel ecosystem (top‑down)

Top‑down voxel ecosystem with elevation **-2..2** (0 = ground). Below ground is water with fish.

**Features**
- Save seeds (URL + localStorage) + copy button
- Export PNG (composited with shader water)
- Shader water overlay (WebGL ripple)
- MIDI‑reactive growth (Note‑On / CC), adjustable gain
- No predators

## Run locally
```bash
npm i
npm run dev
```
Open the URL Vite prints (usually http://localhost:5173).

## Build
```bash
npm run build
npm run preview
```
