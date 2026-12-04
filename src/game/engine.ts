import * as THREE from 'three';
import { Terrain, TerrainRenderer, HALF, WL, bakeMapCanvas, Biome, BIOME_NAMES } from './terrain';
import { Atmosphere, WEATHER_LABEL } from './atmosphere';
import { Vegetation, windU } from './vegetation';
import { buildPOIs, POI } from './pois';
import { Animal, spawnAnimals, WorldCtx } from './animals';
import { disposeModels } from './models';
import { PostFX } from './post';
import { audio } from './audio';
import { embedExif } from './exif';
import { aberrationForLens } from './optics';
import { ResolutionGovernor, shouldUpdateAnimal, effectBudget } from './perf';
import {
  BODIES, LENSES, APERTURES, SHUTTERS, ISOS, WB_MODES, CamSettings, minAperture, nearestIdx, evOfCamera, sceneKelvin, effectiveWBK, wbGains, cocPx, dofRange, evaluate, PhotoRecord, Subject, LensDef,
} from './photo';
import { store, hud, HudState, POI_TYPES, saveDb } from './state';
import { clamp, lerp, damp, angDiff, smoothstep } from './util';
import { BEHAVIORS } from './species';

export type UIName = 'none' | 'pause' | 'journal' | 'camp' | 'dead';
export interface Callbacks {
  onProgress: (p: number, msg: string) => void; onUI: (ui: UIName, tab?: string) => void; onPhoto: (p: PhotoRecord, info: { newSp: string[]; newBeh: string[]; xp: number }, burst: number) => void;
}

export let engine: Engine | null = null;

export class Engine {
  canvas: HTMLCanvasElement; renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(74, 1, 0.1, 2500);
  post!: PostFX; terrain = new Terrain(); tr!: TerrainRenderer; atm!: Atmosphere; veg!: Vegetation; pois: POI[] = []; animals: Animal[] = [];
  glowMat!: THREE.MeshStandardMaterial; fires: THREE.Object3D[] = []; fireLight = new THREE.PointLight(0xff9040, 0, 28, 1.6);
  wctx!: WorldCtx; mapCanvas!: HTMLCanvasElement;
  running = false; ui: UIName = 'none'; uiTab = ''; last = 0; fpsAcc = 0; fpsN = 0; fps = 60; hudT = 0; elapsed = 0; frame = 0;
  // Stage 6 — performance scaling: adaptive render resolution governor.
  resGov = new ResolutionGovernor();
  appliedScale = 1;
  keys = new Set<string>();
  // player
  pos = new THREE.Vector3(); yaw = 0; pitch = 0; vel = new THREE.Vector3(); vy = 0; onGround = true; crouch = 0; crouchOn = false; slow = false;
  stamina = 100; health = 100; breath = 100; breathLock = 0; bob = 0; stepAcc = 0; noise = 0; shutterNoise = 0; speedNow = 0; sprinting = false; hurtFx = 0; fade = 0; respawnT = 0;
  // camera gear
  raise = 0; raiseHold = false; raiseToggle = false; s!: CamSettings; focalT = 50; focusDist = 20; afTarget: Animal | null = null; afLocked = false; afHas = false; afScr = { x: 0, y: 0, w: 0, h: 0 };
  holding = false; afName = '';
  shakeT = 0; lastYaw = 0; lastPitch = 0; angVel = new THREE.Vector2(); camAngPx = 0; mouseDX = 0; mouseDY = 0; shotsLeft = 999; lastShot = 0; shootHeld = false;
  burst: { best: any; n: number; t: number } | null = null; pending: any = null; flash = 0; expSm = 1; evErr = 0;
  camModel!: THREE.Group; camModelLens = ''; swayX = 0; swayY = 0; eyeExpSm = 1; hurtT = 0;
  ts = 0; lastBiome = 'Savanna Grassland'; nearWater = 0; forestD = 0; discT = 0; poiT = 0; waterT = 0; prompt: string | null = null; nearCamp: POI | null = null; stealth = 0.5;
  splashes: { m: THREE.Mesh; t: number }[] = []; killCool = 0; watchedT = 0;
  tmpV = new THREE.Vector3(); tmpV2 = new THREE.Vector3(); camDir = new THREE.Vector3(); mapDirty = true;

  constructor(canvas: HTMLCanvasElement, public cb: Callbacks) {
    this.canvas = canvas;
    engine = this;
  }

  get body() { return BODIES.find((b) => b.id === this.s.body)!; }
  get lens(): LensDef { return LENSES.find((l) => l.id === this.s.lens)!; }

  async init() {
    const q = store.save.opts.quality;
    this.s = store.save.cam;
    if (!BODIES.find((b) => b.id === this.s.body)) this.s.body = 'dslr1';
    if (!LENSES.find((l) => l.id === this.s.lens)) this.s.lens = 'kit';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = q > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.post = new PostFX(this.renderer, q === 0 ? 0 : q === 1 ? 2 : 4);
    this.resize();
    window.addEventListener('resize', this.resize);
    this.cb.onProgress(0.02, 'Preparing the reserve');
    await new Promise((r) => setTimeout(r, 30));
    await this.terrain.bake((p, m) => this.cb.onProgress(p, m));
    this.atm = new Atmosphere(this.scene);
    this.atm.shadowsOn = q > 0;
    this.atm.sun.shadow.mapSize.set(q > 1 ? 3072 : 2048, q > 1 ? 3072 : 2048);
    this.atm.createWater(this.terrain);
    this.atm.onThunder = (d) => audio.thunder(d);
    this.tr = new TerrainRenderer(this.scene, this.terrain);
    const pb = buildPOIs(this.terrain, this.scene);
    this.pois = pb.pois; this.glowMat = pb.glow; this.fires = pb.fires;
    this.pois.forEach((p) => (POI_TYPES[p.id] = p.type));
    this.scene.add(this.fireLight);
    this.cb.onProgress(0.62, 'Growing forests');
    await new Promise((r) => setTimeout(r, 10));
    const st = this.pois.find((p) => p.id === 'station')!;
    this.pos.set(st.x + 7, 0, st.z + 14);
    this.pos.y = this.terrain.height(this.pos.x, this.pos.z);
    this.yaw = Math.atan2(-(st.x - this.pos.x), -(st.z - this.pos.z)) + Math.PI * 0.8;
    this.veg = new Vegetation(this.scene, this.terrain, q === 0 ? 0.5 : q === 1 ? 0.8 : 1);
    this.veg.update(this.pos.x, this.pos.z, true);
    this.tr.warm(this.pos.x, this.pos.z);
    this.cb.onProgress(0.78, 'Drawing the map');
    await new Promise((r) => setTimeout(r, 10));
    this.mapCanvas = bakeMapCanvas(this.terrain, 512);
    this.cb.onProgress(0.86, 'Releasing wildlife');
    await new Promise((r) => setTimeout(r, 10));
    this.atm.hour = store.save.hour || 7.2;
    this.atm.dayCount = store.save.day || 1;
    this.wctx = {
      terrain: this.terrain, atm: this.atm, animals: this.animals, scentMult: 1, hour: this.atm.hour,
      player: { pos: new THREE.Vector3(), noise: 0, visible: 1, crouch: 0, sprinting: false, speed: 0 },
      call: (kind, p, v) => audio.call(kind, p.x, p.y + 1, p.z, v),
      fx: (k, p) => this.fx(k, p),
      hurt: (d, from) => this.hurt(d, from),
      event: (t, a) => this.onAnimalEvent(t, a),
    };
    this.animals = spawnAnimals(this.wctx, this.scene, this.pos, q === 0 ? 0.6 : 1);
    this.wctx.animals = this.animals;
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.5, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xdde8ee, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false; this.scene.add(m); this.splashes.push({ m, t: 9 });
    }
    this.buildCameraModel(true);
    this.camera.add(this.camModel);
    this.scene.add(this.camera);
    this.focalT = this.s.focal = clamp(this.s.focal, this.lens.fmin, this.lens.fmax);
    this.cb.onProgress(0.95, 'Calibrating camera');
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('mousemove', this.onMouse);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('contextmenu', this.onCtx);
    this.updateCamera(0.016);
    this.post.render(this.scene, this.camera);
    this.cb.onProgress(1, 'Ready');
  }

  dispose() {
    this.running = false;
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouse);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('wheel', this.onWheel);
    document.removeEventListener('contextmenu', this.onCtx);
    // Release all GPU resources so a fresh Engine (e.g. a new expedition)
    // does not accumulate geometries, textures and render targets in memory.
    this.disposeScene();
    try { this.post?.rt.dispose(); } catch { /* already gone */ }
    try { this.terrain.waterTex?.dispose(); } catch { /* already gone */ }
    disposeModels();
    this.renderer?.dispose();
    if (engine === this) engine = null;
  }

  /** Traverse the owned scene and dispose every geometry and texture. Materials
   *  are intentionally left alone: a few are module-level singletons shared with
   *  future Engine instances, and disposing them would break a subsequent run. */
  private disposeScene() {
    const geos = new Set<THREE.BufferGeometry>();
    const texs = new Set<THREE.Texture>();
    const walk = (obj: THREE.Object3D) => {
      for (const child of obj.children.slice()) {
        const c = child as THREE.Object3D & {
          geometry?: THREE.BufferGeometry;
          material?: THREE.Material | THREE.Material[];
          isMesh?: boolean; isLine?: boolean; isPoints?: boolean; isSprite?: boolean; isInstancedMesh?: boolean;
        };
        if (c.isMesh || c.isLine || c.isPoints || c.isSprite || c.isInstancedMesh) {
          const geo = c.geometry;
          if (geo && !geos.has(geo)) { geos.add(geo); try { geo.dispose(); } catch { /* */ } }
          const mats = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of mats) {
            if (!m) continue;
            for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'envMap', 'lightMap']) {
              const t = (m as any)[key];
              if (t && t.isTexture && !texs.has(t)) { texs.add(t); try { t.dispose(); } catch { /* */ } }
            }
            if ((m as THREE.ShaderMaterial).uniforms) {
              for (const u of Object.values((m as THREE.ShaderMaterial).uniforms)) {
                const v = (u as any)?.value;
                if (v && v.isTexture && !texs.has(v)) { texs.add(v); try { v.dispose(); } catch { /* */ } }
              }
            }
          }
        }
        walk(child);
      }
    };
    walk(this.scene);
    this.scene.clear();
  }

  // ---------------------------------------------------------------- input
  resize = () => {
    const q = store.save.opts.quality;
    const base = Math.min(window.devicePixelRatio || 1, q === 0 ? 1 : q === 1 ? 1.25 : 1.6) * (q === 0 ? 0.8 : 1);
    // Preserve the governor's current adaptive scale across window resizes.
    const pr = base * this.resGov.renderScale;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.post.resize(Math.floor(w * pr), Math.floor(h * pr));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
  /**
   * Stage 6 — apply the adaptive render scale. Computes the effective pixel
   * ratio from the quality tier's base ratio multiplied by the resolution
   * governor's scale, then resizes the renderer and post-processing target.
   * Called when the governor adjusts its scale mid-session.
   */
  private applyRenderScale() {
    const q = store.save.opts.quality;
    const base = Math.min(window.devicePixelRatio || 1, q === 0 ? 1 : q === 1 ? 1.25 : 1.6) * (q === 0 ? 0.8 : 1);
    const pr = base * this.resGov.renderScale;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.post.resize(Math.floor(w * pr), Math.floor(h * pr));
    this.appliedScale = this.resGov.renderScale;
  }
  lock() { try { const p: any = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* */ } }
  setUI(ui: UIName, tab = '') {
    if (this.ui === ui && !tab) return;
    this.ui = ui; this.uiTab = tab;
    if (ui === 'none') { this.lock(); this.last = performance.now(); }
    else if (document.pointerLockElement) document.exitPointerLock();
    this.cb.onUI(ui, tab);
    if (ui !== 'none') { this.keys.clear(); this.raiseHold = false; this.shootHeld = false; store.save.hour = this.atm.hour; store.save.day = this.atm.dayCount; store.persist(true); }
  }
  onLock = () => {
    if (!document.pointerLockElement && this.running && this.ui === 'none') this.setUI('pause');
  };
  onKeyDown = (e: KeyboardEvent) => {
    if (!this.running) return;
    if (e.code === 'Tab') {
      e.preventDefault();
      if (e.repeat) return;
      // Tab toggles the journal from any menu except the forced "dead" overlay.
      if (this.ui === 'dead') return;
      if (this.ui === 'journal') this.setUI('none');
      else this.setUI('journal', 'missions');
      return;
    }
    if (this.ui !== 'none') {
      if (e.code === 'Escape') {
        if (this.ui === 'journal') this.setUI('pause');
        else if (this.ui === 'pause') this.setUI('none');
        else if (this.ui === 'camp') this.setUI('none');
      }
      return;
    }
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    const s = this.s;
    switch (e.code) {
      case 'KeyC': this.crouchOn = !this.crouchOn; break;
      case 'KeyZ': this.slow = !this.slow; break;
      case 'KeyF': this.raiseToggle = !this.raiseToggle; break;
      case 'KeyM': this.setUI('journal', 'map'); break;
      case 'KeyJ': this.setUI('journal', 'guide'); break;
      case 'KeyE': if (this.nearCamp) this.setUI('camp'); break;
      case 'KeyQ': if (this.raise > 0.5) { const i = nearestIdx(SHUTTERS, s.shutter); s.shutter = SHUTTERS[Math.min(SHUTTERS.length - 1, i + 1)]; audio.click(700); } break;
      case 'KeyV': this.cycleLens(); break;
      case 'KeyG': if (this.raise > 0.5) { s.af = !s.af; if (!s.af) s.manualFocus = this.focusDist; audio.click(500); } break;
      case 'KeyB': if (this.raise > 0.5) { s.drive = s.drive === 'single' ? 'burst' : 'single'; audio.click(650); } break;
      case 'KeyN': if (this.raise > 0.5) { s.stab = !s.stab; audio.click(560); } break;
      case 'Digit5': if (this.raise > 0.5) { const i = WB_MODES.findIndex((m) => m.k === s.wb); s.wb = WB_MODES[(i + 1) % WB_MODES.length].k; audio.click(800); } break;
      case 'Digit1': if (this.raise > 0.5) this.stepIso(-1); break;
      case 'Digit2': if (this.raise > 0.5) this.stepIso(1); break;
      case 'Digit3': if (this.raise > 0.5) { s.ev = Math.max(-3, Math.round((s.ev - 1 / 3) * 3) / 3); audio.click(600); } break;
      case 'Digit4': if (this.raise > 0.5) { s.ev = Math.min(3, Math.round((s.ev + 1 / 3) * 3) / 3); audio.click(700); } break;
      case 'KeyR': if (this.raise > 0.5) this.stepAperture(-1); break;
      case 'KeyT': if (this.raise > 0.5) this.stepAperture(1); break;
      case 'Space': if (this.onGround && this.raise < 0.5) { this.vy = 4.6; this.onGround = false; } break;
    }
    if (e.code === 'KeyE' && this.raise > 0.5) { const i = nearestIdx(SHUTTERS, s.shutter); s.shutter = SHUTTERS[Math.max(0, i - 1)]; audio.click(900); }
  };
  onKeyUp = (e: KeyboardEvent) => { this.keys.delete(e.code); };
  onMouse = (e: MouseEvent) => { if (document.pointerLockElement && this.ui === 'none') { this.mouseDX += e.movementX; this.mouseDY += e.movementY; } };
  onMouseDown = (e: MouseEvent) => {
    if (!this.running || this.ui !== 'none') return;
    if (!document.pointerLockElement) { this.lock(); return; }
    if (e.button === 2) this.raiseHold = true;
    if (e.button === 0) { this.shootHeld = true; this.tryShoot(); }
  };
  onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) this.raiseHold = false;
    if (e.button === 0) { this.shootHeld = false; if (this.burst) this.finishBurst(); }
  };
  onCtx = (e: Event) => e.preventDefault();
  onWheel = (e: WheelEvent) => {
    if (this.ui !== 'none' || !this.running) return;
    e.preventDefault();
    if (this.raise > 0.5) {
      const l = this.lens;
      this.focalT = clamp(this.focalT * Math.exp(-e.deltaY * 0.0012), l.fmin, l.fmax);
    }
  };
  stepIso(d: number) {
    const b = this.body, s = this.s;
    const opts = ISOS.filter((i) => i >= b.isoMin && i <= b.isoMax);
    const i = nearestIdx(opts, s.iso);
    s.iso = opts[clamp(i + d, 0, opts.length - 1)]; audio.click(750);
  }
  stepAperture(d: number) {
    const s = this.s, minA = minAperture(this.lens, s.focal);
    const opts = APERTURES.filter((a) => a >= minA - 0.01);
    const i = nearestIdx(opts, s.aperture);
    s.aperture = opts[clamp(i + d, 0, opts.length - 1)]; audio.click(850);
  }
  cycleLens() {
    const owned = LENSES.filter((l) => store.save.owned.lenses.includes(l.id));
    if (owned.length < 2) return;
    const i = owned.findIndex((l) => l.id === this.s.lens);
    this.s.lens = owned[(i + 1) % owned.length].id;
    this.afterGearChange();
    store.toast('info', `Lens: ${this.lens.name}`);
  }
  afterGearChange() {
    const l = this.lens, b = this.body, s = this.s;
    this.focalT = s.focal = clamp(s.focal, l.fmin, l.fmax);
    s.aperture = Math.max(s.aperture, minAperture(l, s.focal));
    s.iso = clamp(s.iso, b.isoMin, b.isoMax);
    this.buildCameraModel(true);
    audio.click(400);
  }

  // ---------------------------------------------------------------- camera model
  buildCameraModel(force = false) {
    const key = this.s.lens + this.s.body;
    if (!force && this.camModelLens === key) return;
    this.camModelLens = key;
    if (!this.camModel) this.camModel = new THREE.Group();
    while (this.camModel.children.length) this.camModel.remove(this.camModel.children[0]);
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.5, metalness: 0.35, emissive: 0x0c0c10 });
    const dark2 = new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.45, metalness: 0.45, emissive: 0x101014 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x9a9aa0, roughness: 0.3, metalness: 0.9 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1c2c, roughness: 0.04, metalness: 1, emissive: 0x050a14 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc02020, roughness: 0.5 });
    const g = this.camModel;
    const bx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
    bx(0.15, 0.1, 0.075, dark, 0, 0, 0); bx(0.14, 0.018, 0.068, dark2, 0, 0.058, 0); bx(0.05, 0.03, 0.05, dark, 0, 0.082, 0.005);
    bx(0.05, 0.11, 0.072, dark2, 0.085, -0.005, 0.0); bx(0.008, 0.006, 0.006, red, 0.06, 0.07, -0.03);
    const l = this.lens;
    const len = 0.07 + l.fmax / 1300, rad = 0.036 + Math.min(0.03, l.fmax / 9000) + (l.apTele < 3 ? 0.012 : 0);
    const cy = (r0: number, r1: number, h: number, z: number, m: THREE.Material) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, 28), m); c.rotation.x = Math.PI / 2; c.position.set(0, 0, z); g.add(c); return c;
    };
    cy(0.034, 0.034, 0.014, -0.044, metal);
    cy(rad, rad, len, -0.05 - len / 2, dark);
    cy(rad * 1.04, rad * 1.04, len * 0.22, -0.05 - len * 0.35, dark2);
    cy(rad * 0.98, rad * 0.98, 0.012, -0.05 - len * 0.7, metal);
    cy(rad * 1.2, rad * 1.1, len * 0.18, -0.05 - len - 0.03, dark);
    cy(rad * 0.9, rad * 0.9, 0.004, -0.05 - len - 0.005, glass);
    g.position.set(0.2, -0.24, -0.38);
  }

  // ---------------------------------------------------------------- game events
  fx(kind: string, p: THREE.Vector3) {
    if (kind !== 'splash') return;
    const sp = this.splashes.find((s) => s.t > 1.2) || this.splashes[0];
    sp.t = 0; sp.m.visible = true;
    sp.m.position.set(p.x, Math.max(this.terrain.surface(p.x, p.z), WL) + 0.05, p.z);
    if (p.distanceTo(this.pos) < 120) audio.footstep('water', 0.9);
  }
  onAnimalEvent(type: string, a: Animal) {
    const d = a.pos.distanceTo(this.pos);
    if (type === 'kill' && d < 150 && this.killCool <= 0) {
      this.killCool = 40; store.save.stats.kills++; store.toast('rare', 'You witnessed a hunt!', `${a.name} was taken. Predator behaviours are worth far more.`, 5000); store.addXp(40);
    } else if (type === 'charge' && d < 40) store.toast('warn', `${a.name} is charging!`, 'Back away or run!', 3500);
    else if (type === 'flee' && a.playerDist < a.sp.flightDist * 1.3 && a.detect > 0.3) store.save.stats.scares++;
  }
  hurt(dmg: number, from: THREE.Vector3) {
    this.health -= dmg; this.hurtFx = 1; store.save.stats.injuries++; audio.hurt();
    const dx = this.pos.x - from.x, dz = this.pos.z - from.z, l = Math.hypot(dx, dz) || 1;
    this.vel.x += (dx / l) * 9; this.vel.z += (dz / l) * 9; this.vy = 3.5; this.onGround = false;
    this.raiseToggle = false; this.raiseHold = false;
    if (this.health <= 0) this.knockout();
  }
  knockout() {
    this.ui = 'dead'; this.cb.onUI('dead'); document.exitPointerLock?.();
    this.respawnT = 3.2;
    const loss = Math.round(store.save.credits * 0.1);
    store.save.credits -= loss;
    store.toast('warn', 'You were badly hurt', `Rangers carried you to camp. -${loss} credits for medical care.`, 6000);
  }
  respawn() {
    const known = this.pois.filter((p) => (p.type === 'camp' || p.type === 'station') && store.save.pois[p.id]);
    let best = known[0] || this.pois[0], bd = 1e9;
    for (const p of known) { const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < bd) { bd = d; best = p; } }
    this.teleport(best.x + 6, best.z + 8);
    this.health = 60; this.stamina = 60;
    this.ui = 'none'; this.cb.onUI('none'); this.lock();
  }
  teleport(x: number, z: number) {
    this.pos.set(x, this.terrain.height(x, z), z); this.vel.set(0, 0, 0); this.vy = 0;
    this.veg.update(x, z, true); this.tr.warm(x, z);
    this.afTarget = null;
  }
  fastTravel(id: string) {
    const p = this.pois.find((q) => q.id === id);
    if (!p) return;
    this.teleport(p.x + 6, p.z + 8);
    this.setUI('none');
  }
  waitUntil(hour: number) {
    let adv = hour - this.atm.hour; if (adv <= 0.1) adv += 24;
    this.atm.setHour(hour % 24);
    this.atm.dayCount = Math.max(this.atm.dayCount, 1);
    for (const a of this.animals) { a.hunger = Math.min(1, a.hunger + adv * 0.04); a.thirst = Math.min(1, a.thirst + adv * 0.04); }
    store.toast('info', 'Time passes…', `It is now ${String(Math.floor(hour) % 24).padStart(2, '0')}:00`);
    this.setUI('none');
  }

  // ---------------------------------------------------------------- main loop
  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    audio.init(); audio.setVolume(store.save.opts.volume);
    this.setUI('none');
    const loop = (now: number) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.fpsAcc += dt; this.fpsN++;
      if (this.fpsAcc > 0.5) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; }
      // Stage 6 — feed the frame time to the adaptive resolution governor and
      // re-apply the render scale when it changes.
      this.resGov.sample(Math.max(dt * 1000, 0.1));
      if (Math.abs(this.resGov.renderScale - this.appliedScale) > 0.001) this.applyRenderScale();
      this.frame++;
      if (this.ui === 'none') this.update(dt);
      else if (this.ui === 'dead') { this.respawnT -= dt; this.fade = clamp(this.fade + dt * 0.8); if (this.respawnT < 0) this.respawn(); }
      if (this.ui !== 'journal') this.render(dt);
      this.hudT -= dt;
      if (this.hudT <= 0) { this.hudT = 0.066; this.pushHud(); }
    };
    requestAnimationFrame(loop);
  }

  update(dt: number) {
    this.elapsed += dt;
    this.killCool -= dt;
    store.save.stats.seconds += dt;
    this.updatePlayer(dt);
    this.updateGear(dt);
    this.updateCamera(dt);
    this.atm.update(dt, this.camera.position, this.forestD, this.terrain.biome(this.pos.x, this.pos.z));
    this.wctx.hour = this.atm.hour;
    this.updateWorld(dt);
    this.updateAnimals(dt);
    this.updateAudio(dt);
    this.fade = Math.max(0, this.fade - dt * 1.2);
    this.hurtFx = Math.max(0, this.hurtFx - dt * 1.4);
    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.health < 100) this.health = Math.min(100, this.health + dt * 1.5);
  }

  surfaceAt(x: number, z: number) {
    const t = this.terrain, d = t.depth(x, z), h = t.height(x, z);
    if (d > 0.05) return 'water';
    const b = t.biome(x, z);
    if (h > 140) return 'snow';
    if (b === Biome.Rock || b === Biome.Alpine) return 'rock';
    if (b === Biome.Wetland) return 'mud';
    if (h < WL + 1.0) return 'sand';
    return 'grass';
  }

  updatePlayer(dt: number) {
    const k = this.keys, t = this.terrain, o = store.save.opts;
    // look
    const fovF = this.camera.fov / 74;
    const sens = 0.0021 * o.sens * (0.35 + 0.65 * fovF);
    this.yaw -= this.mouseDX * sens;
    this.pitch -= this.mouseDY * sens * (o.invertY ? -1 : 1);
    this.mouseDX = 0; this.mouseDY = 0;
    this.pitch = clamp(this.pitch, -1.45, 1.45);
    // movement input
    let fx = 0, fz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) fz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) fz -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
    const moving = fx !== 0 || fz !== 0;
    const raised = this.raise > 0.5;
    const wantSprint = (k.has('ShiftLeft') || k.has('ShiftRight')) && moving && fz > 0 && !raised && !this.crouchOn && this.stamina > 4 && !this.slow;
    this.sprinting = wantSprint;
    const boots = store.has('boots');
    if (this.sprinting) this.stamina = Math.max(0, this.stamina - dt * 17 / (boots ? 1.3 : 1));
    else this.stamina = Math.min(100, this.stamina + dt * (moving ? 7 : 13));
    this.crouch = damp(this.crouch, this.crouchOn ? 1 : 0, 9, dt);
    let speed = 3.4;
    if (this.sprinting) speed = 6.8; else if (this.crouchOn) speed = 1.7; else if (this.slow) speed = 1.5;
    if (raised) speed *= 0.6;
    const depth = t.depth(this.pos.x, this.pos.z);
    if (depth > 0.25) speed *= 1 - clamp(depth / 1.6) * 0.5;
    const sl = t.slope(this.pos.x, this.pos.z);
    speed *= 1 - clamp((sl - 0.35) * 0.6, 0, 0.35);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    let wx = 0, wz = 0;
    if (moving) {
      const l = Math.hypot(fx, fz);
      fx /= l; fz /= l;
      wx = (-sn * fz + cs * fx) * speed; wz = (-cs * fz - sn * fx) * speed;
    }
    this.vel.x = damp(this.vel.x, wx, this.onGround ? 11 : 1.5, dt);
    this.vel.z = damp(this.vel.z, wz, this.onGround ? 11 : 1.5, dt);
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    const ok = (x: number, z: number) => {
      if (Math.abs(x) > HALF - 30 || Math.abs(z) > HALF - 30) return false;
      if (t.depth(x, z) > 1.25) return false;
      const dh = t.height(x, z) - t.height(this.pos.x, this.pos.z);
      const run = Math.hypot(x - this.pos.x, z - this.pos.z) || 1e-3;
      if (dh / run > 1.15 && this.onGround) return false;
      return true;
    };
    if (ok(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (ok(nx, this.pos.z)) this.pos.x = nx;
    else if (ok(this.pos.x, nz)) this.pos.z = nz;
    this.veg.collide(this.pos, 0.35);
    // vertical
    const gh = t.height(this.pos.x, this.pos.z);
    if (!this.onGround || this.pos.y > gh + 0.05) {
      this.vy -= 14 * dt; this.pos.y += this.vy * dt;
      if (this.pos.y <= gh) { this.pos.y = gh; this.vy = 0; this.onGround = true; audio.footstep(this.surfaceAt(this.pos.x, this.pos.z), 0.8); }
    } else this.pos.y = lerp(this.pos.y, gh, 1 - Math.exp(-18 * dt));
    this.speedNow = Math.hypot(this.vel.x, this.vel.z);
    const actual = this.speedNow;
    store.save.stats.distance += actual * dt;
    // bob + steps
    if (actual > 0.4 && this.onGround) {
      this.bob += dt * actual * 1.75 / (1 + this.crouch * 0.2);
      const ph = Math.sin(this.bob * 2);
      if ((ph > 0) !== (this.stepAcc > 0)) {
        const vol = this.sprinting ? 1 : this.crouchOn ? 0.3 : this.slow ? 0.2 : 0.6;
        audio.footstep(this.surfaceAt(this.pos.x, this.pos.z), vol * (boots ? 0.8 : 1));
      }
      this.stepAcc = ph;
    }
    // noise
    let n = 0.02;
    if (actual > 0.4) n = this.sprinting ? 1.0 : this.crouchOn ? 0.2 : this.slow ? 0.12 : 0.5;
    if (depth > 0.2 && actual > 0.4) n = Math.max(n, 0.7);
    if (boots) n *= 0.8;
    this.shutterNoise = Math.max(0, this.shutterNoise - dt * 1.6);
    this.noise = Math.max(n, this.shutterNoise);
    // stealth / visibility
    let vis = 1;
    if (this.crouchOn) vis *= 0.7;
    if (actual < 0.3) vis *= 0.8;
    if (store.has('camo')) vis *= actual < 0.3 || this.crouchOn ? 0.6 : 0.85;
    const bm = t.biome(this.pos.x, this.pos.z);
    if (this.crouchOn && (bm === Biome.Grass || bm === Biome.Wetland)) vis *= 0.85;
    const p = this.wctx.player;
    p.pos.set(this.pos.x, this.pos.y + 1.0, this.pos.z);
    p.noise = this.noise; p.visible = vis; p.crouch = this.crouch; p.sprinting = this.sprinting; p.speed = actual;
    this.wctx.scentMult = store.has('scent') ? 0.4 : 1;
    this.stealth = clamp(1 - (this.noise * 0.6 + vis * 0.4));
    // breath
    const holding = raised && (k.has('ShiftLeft') || k.has('ShiftRight')) && this.breathLock <= 0 && this.breath > 0;
    if (holding) { this.breath = Math.max(0, this.breath - dt * 22); if (this.breath <= 0) this.breathLock = 3; }
    else { this.breath = Math.min(100, this.breath + dt * 30); this.breathLock = Math.max(0, this.breathLock - dt); }
    this.holding = holding;
    this.ts += dt;
    if (this.ts > 0.3) { this.ts = 0; this.lastBiome = BIOME_NAMES[t.biome(this.pos.x, this.pos.z)]; this.forestD = t.forest(this.pos.x, this.pos.z); }
  }

  // ---------------------------------------------------------------- camera gear
  updateGear(dt: number) {
    const s = this.s, l = this.lens, b = this.body;
    const want = this.raiseHold || this.raiseToggle;
    this.raise = damp(this.raise, want ? 1 : 0, want ? 9 : 11, dt);
    if (Math.abs(this.raise - (want ? 1 : 0)) < 0.002) this.raise = want ? 1 : 0;
    if (this.raise > 0.5 && this.keys.has('BracketLeft')) { s.manualFocus = clamp(s.manualFocus * Math.exp(-1.3 * dt), 0.7, 2500); if (!s.af) this.focusDist = s.manualFocus; }
    if (this.raise > 0.5 && this.keys.has('BracketRight')) { s.manualFocus = clamp(s.manualFocus * Math.exp(1.3 * dt), 0.7, 2500); if (!s.af) this.focusDist = s.manualFocus; }
    this.focalT = clamp(this.focalT, l.fmin, l.fmax);
    s.focal = damp(s.focal, this.focalT, 10, dt);
    if (Math.abs(s.focal - this.focalT) < 0.05) s.focal = this.focalT;
    s.aperture = Math.max(s.aperture, minAperture(l, s.focal));
    s.iso = clamp(s.iso, b.isoMin, b.isoMax);
    // autofocus
    this.afHas = false;
    const cam = this.camera;
    if (this.raise > 0.6) {
      cam.getWorldDirection(this.camDir);
      let target: number, name = '';
      if (s.af) {
        let best: Animal | null = null, bs = 1e9;
        for (const a of this.animals) {
          if (!a.inFrame || a.dead) continue;
          const d = a.pos.distanceTo(cam.position);
          if (d > 800) continue;
          const sx = a.scrPos.x * cam.aspect, sy = a.scrPos.y;
          const r = Math.hypot(sx, sy);
          if (r > 0.75) continue;
          const sc = r * (a === this.afTarget ? 0.6 : 1) + d * 0.0003;
          if (sc < bs) { bs = sc; best = a; }
        }
        this.afTarget = best;
        if (best) {
          this.afHas = true; name = best.name;
          target = best.pos.distanceTo(cam.position) - best.height * best.scale * 0.1;
          this.afScr.x = best.scrPos.x; this.afScr.y = best.scrPos.y;
          const dist = target;
          const hs = (best.height * best.scale) / (2 * Math.tan((cam.fov * Math.PI) / 360) * Math.max(dist, 1));
          this.afScr.h = clamp(hs, 0.04, 1.2); this.afScr.w = clamp((best.length * best.scale) / (2 * Math.tan((cam.fov * Math.PI) / 360) * Math.max(dist, 1)) / cam.aspect, 0.04, 1.4);
        } else {
          const d = this.terrain.raycast(cam.position.x, cam.position.y, cam.position.z, this.camDir.x, this.camDir.y, this.camDir.z, 1500);
          target = isFinite(d) ? d : 3000;
          this.afScr.x = 0; this.afScr.y = 0; this.afScr.w = 0.06; this.afScr.h = 0.06;
        }
        this.afName = name;
        const cur = Math.log(this.focusDist), tg = Math.log(clamp(target, 0.8, 3000));
        const rate = b.afSpeed * 1.6 * (this.afHas ? 1 : 0.8) + 0.3;
        const dlt = tg - cur;
        const step = rate * dt * (1 + Math.abs(dlt) * 1.5);
        const nl = Math.abs(dlt) < step ? tg : cur + Math.sign(dlt) * step;
        this.focusDist = Math.exp(nl);
        this.afLocked = Math.abs(dlt) < 0.04;
        s.manualFocus = this.focusDist;
      } else { this.focusDist = s.manualFocus; this.afLocked = true; this.afTarget = null; }
    }
    // burst auto-fire
    if (this.shootHeld && s.drive === 'burst') this.tryShoot();
    if (this.burst && !this.shootHeld && this.ts >= 0 && performance.now() - this.burst.t > 1200) this.finishBurst();
  }

  shakeFactor() {
    const s = this.s, b = this.body;
    let f = 1;
    if (s.stab) f *= 1 - clamp(b.stab + this.lens.stab, 0, 0.93);
    if (this.crouchOn) f *= 0.72;
    if (this.holding) f *= 0.4;
    if (store.has('mono')) f *= 0.6;
    f *= 1 + (1 - this.stamina / 100) * 0.9;
    if (this.speedNow > 0.5) f *= 2.2;
    if (this.breathLock > 0) f *= 1.5;
    return f;
  }

  updateCamera(dt: number) {
    const cam = this.camera, s = this.s, raise = this.raise;
    const crouchY = lerp(1.68, 0.95, this.crouch);
    const bobAmp = this.onGround && this.speedNow > 0.4 ? 0.035 * (this.sprinting ? 1.5 : 1) * (1 - raise * 0.8) * (this.crouchOn ? 0.6 : 1) : 0;
    const by = Math.sin(this.bob * 2) * bobAmp, bx = Math.cos(this.bob) * bobAmp * 0.6;
    const breathe = Math.sin(this.elapsed * 1.7) * 0.004 * (1 + (1 - this.stamina / 100) * 2);
    cam.position.set(this.pos.x, this.pos.y + crouchY + by + breathe, this.pos.z);
    // shake (hand held, scaled by focal length through fov)
    this.shakeT += dt;
    const t = this.shakeT;
    const amp = 0.0042 * this.shakeFactor() * (0.3 + 0.7 * raise);
    const shy = amp * (Math.sin(t * 2.1) + 0.6 * Math.sin(t * 5.3 + 1) + 0.3 * Math.sin(t * 11 + 2));
    const shp = amp * (Math.sin(t * 1.7 + 0.5) + 0.6 * Math.sin(t * 4.7 + 2) + 0.3 * Math.sin(t * 9.3 + 4));
    const yaw = this.yaw + shy, pitch = this.pitch + shp;
    cam.rotation.order = 'YXZ';
    cam.rotation.set(pitch, yaw, -bx * 0.3 + this.hurtFx * Math.sin(this.elapsed * 40) * 0.01);
    // fov
    const camFov = (2 * Math.atan(12 / s.focal) * 180) / Math.PI;
    const baseFov = store.save.opts.fov + (this.sprinting ? 4 : 0);
    const k = smoothstep(0, 1, raise);
    const fov = lerp(baseFov, camFov, k);
    if (Math.abs(fov - cam.fov) > 0.0005) { cam.fov = fov; cam.updateProjectionMatrix(); }
    // angular velocity for motion blur
    if (dt > 0) {
      const dy = angDiff(this.lastYaw, yaw) / dt, dp = (pitch - this.lastPitch) / dt;
      this.angVel.x = lerp(this.angVel.x, dy, 1 - Math.exp(-30 * dt));
      this.angVel.y = lerp(this.angVel.y, dp, 1 - Math.exp(-30 * dt));
    }
    this.lastYaw = yaw; this.lastPitch = pitch;
    // camera model
    const m = this.camModel;
    this.buildCameraModel();
    const e = raise * raise * (3 - 2 * raise);
    this.swayX = damp(this.swayX, -this.angVel.x * 0.012, 8, dt); this.swayY = damp(this.swayY, -this.angVel.y * 0.012, 8, dt);
    const wob = Math.sin(this.bob * 2) * bobAmp * 0.8;
    m.position.set(lerp(0.2, 0.0, e) + this.swayX * (1 - e), lerp(-0.24, -0.03, e) + wob + this.swayY * (1 - e), lerp(-0.38, -0.24, e));
    m.rotation.set(lerp(0.0, 0.02, e), lerp(0.14, 0, e), lerp(0.04, 0, e));
    m.visible = raise < 0.8;
  }

  // ---------------------------------------------------------------- world
  updateWorld(dt: number) {
    const cam = this.camera.position;
    this.tr.update(cam.x, cam.z, 2);
    this.veg.update(cam.x, cam.z);
    windU.uTime.value = this.elapsed; windU.uWind.value.copy(this.atm.windVec); windU.uWindStr.value = clamp(0.35 + this.atm.windSpeed / 5, 0, 2.2); windU.uCam.value.copy(cam);
    // fires & windows
    this.glowMat.emissiveIntensity = this.atm.night * 2.2 * (1 - this.atm.rain * 0.3);
    let nearest: THREE.Object3D | null = null, nd = 1e9;
    const wp = new THREE.Vector3();
    for (const f of this.fires) {
      f.getWorldPosition(wp);
      const d = wp.distanceTo(cam);
      f.scale.set(1 + Math.sin(this.elapsed * 13 + wp.x) * 0.12, 1 + Math.sin(this.elapsed * 17 + wp.z) * 0.25, 1);
      if (d < nd) { nd = d; nearest = f; }
    }
    if (nearest && nd < 120) {
      nearest.getWorldPosition(wp);
      this.fireLight.position.set(wp.x, wp.y + 0.7, wp.z);
      this.fireLight.intensity = (4 + Math.sin(this.elapsed * 21) * 0.7 + Math.sin(this.elapsed * 9) * 0.5) * (0.35 + 0.65 * this.atm.night + 0.2);
    } else this.fireLight.intensity = 0;
    // splashes
    for (const sp of this.splashes) {
      if (sp.t > 1.4) { sp.m.visible = false; continue; }
      sp.t += dt; const k = sp.t / 1.2;
      sp.m.scale.setScalar(1 + k * 4); (sp.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - k));
    }
    // POIs
    this.poiT -= dt;
    this.nearCamp = null;
    let prompt: string | null = null;
    for (const p of this.pois) {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      const g = (p as any).group as THREE.Group | undefined;
      if (g && g.userData.falls) g.userData.falls.offset.y -= dt * 0.9;
      if (this.poiT <= 0 && d < p.radius && Math.abs(this.pos.y - p.y) < 40) store.discoverPOI(p.id, p.name, p.type);
      if ((p.type === 'camp' || p.type === 'station') && d < 9) { this.nearCamp = p; prompt = `[E] Use ${p.name}`; }
    }
    if (this.poiT <= 0) this.poiT = 0.5;
    this.prompt = prompt;
    // water proximity (for ambience)
    this.waterT -= dt;
    if (this.waterT <= 0) {
      this.waterT = 0.4;
      let best = 0;
      for (const r of [5, 14, 28, 45]) for (let a = 0; a < 8; a++) {
        if (this.terrain.depth(this.pos.x + Math.cos(a * 0.785) * r, this.pos.z + Math.sin(a * 0.785) * r) > 0.15) { best = Math.max(best, 1 - r / 55); }
      }
      if (this.terrain.depth(this.pos.x, this.pos.z) > 0.15) best = 1;
      this.nearWater = best;
    }
    // discovery & screen tracking
    this.discT -= dt;
    const cam3 = this.camera;
    cam3.updateMatrixWorld();
    const view = new THREE.Matrix4().multiplyMatrices(cam3.projectionMatrix, cam3.matrixWorldInverse);
    const doDisc = this.discT <= 0;
    if (doDisc) this.discT = 0.3;
    const raised = this.raise > 0.5;
    const seeRange = raised ? 180 + this.s.focal * 1.4 : 150;
    const v = new THREE.Vector3(), lv = new THREE.Vector3();
    for (const a of this.animals) {
      a.inFrame = false;
      if (a.state === 'respawn') continue;
      const dist = a.pos.distanceTo(cam);
      if (dist > 900 || !a.rig.root.visible) { a.scrVel.set(0, 0); continue; }
      v.set(a.pos.x, a.pos.y + a.height * a.scale * 0.55, a.pos.z);
      lv.copy(v).applyMatrix4(cam3.matrixWorldInverse);
      if (lv.z > -0.3) { a.scrVel.set(0, 0); continue; }
      v.applyMatrix4(view);
      const ox = a.scrPos.x, oy = a.scrPos.y;
      a.scrPos.set(v.x, v.y);
      if (dt > 0) {
        const px = ((v.x - ox) * 0.5 * cam3.aspect * this.post.h) / dt, py = (((v.y - oy) * 0.5) * this.post.h) / dt;
        const sv = Math.hypot(px, py) > 6000 ? { x: 0, y: 0 } : { x: px, y: py };
        a.scrVel.x = lerp(a.scrVel.x, sv.x, 1 - Math.exp(-25 * dt)); a.scrVel.y = lerp(a.scrVel.y, sv.y, 1 - Math.exp(-25 * dt));
      }
      if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1) {
        a.inFrame = true;
        if (doDisc && dist < seeRange * (a.sp.kind === 'bird' ? 0.8 : 1) && !a.dead && this.terrain.los(cam.x, cam.y, cam.z, a.pos.x, a.pos.y + a.height * a.scale * 0.6, a.pos.z)) {
          const sz = (a.height * a.scale) / (2 * Math.tan((cam3.fov * Math.PI) / 360) * dist);
          if (sz > 0.035) store.markSeen(a.sp.id, this.lastBiome, a.pos.x, a.pos.z, a.morph, a.behavior);
        }
      }
    }
  }

  updateAnimals(dt: number) {
    const cam = this.camera.position;
    // Stage 6 — skip full AI updates for distant animals. Near wildlife keeps
    // per-frame fidelity; far herds update on a coarser cadence, cutting the
    // per-frame AI cost for the bulk of the population.
    for (const a of this.animals) {
      if (a.dead || a.state === 'respawn') { a.update(dt, this.wctx, cam); continue; }
      const dist = a.pos.distanceTo(cam);
      if (!shouldUpdateAnimal(dist, this.frame)) continue;
      a.update(dt, this.wctx, cam);
    }
  }

  updateAudio(dt: number) {
    const f = this.camera.getWorldDirection(this.tmpV);
    audio.update(dt, {
      x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z, fx: f.x, fy: f.y, fz: f.z,
      wind: this.atm.windSpeed, rain: this.atm.rain, night: this.atm.night, day: this.atm.dayAmt, water: this.nearWater, forest: this.forestD, cover: this.forestD * 0.6,
    });
  }

  // ---------------------------------------------------------------- photography
  subjects(): Subject[] { return this.animals.filter((a) => a.state !== 'respawn' && a.rig.root.visible) as unknown as Subject[]; }

  tryShoot() {
    if (this.raise < 0.92 || this.ui !== 'none') return;
    const now = performance.now();
    const interval = this.s.drive === 'burst' ? 1000 / this.body.fps : 260;
    if (now - this.lastShot < interval) return;
    this.lastShot = now;
    this.cam3Update();
    const s = this.s;
    const ev = this.evaluateNow();
    store.save.stats.shots++;
    const quiet = store.has('quiet') ? 0.2 : 1;
    audio.shutter(quiet);
    this.shutterNoise = Math.max(this.shutterNoise, 0.65 * quiet);
    this.flash = 1;
    if (s.drive === 'burst') {
      if (!this.burst) this.burst = { best: null, n: 0, t: now };
      this.burst.n++; this.burst.t = now;
      if (!this.burst.best || ev.score > this.burst.best.ev.score) { this.pending = { ev, burst: true }; }
    } else this.pending = { ev, burst: false };
  }
  cam3Update() { this.camera.updateMatrixWorld(); }
  evaluateNow() {
    const s = this.s;
    return evaluate({
      cam: this.camera, W: this.post.w, H: this.post.h, s, body: this.body, lens: this.lens, focusDist: this.focusDist, subjects: this.subjects(), terrain: this.terrain, atm: this.atm,
      camVelPx: 0, hour: this.atm.hour, biome: this.lastBiome, weather: WEATHER_LABEL[this.atm.weather],
    });
  }
  finishBurst() {
    const b = this.burst;
    this.burst = null;
    if (!b || !b.best) return;
    this.commitPhoto(b.best.ev, b.best.img, b.n);
  }
  commitPhoto(ev: ReturnType<typeof evaluate>, img: string, burstN: number) {
    const s = this.s;
    const wb = WB_MODES.find((m) => m.k === s.wb)?.label || 'AWB';
    const t = Date.now();
    const exif = { focal: Math.round(s.focal), aperture: s.aperture, shutter: s.shutter, iso: s.iso, ev: s.ev, wb, lens: this.lens.name, body: this.body.name, focus: this.focusDist };
    // Embed the camera settings + in-game GPS as real EXIF into the JPEG so a
    // downloaded photograph carries authentic metadata.
    const embeddedImg = embedExif(img, { body: this.body.name, lens: this.lens.name, focal: exif.focal, aperture: exif.aperture, shutter: exif.shutter, iso: exif.iso, ev: exif.ev, wb, focus: this.focusDist, x: this.pos.x, z: this.pos.z, t, lensFmin: this.lens.fmin, lensFmax: this.lens.fmax, lensApWide: this.lens.apWide, lensApTele: this.lens.apTele });
    const rec: PhotoRecord = {
      id: `p${t.toString(36)}${Math.floor(Math.random() * 1000)}`, t, img: embeddedImg, subjects: ev.results, primary: ev.primary, score: ev.score, grade: ev.grade, value: ev.value, xp: 0,
      breakdown: ev.breakdown, notes: ev.notes, exif,
      biome: this.lastBiome, hour: this.atm.hour, weather: WEATHER_LABEL[this.atm.weather], x: this.pos.x, z: this.pos.z, sold: false, fav: false, label: ev.label, day: this.atm.dayCount, sunY: this.atm.sunY,
    };
    rec.subjects.forEach((r: any) => delete r._parts);
    const info = store.registerPhoto(rec);
    saveDb(rec);
    this.cb.onPhoto(rec, info, burstN);
  }

  // ---------------------------------------------------------------- rendering
  render(dt: number) {
    const u = this.post.mat.uniforms, s = this.s, a = this.atm, raise = this.raise;
    const cam = this.camera;
    const H = this.post.h;
    const scaleH = H / 1080;
    const evCam = evOfCamera(s);
    const evErr = a.evNeeded - evCam + s.ev;
    this.evErr = evErr;
    const camExp = a.properExp * Math.pow(2, evErr);
    const eyeExp = a.eyeExp * (1 + this.flash * 0);
    const k = smoothstep(0.4, 0.95, raise);
    const target = Math.exp(lerp(Math.log(eyeExp), Math.log(clamp(camExp, 0.02, 80)), k));
    this.expSm = damp(this.expSm, target, k > 0.5 ? 14 : 3, dt || 0.016);
    u.uExposure.value = this.expSm * (1 + a.flash * 0.5);
    const sceneK = sceneKelvin(a);
    if (k > 0.01) {
      const g = wbGains(effectiveWBK(s, sceneK), new THREE.Vector3());
      u.uWB.value.set(lerp(1, g.x, k), lerp(1, g.y, k), lerp(1, g.z, k));
    } else u.uWB.value.set(1, 1, 1);
    // Stage 6 — gate the heaviest post-processing effects against the frame
    // budget so DOF/motion blur yield when the GPU is struggling.
    const budget = effectBudget(1000 / Math.max(this.fps, 1));
    const dofOn = raise > 0.85 && this.focusDist > 0 && budget.dof;
    u.uDof.value = dofOn ? 1 : 0;
    u.uFocus.value = this.focusDist;
    u.uCoc.value = cocPx(s.focal, s.aperture, this.focusDist, 1e9) * scaleH;
    u.uCocMax.value = 24 * scaleH;
    const nl = Math.log2(s.iso / 100) * this.body.noise * (1 + Math.max(0, evErr < 0 ? -evErr : 0) * 0.25);
    u.uNoise.value = lerp(0.004, 0.006 + 0.075 * smoothstep(1.2, 7, nl), k);
    u.uVig.value = lerp(0.3, lerp(0.5, 0.18, smoothstep(1.4, 8, s.aperture)), k);
    u.uTime.value = this.elapsed;
    u.uFade.value = this.fade; u.uHurt.value = this.hurtFx; u.uFlash.value = this.flash;
    u.uSat.value = 1.08 + a.fogAmt * -0.1;
    // Lens optical identity (Stage 5): chromatic aberration + barrel
    // distortion driven by focal length and the equipped lens's sharpness.
    const ab = aberrationForLens(this.lens, s.focal);
    u.uCa.value = lerp(ab.ca, 0, 1 - k);
    u.uDistort.value = lerp(ab.distort, 0, 1 - k);
    // motion blur
    const capturing = !!this.pending;
    const fovR = (cam.fov * Math.PI) / 180;
    const pxRad = H / fovR;
    const sh = s.shutter;
    const prev = capturing ? 1 : 0.3;
    let vx = this.angVel.x * pxRad * sh * prev, vy = this.angVel.y * pxRad * sh * prev;
    const lim = (capturing ? 70 : 14) * scaleH;
    const l = Math.hypot(vx, vy);
    if (l > lim) { vx *= lim / l; vy *= lim / l; }
    u.uMb.value = raise > 0.85 && budget.mb ? 1 : 0;
    u.uMbDir.value.set(vx / this.post.w, vy / H);
    // subject blur
    const sub = this.afTarget;
    if (sub && this.afHas && raise > 0.85) {
      let svx = sub.scrVel.x * sh * prev, svy = sub.scrVel.y * sh * prev;
      const sl = Math.hypot(svx, svy);
      if (sl > lim) { svx *= lim / sl; svy *= lim / sl; }
      u.uSubjOn.value = 1;
      u.uSubj.value.set(sub.scrPos.x * 0.5 + 0.5, sub.scrPos.y * 0.5 + 0.5, clamp(this.afScr.h * 0.5, 0.05, 0.6), sub.pos.distanceTo(cam.position));
      u.uSubjVel.value.set(svx / this.post.w, svy / H);
    } else u.uSubjOn.value = 0;
    this.post.render(this.scene, cam);
    if (this.pending) {
      const pend = this.pending; this.pending = null;
      const img = this.grabImage();
      if (pend.burst) { if (!this.burst) this.burst = { best: null, n: 1, t: performance.now() }; this.burst.best = { ev: pend.ev, img }; }
      else this.commitPhoto(pend.ev, img, 0);
    }
  }
  grabImage() {
    const c = document.createElement('canvas');
    const W = Math.min(1280, this.canvas.width), Hh = Math.round((W * this.canvas.height) / this.canvas.width);
    c.width = W; c.height = Hh;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(this.canvas, 0, 0, W, Hh);
    return c.toDataURL('image/jpeg', 0.84);
  }

  // ---------------------------------------------------------------- HUD
  pushHud() {
    const s = this.s, a = this.atm;
    const heading = ((-this.yaw * 180) / Math.PI + 720) % 360;
    const dof = dofRange(s.focal, s.aperture, this.focusDist);
    const wb = WB_MODES.find((m) => m.k === s.wb)?.label || 'AWB';
    const poiList = this.pois.filter((p) => store.save.pois[p.id] || p.known).map((p) => {
      const dx = p.x - this.pos.x, dz = p.z - this.pos.z;
      const ang = (Math.atan2(dx, -dz) * 180) / Math.PI;
      return { id: p.id, name: store.save.pois[p.id] ? p.name : '???', type: p.type, bearing: ((ang + 360) % 360), dist: Math.hypot(dx, dz) };
    });
    const nearPoi = this.pois.find((p) => store.save.pois[p.id] && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 60);
    // Stealth feedback: count animals currently aware of the player (detected
    // or alerted) within perception range, then derive a qualitative label.
    let alerts = 0;
    for (const a of this.animals) {
      if (a.dead) continue;
      const d = a.pos.distanceTo(this.pos);
      if (d > 420) continue;
      if (a.detect > 0.1 || a.alert > 0.35) alerts++;
    }
    let stealthLabel: string;
    if (alerts > 0) stealthLabel = alerts >= 3 ? 'ALERT' : 'SPOTTED';
    else if (this.stealth > 0.7) stealthLabel = 'HIDDEN';
    else if (this.stealth > 0.45) stealthLabel = 'LOW';
    else stealthLabel = 'EXPOSED';
    const st: HudState = {
      raised: this.raise, paused: this.ui !== 'none', fps: this.fps, hour: a.hour, day: a.dayCount, weather: WEATHER_LABEL[a.weather], temp: Math.round(8 + 14 * a.dayAmt - 6 * a.rain - this.pos.y * 0.04),
      heading, x: this.pos.x, z: this.pos.z, biome: this.lastBiome, alt: this.pos.y, stamina: this.stamina, health: this.health, breath: this.breath, crouch: this.crouchOn, sprint: this.sprinting, noise: this.noise,
      cam: {
        focal: Math.round(s.focal), aperture: s.aperture, shutter: s.shutter, iso: s.iso, ev: s.ev, wb, af: s.af, focus: this.focusDist, drive: s.drive, stab: s.stab, lens: this.lens.name, body: this.body.name,
        evErr: this.evErr, shots: store.save.stats.shots, fov: this.camera.fov, dofNear: dof.near, dofFar: dof.far, burst: !!this.burst,
      },
      af: { x: this.afScr.x, y: this.afScr.y, locked: this.afLocked, has: this.afHas && s.af, name: this.afName || '', dist: this.afTarget ? this.afTarget.pos.distanceTo(this.camera.position) : this.focusDist, w: this.afScr.w, h: this.afScr.h },
      prompt: this.prompt, objective: null, nearPoi: nearPoi ? nearPoi.name : null, windDir: (Math.atan2(a.windVec.x, -a.windVec.y) * 180) / Math.PI, windSpeed: a.windSpeed, stealth: this.stealth, stealthLabel, alerts, flash: this.flash, fade: this.fade, hurt: this.hurtFx,
      perfScale: this.resGov.renderScale, perfTier: this.fps >= 55 ? 'HI' : this.fps >= 40 ? 'MED' : this.fps >= 28 ? 'LOW' : 'CRIT',
      poiList, subjects: [],
    };
    hud.set(st);
  }

  /** for the map UI */
  playerHeading() { return -this.yaw; }
}
export { BEHAVIORS };
