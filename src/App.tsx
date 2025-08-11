
import React, { useEffect, useMemo, useRef, useState } from 'react'

// ---------- Types & constants ----------
const Z_LEVELS = [-2, -1, 0, 1, 2] as const
type ZLevel = typeof Z_LEVELS[number]
type World = { w:number; h:number; elevation:Int8Array; stone:Uint8Array; plant:Float32Array }
type Fish = { x:number; y:number; z:ZLevel; vx:number; vy:number }
const clamp01 = (v:number) => Math.min(1, Math.max(0, v))
const now = () => (performance?.now?.() ?? Date.now()) / 1000

// Seeded PRNG (mulberry32)
function mulberry32(seed: number) {
  let a = seed >>> 0
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Smoothed value noise
function valueNoise2D(width:number, height:number, rng:()=>number, cell=9){
  const gw=Math.max(2,Math.ceil(width/cell)+1), gh=Math.max(2,Math.ceil(height/cell)+1)
  const g:number[][]=Array.from({length:gh},()=>Array.from({length:gw},()=>rng()))
  const data=new Float32Array(width*height)
  const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
  for(let y=0;y<height;y++){
    const gy=y/cell, y0=Math.floor(gy), y1=Math.min(gh-1,y0+1), ty=gy-y0
    for(let x=0;x<width;x++){
      const gx=x/cell, x0=Math.floor(gx), x1=Math.min(gw-1,x0+1), tx=gx-x0
      const v00=g[y0][x0], v10=g[y0][x1], v01=g[y1][x0], v11=g[y1][x1]
      const v0=lerp(v00,v10,tx), v1=lerp(v01,v11,tx)
      data[y*width+x]=lerp(v0,v1,ty)
    }
  }
  return data
}
function generateWorld(w:number,h:number,seed:number):World{
  const rng=mulberry32(seed); const eNoise=valueNoise2D(w,h,rng,9)
  const elevation=new Int8Array(w*h), stone=new Uint8Array(w*h), plant=new Float32Array(w*h)
  for(let i=0;i<w*h;i++){
    const n=eNoise[i]; let e:ZLevel=0 as ZLevel
    if(n<0.25)e=-2; else if(n<0.45)e=-1; else if(n<0.60)e=0; else if(n<0.80)e=1; else e=2
    elevation[i]=e
    const stoneChance=e>=1?0.20:(e===0?0.10:0.03); stone[i]=Math.random()<stoneChance?1:0
    plant[i]=(e>=0 && !stone[i] && Math.random()<0.15)?0.2+Math.random()*0.3:0
  }
  return{w,h,elevation,stone,plant}
}
const NEI4=[[1,0],[-1,0],[0,1],[0,-1]] as const
function stepPlants(world:World,rng:()=>number,gain=1){
  const {w,h,elevation,stone,plant}=world; const next=new Float32Array(plant)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=y*w+x; const elev=elevation[i]; if(elev<0||stone[i]) continue
    const has=plant[i]>0.001
    if(has){
      const base=elev===0?0.035:elev===1?0.028:0.020
      const growth=base*gain
      next[i]=clamp01(plant[i]+growth*plant[i]*(1-plant[i]))
      const [dx,dy]=NEI4[Math.floor(Math.random()*4)]; const nx=x+dx, ny=y+dy
      if(nx>=0&&nx<w&&ny>=0&&ny<h){
        const ni=ny*w+nx
        if(elevation[ni]>=0&&!stone[ni]&&plant[ni]<0.05){
          const chance=0.12*plant[i]*gain; if(Math.random()<chance) next[ni]=Math.max(next[ni],0.15)
        }
      }
    }else{
      let lush=0; for(const[dx,dy] of NEI4){ const nx=x+dx, ny=y+dy; if(nx<0||nx>=w||ny<0||ny>=h) continue; const ni=ny*w+nx; if(plant[ni]>0.6&&elevation[ni]>=0&&!stone[ni]) lush++ }
      if(lush>0 && Math.random()<0.02*gain*lush) next[i]=0.12+0.2*Math.random()
    }
  }
  world.plant=next
}
function initFish(world:World,rng:()=>number):Fish[]{
  const fish:Fish[]=[]; const density=0.006; const target=Math.floor(world.w*world.h*density)
  let placed=0; while(placed<target){ const x=Math.floor(Math.random()*world.w), y=Math.floor(Math.random()*world.h); const i=y*world.w+x; if(world.elevation[i]<0){ fish.push({x:x+Math.random(),y:y+Math.random(),z:(Math.random()<0.55?-1:-2) as ZLevel,vx:(Math.random()-0.5)*0.5,vy:(Math.random()-0.5)*0.5}); placed++ }}
  return fish
}
function stepFish(world:World,fish:Fish[],rng:()=>number,speed=1){
  const {w,h,elevation}=world
  for(const f of fish){
    f.vx+=(Math.random()-0.5)*0.15*speed; f.vy+=(Math.random()-0.5)*0.15*speed; f.vx*=0.92; f.vy*=0.92
    let nx=f.x+f.vx*0.6*speed, ny=f.y+f.vy*0.6*speed
    const ix=Math.floor(Math.min(w-1,Math.max(0,nx))), iy=Math.floor(Math.min(h-1,Math.max(0,ny)))
    const col=elevation[iy*w+ix]; const maxWaterDepth=Math.min(0,col)
    if(maxWaterDepth===0){ nx=Math.min(w-0.001,Math.max(0,f.x)); ny=Math.min(h-0.001,Math.max(0,f.y)); f.vx=(Math.random()-0.5)*0.7; f.vy=(Math.random()-0.5)*0.7 }
    else{ nx=Math.max(0,Math.min(w-0.001,nx)); ny=Math.max(0,Math.min(h-0.001,ny)); if(Math.random()<0.01){ f.z=(maxWaterDepth<=-2 && Math.random()<0.5)?-2:-1 as ZLevel } }
    f.x=nx; f.y=ny
  }
}
function drawWorld(canvas:HTMLCanvasElement, world:World, fish:Fish[], showGrid:boolean){
  const {w,h,elevation,stone,plant}=world
  const ctx=canvas.getContext('2d'); if(!ctx) return
  const DPR=Math.max(1,Math.min(2,window.devicePixelRatio||1))
  const cellSize=Math.floor(Math.max(4,Math.min(canvas.clientWidth/w,canvas.clientHeight/h)))
  const width=cellSize*w, height=cellSize*h
  if(canvas.width!==Math.floor(width*DPR)||canvas.height!==Math.floor(height*DPR)){ canvas.width=Math.floor(width*DPR); canvas.height=Math.floor(height*DPR) }
  ctx.resetTransform(); ctx.scale(DPR,DPR); ctx.clearRect(0,0,width,height)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i=y*w+x; const elev=elevation[i]
    let r=0,g=0,b=0
    if(elev>=0){ if(elev===0){r=124;g=110;b=81;} if(elev===1){r=140;g=126;b=94;} if(elev===2){r=158;g=142;b=108;} }
    else{ if(elev===-1){r=46;g=120;b=196;} if(elev===-2){r=30;g=96;b=168;} }
    ctx.fillStyle=`rgb(${r},${g},${b})`
    const px=x*cellSize, py=y*cellSize; ctx.fillRect(px,py,cellSize,cellSize)
    if(elev>=0){ const p=plant[i]; if(p>0.02){ const s=(0.35+0.55*p)*cellSize; const cx=px+cellSize/2, cy=py+cellSize/2; ctx.beginPath(); ctx.arc(cx,cy,s*0.5,0,Math.PI*2); const shade=elev===0?180:(elev===1?165:150); ctx.fillStyle=`rgb(${Math.max(0,shade-40)}, ${shade+40}, ${Math.max(0,shade-60)})`; ctx.fill() }}
    if(stone[i]&&elev>=0){ const cx=px+cellSize/2, cy=py+cellSize/2; ctx.beginPath(); ctx.ellipse(cx,cy,cellSize*0.35,cellSize*0.28,0,0,Math.PI*2); ctx.fillStyle='#6b7280'; ctx.fill(); ctx.strokeStyle='#4b5563'; ctx.lineWidth=Math.max(1,cellSize*0.06); ctx.stroke() }
    if(showGrid && cellSize>=8){ ctx.strokeStyle='rgba(0,0,0,0.12)'; ctx.lineWidth=1; ctx.strokeRect(px+0.5,py+0.5,cellSize,cellSize) }
  }
  for(const f of fish){ const x=f.x*cellSize, y=f.y*cellSize; const r=Math.max(1.5, cellSize*(f.z===-1?0.12:0.16)); ctx.beginPath(); ctx.arc(x+cellSize * 0.5, y+cellSize * 0.5, r, 0, Math.PI * 2); ctx.fillStyle = f.z === -2 ? 'rgba(240,240,255,0.7)' : 'rgba(255,255,255,0.9)'; ctx.fill() }
}

// --- WebGL water shader overlay ---
function createWaterGL(canvas:HTMLCanvasElement){
  const gl = canvas.getContext('webgl', {premultipliedAlpha:false, alpha:true}) as WebGLRenderingContext | null
  if(!gl) return null
  const vsSrc = `attribute vec2 p; varying vec2 v; void main(){ v = (p+1.0)*0.5; gl_Position = vec4(p,0.0,1.0); }`
  const fsSrc = `precision mediump float; varying vec2 v; uniform sampler2D maskTex; uniform float t; uniform vec2 res; 
    void main(){
      vec2 uv=v; float mask = texture2D(maskTex, uv).r; if(mask<=0.001) discard; // only water
      float wave = sin(uv.y*40.0 + t*2.0) * 0.5 + 0.5;
      float wave2 = cos((uv.x+uv.y)*30.0 - t*1.6) * 0.5 + 0.5;
      float depth = mask; // 0.6 (shallow) .. 1.0 (deep)
      float a = mix(0.20, 0.38, depth) * 0.85;
      vec3 shallow = vec3(0.22,0.55,0.85);
      vec3 deep    = vec3(0.12,0.38,0.72);
      vec3 col = mix(shallow, deep, depth) + 0.05*vec3(wave) + 0.03*vec3(wave2);
      gl_FragColor = vec4(col, a);
    }`
  function compile(type:number, src:string){ const s=gl.createShader(type)!; gl.shaderSource(s,src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s }
  const prog = gl.createProgram()!; gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc)); gl.linkProgram(prog); if(!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link')
  gl.useProgram(prog)
  const pLoc = gl.getAttribLocation(prog, 'p'), tLoc = gl.getUniformLocation(prog, 't'), maskLoc = gl.getUniformLocation(prog, 'maskTex'), resLoc = gl.getUniformLocation(prog, 'res')
  const quad = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(pLoc); gl.vertexAttribPointer(pLoc, 2, gl.FLOAT, false, 0, 0)
  const tex = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.uniform1i(maskLoc, 0)
  function setSize(w:number, h:number){ if(canvas.width!==w||canvas.height!==h){ canvas.width=w; canvas.height=h; gl.viewport(0,0,w,h) } }
  function updateMask(imgData:ImageData){ gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, imgData.width, imgData.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, imgData.data) }
  function render(t:number){ gl.useProgram(prog); gl.uniform1f(tLoc, t); gl.uniform2f(resLoc, canvas.width, canvas.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
  return { gl, setSize, updateMask, render }
}

// --- MIDI helper ---
type MidiState = { enabled:boolean; gain:number; available:boolean; lastMsg?:string }
async function initMIDI(onVelocity:(v:number)=>void):Promise<MidiState>{
  if(!(navigator as any).requestMIDIAccess) return {enabled:false, gain:1, available:false}
  try{
    const access = await (navigator as any).requestMIDIAccess()
    for(const input of access.inputs.values()){
      input.onmidimessage = (e:any)=>{
        const [status, d1, d2] = e.data
        const cmd = status & 0xf0
        if(cmd===0x90 && d2>0){ onVelocity(d2/127) } else if(cmd===0xb0){ onVelocity(d2/127) }
      }
    }
    return {enabled:true, gain:1, available:true}
  }catch{ return {enabled:false, gain:1, available:false} }
}

export default function App(){
  const urlSeed = useMemo(()=>{ const u=new URL(window.location.href); const s=u.searchParams.get('seed'); return s? parseInt(s): undefined }, [])
  const storedSeed = useMemo(()=>{ const s=localStorage.getItem('zen-garden-seed'); return s? parseInt(s): undefined }, [])
  const initialSeed = urlSeed ?? storedSeed ?? Math.floor(Math.random()*1e9)
  const [seed, setSeed] = useState<number>(initialSeed)
  const [w, setW] = useState(48)
  const [h, setH] = useState(32)
  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [showGrid, setShowGrid] = useState(false)
  const [midiEnabled, setMidiEnabled] = useState(false)
  const [midiAvailable, setMidiAvailable] = useState<boolean | null>(null)
  const [midiGain, setMidiGain] = useState(1.0)
  const midiBoostRef = useRef(1.0)
  const lastNoteTimeRef = useRef(0)
  const worldRef = useRef<World>(generateWorld(w, h, seed))
  const fishRef = useRef<Fish[]>([])
  const rngRef = useRef<() => number>(mulberry32(seed))
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const waterCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const waterGLRef = useRef<ReturnType<typeof createWaterGL> | null>(null)
  useEffect(()=>{ const u=new URL(window.location.href); u.searchParams.set('seed', String(seed)); window.history.replaceState({}, '', u.toString()); localStorage.setItem('zen-garden-seed', String(seed)) },[seed])
  useEffect(()=>{ const wld=generateWorld(w,h,seed); worldRef.current=wld; rngRef.current=mulberry32(seed); fishRef.current=initFish(wld, rngRef.current); updateWaterMask() }, [seed,w,h])
  useEffect(()=>{ if(!waterCanvasRef.current) return; const ctx = createWaterGL(waterCanvasRef.current); if(!ctx){ waterGLRef.current = null; return } waterGLRef.current = ctx; updateWaterMask(); }, [])
  function updateWaterMask(){ const world=worldRef.current; const base=canvasRef.current; const water=waterCanvasRef.current; const ctx=waterGLRef.current; if(!world||!base||!water||!ctx) return; const DPR=Math.max(1,Math.min(2, window.devicePixelRatio||1)); const cellSize=Math.floor(Math.max(4,Math.min(base.clientWidth/world.w, base.clientHeight/world.h))); const width=cellSize*world.w, height=cellSize*world.h; ctx.setSize(Math.floor(width*DPR), Math.floor(height*DPR)); const data=new Uint8ClampedArray(world.w*world.h); for(let i=0;i<world.w*world.h;i++){ const e=world.elevation[i]; data[i]= e===-2?255 : (e===-1?153:0) } const imgData = new ImageData(data, world.w, world.h); ctx.updateMask(imgData) }
  useEffect(()=>{ (async()=>{ if(midiEnabled){ const res = await initMIDI((vel)=>{ midiBoostRef.current = 1 + vel * midiGain * 2; lastNoteTimeRef.current = now() }); setMidiAvailable(res.available) } })() }, [midiEnabled, midiGain])
  useEffect(()=>{ let raf=0; const loop=(tms:number)=>{ const t=tms/1000; const world=worldRef.current; const rng=rngRef.current; const elapsed = now() - lastNoteTimeRef.current; const boost = midiEnabled ? (1 + (midiBoostRef.current - 1) * Math.exp(-elapsed / 2)) : 1; if(running){ const steps=Math.max(1, Math.floor(speed*2)); for(let i=0;i<steps;i++){ stepPlants(world, rng, boost); stepFish(world, fishRef.current, rng, speed) } } if(canvasRef.current) drawWorld(canvasRef.current, world, fishRef.current, showGrid); if(waterGLRef.current){ waterGLRef.current.render(t) } raf=requestAnimationFrame(loop) }; raf=requestAnimationFrame(loop); return ()=> cancelAnimationFrame(raf) }, [running, speed, showGrid, midiEnabled])
  function newWorld(){ setSeed(Math.floor(Math.random()*1e9)) }
  function resetSim(){ const wld=generateWorld(w,h,seed); wld.elevation.set(worldRef.current.elevation); wld.stone.set(worldRef.current.stone); wld.plant.fill(0); worldRef.current=wld; fishRef.current=initFish(wld, rngRef.current); updateWaterMask() }
  function stepOnce(){ stepPlants(worldRef.current, rngRef.current); stepFish(worldRef.current, fishRef.current, rngRef.current, speed); if(canvasRef.current) drawWorld(canvasRef.current, worldRef.current, fishRef.current, showGrid) }
  function copySeed(){ navigator.clipboard?.writeText(String(seed)); alert('Seed copied: '+seed) }
  async function exportPNG(){ const base=canvasRef.current; const water=waterCanvasRef.current; if(!base) return; const out=document.createElement('canvas'); out.width=base.width; out.height=base.height; const ctx=out.getContext('2d')!; ctx.drawImage(base,0,0); if(water) ctx.drawImage(water,0,0); const url=out.toDataURL('image/png'); const a=document.createElement('a'); a.href=url; a.download=`zen-garden-${seed}.png`; a.click() }
  useEffect(()=>{ const obs=new ResizeObserver(()=> updateWaterMask()); if(canvasRef.current) obs.observe(canvasRef.current); return ()=> obs.disconnect() }, [])
  return (
    <div className="wrap">
      <header>
        <div>
          <h1>Zen Garden</h1>
          <div className="sub">Top‑down voxel ecosystem (z ∈ [-2..2]) — with shader water, MIDI growth, and PNG export</div>
        </div>
        <div className="buttons">
          <button className="primary" onClick={()=>setRunning(r=>!r)}>{running?'Pause':'Play'}</button>
          <button onClick={stepOnce} title="Step once">Step</button>
          <button onClick={resetSim} title="Reset simulation">Reset</button>
          <button onClick={newWorld} title="New world">New world</button>
          <button onClick={copySeed} title="Copy seed">Copy seed</button>
          <button onClick={exportPNG} title="Export PNG">Export PNG</button>
        </div>
      </header>
      <div className="layout">
        <div className="card" style={{position:'relative'}}>
          <div className="canvas-box" style={{position:'relative'}}>
            <canvas ref={canvasRef} />
            <canvas ref={waterCanvasRef} style={{position:'absolute', inset:0, pointerEvents:'none'}} />
          </div>
        </div>
        <div className="card controls">
          <div className="row"><label>Speed: {speed.toFixed(2)}×</label></div>
          <input type="range" min={0.25} max={3} step={0.05} value={speed} onChange={(e)=>setSpeed(parseFloat(e.target.value))} />
          <div className="row"><label>Show grid</label><input type="checkbox" checked={showGrid} onChange={(e)=>setShowGrid(e.target.checked)} /></div>
          <div className="row">
            <label>World size</label>
            <select value={`${w}x${h}`} onChange={(e)=>{ const [nw,nh]=e.target.value.split('x').map(Number); setW(nw); setH(nh); setTimeout(updateWaterMask,0) }}>
              <option value="36x24">Small (36×24)</option>
              <option value="48x32">Medium (48×32)</option>
              <option value="64x40">Large (64×40)</option>
            </select>
          </div>
          <hr style={{border:'none', borderTop:'1px solid var(--outline)'}} />
          <div style={{fontSize:12, color:'var(--muted)'}}>Seed</div>
          <div className="row">
            <input style={{width:'100%'}} value={seed} onChange={(e)=>{ const v=parseInt(e.target.value||'0'); if(!Number.isNaN(v)) setSeed(v) }} />
          </div>
          <div className="row" style={{fontSize:12, color:'var(--muted)'}}>Persisted to URL & localStorage</div>
          <hr style={{border:'none', borderTop:'1px solid var(--outline)'}} />
          <div className="row"><label>MIDI reactive growth</label><input type="checkbox" checked={midiEnabled} onChange={(e)=>setMidiEnabled(e.target.checked)} /></div>
          <div className="row"><label>Gain: {midiGain.toFixed(2)}×</label></div>
          <input type="range" min={0.5} max={4} step={0.1} value={midiGain} onChange={(e)=>setMidiGain(parseFloat(e.target.value))} />
          <div style={{fontSize:11, color:'var(--muted)'}}>{midiAvailable===false? 'MIDI not available in this browser' : 'Note‑On / CC boosts plant growth briefly'}</div>
          <div>
            <div style={{fontSize:12, color:'var(--muted)', marginBottom:6}}>Rules</div>
            <ul style={{margin:0, paddingLeft:18, color:'var(--muted)', fontSize:12, lineHeight:'18px'}}>
              <li>Elevation -2..2; below 0 is water with fish.</li>
              <li>Plants grow logistically and spread to neighbors unless blocked by stones.</li>
              <li>Fish wander within water columns (−1 shallow, −2 deep). No predators.</li>
            </ul>
          </div>
        </div>
      </div>
      <footer>
        <div>© {new Date().getFullYear()} — Zen Garden</div>
        <div>Vite · React · Canvas + WebGL · Web MIDI</div>
      </footer>
    </div>
  )
}
