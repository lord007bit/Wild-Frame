import { clamp, rr, damp } from './util';

export interface AudioState {
  x: number; y: number; z: number; fx: number; fy: number; fz: number;
  wind: number; rain: number; night: number; day: number; water: number; forest: number; cover: number;
}

export class AudioSys {
  ctx!: AudioContext;
  master!: GainNode;
  noise!: AudioBuffer;
  started = false;
  vol = 0.8;
  windG!: GainNode; windF!: BiquadFilterNode; rainG!: GainNode; waterG!: GainNode; cricketG!: GainNode; padG!: GainNode; breezeG!: GainNode;
  nextBird = 2; nextFar = 20; nextInsect = 3;
  pos = { x: 0, y: 0, z: 0 };
  windLvl = 0; rainLvl = 0; waterLvl = 0; cricketLvl = 0;

  init() {
    if (this.started) { this.ctx.resume(); return; }
    const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext;
    this.ctx = new AC();
    const ctx = this.ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = this.vol;
    this.master.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 3;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.7 + b0 * 3; }
    const loop = (nodes: AudioNode[], gain: number) => {
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = 0; s.loopEnd = 3;
      const g = ctx.createGain(); g.gain.value = gain;
      let prev: AudioNode = s;
      for (const n of nodes) { prev.connect(n); prev = n; }
      prev.connect(g); g.connect(this.master);
      s.start(ctx.currentTime, Math.random() * 2);
      return g;
    };
    const bp = (f: number, q: number, type: BiquadFilterType = 'bandpass') => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    this.windF = bp(420, 0.5);
    this.windG = loop([this.windF], 0);
    this.breezeG = loop([bp(1400, 0.4), bp(3000, 0.3, 'lowpass')], 0);
    this.rainG = loop([bp(1400, 0.2, 'highpass'), bp(8000, 0.3, 'lowpass')], 0);
    this.waterG = loop([bp(750, 0.6), bp(1800, 0.2, 'lowpass')], 0);
    // crickets
    this.cricketG = ctx.createGain(); this.cricketG.gain.value = 0; this.cricketG.connect(this.master);
    for (const f of [4300, 4650, 5100]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
      const am = ctx.createGain(); am.gain.value = 0.0;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 28 + Math.random() * 14;
      const lg = ctx.createGain(); lg.gain.value = 0.012;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.6 + Math.random() * 0.8;
      const lg2 = ctx.createGain(); lg2.gain.value = 0.006;
      lfo.connect(lg); lg.connect(am.gain); lfo2.connect(lg2); lg2.connect(am.gain);
      const lp = bp(f, 8);
      o.connect(lp); lp.connect(am); am.connect(this.cricketG);
      o.start(); lfo.start(); lfo2.start();
    }
    // pad
    this.padG = ctx.createGain(); this.padG.gain.value = 0;
    const padF = bp(520, 0.5, 'lowpass');
    padF.connect(this.padG); this.padG.connect(this.master);
    [110, 164.8, 220, 277.2, 329.6].forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sine'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      const g = ctx.createGain(); g.gain.value = 0.2 / (1 + i * 0.4);
      const l = ctx.createOscillator(); l.frequency.value = 0.05 + Math.random() * 0.08; const lg = ctx.createGain(); lg.gain.value = 0.1; l.connect(lg); lg.connect(g.gain);
      o.connect(g); g.connect(padF); o.start(); l.start();
    });
    this.started = true;
  }

  setVolume(v: number) { this.vol = v; if (this.started) this.master.gain.value = v; }

  private panner(x: number, y: number, z: number, ref = 6) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.35; p.maxDistance = 600;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    p.connect(this.master);
    return p;
  }
  private tone(out: AudioNode, t0: number, type: OscillatorType, f: number[][], g: number[][], lp = 0, vib?: [number, number]) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    f.forEach(([t, v], i) => (i ? o.frequency.linearRampToValueAtTime(v, t0 + t) : o.frequency.setValueAtTime(v, t0 + t)));
    const gn = ctx.createGain(); gn.gain.setValueAtTime(0.0001, t0);
    g.forEach(([t, v]) => gn.gain.linearRampToValueAtTime(v, t0 + t));
    let n: AudioNode = o;
    if (lp) { const b = ctx.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = lp; n.connect(b); n = b; }
    n.connect(gn); gn.connect(out);
    let lfo: OscillatorNode | null = null;
    if (vib) { lfo = ctx.createOscillator(); lfo.frequency.value = vib[0]; const lg = ctx.createGain(); lg.gain.value = vib[1]; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t0); }
    const end = t0 + Math.max(f[f.length - 1][0], g[g.length - 1][0]) + 0.05;
    o.start(t0); o.stop(end); lfo?.stop(end);
  }
  private burst(out: AudioNode, t0: number, dur: number, type: BiquadFilterType, f: number, q: number, vol: number, atk = 0.005) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + atk); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(b); b.connect(g); g.connect(out);
    s.start(t0, Math.random() * 2, dur + 0.1);
  }

  footstep(surface: string, vol: number) {
    if (!this.started) return;
    const t = this.ctx.currentTime, o = this.master;
    switch (surface) {
      case 'rock': this.burst(o, t, 0.07, 'bandpass', 1700 + Math.random() * 600, 1.5, 0.32 * vol); this.burst(o, t, 0.1, 'lowpass', 300, 1, 0.3 * vol); break;
      case 'water': this.burst(o, t, 0.35, 'bandpass', 700 + Math.random() * 300, 0.8, 0.45 * vol, 0.02); this.burst(o, t, 0.2, 'highpass', 2500, 0.5, 0.15 * vol); break;
      case 'mud': this.burst(o, t, 0.16, 'lowpass', 380, 1, 0.5 * vol, 0.02); break;
      case 'snow': this.burst(o, t, 0.16, 'bandpass', 2600, 1.2, 0.3 * vol, 0.01); this.burst(o, t, 0.1, 'lowpass', 500, 1, 0.2 * vol); break;
      case 'sand': this.burst(o, t, 0.14, 'bandpass', 1500, 0.5, 0.25 * vol, 0.02); break;
      default: this.burst(o, t, 0.13, 'lowpass', 900 + Math.random() * 300, 0.8, 0.3 * vol, 0.015); this.burst(o, t, 0.2, 'bandpass', 3800, 0.5, 0.06 * vol, 0.03);
    }
  }
  shutter(quiet: number) {
    if (!this.started) return;
    const t = this.ctx.currentTime, o = this.master, v = quiet;
    this.burst(o, t, 0.035, 'bandpass', 2600, 2, 0.55 * v);
    this.burst(o, t, 0.07, 'lowpass', 420, 1, 0.7 * v);
    this.burst(o, t + 0.055, 0.04, 'bandpass', 1900, 2, 0.4 * v);
    this.burst(o, t + 0.07, 0.06, 'lowpass', 300, 1, 0.4 * v);
  }
  click(freq = 900) {
    if (!this.started) return;
    this.tone(this.master, this.ctx.currentTime, 'sine', [[0, freq], [0.06, freq * 0.7]], [[0.005, 0.12], [0.07, 0.0001]]);
  }
  chime() {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    [660, 880, 1320].forEach((f, i) => this.tone(this.master, t + i * 0.09, 'sine', [[0, f], [0.4, f]], [[0.01, 0.12], [0.5, 0.0001]]));
  }
  thunder(delay: number) {
    if (!this.started) return;
    const t = this.ctx.currentTime + delay;
    this.burst(this.master, t, 4.5, 'lowpass', 160 + Math.random() * 100, 0.6, 1.2, 0.3);
    this.burst(this.master, t + 0.4, 3, 'lowpass', 90, 0.6, 0.9, 0.4);
  }
  hurt() {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    this.burst(this.master, t, 0.3, 'lowpass', 220, 1, 0.9, 0.01);
    this.tone(this.master, t, 'sine', [[0, 90], [0.3, 50]], [[0.01, 0.5], [0.3, 0.0001]]);
  }

  /** animal vocalisation, spatialised */
  call(kind: string, x: number, y: number, z: number, vol = 1) {
    if (!this.started) return;
    const t = this.ctx.currentTime + 0.02;
    const p = this.panner(x, y, z, kind === 'songbird' ? 3 : 8);
    const v = vol;
    switch (kind) {
      case 'wolf':
        this.tone(p, t, 'sawtooth', [[0, 330], [0.8, 560], [2.2, 520], [3.8, 380]], [[0.4, 0.18 * v], [2.6, 0.14 * v], [3.9, 0.0001]], 1300, [5.5, 9]);
        this.tone(p, t + 0.05, 'sine', [[0, 330], [0.8, 562], [2.2, 522], [3.8, 382]], [[0.4, 0.2 * v], [3.9, 0.0001]], 0, [5.5, 6]);
        break;
      case 'lion':
        this.tone(p, t, 'sawtooth', [[0, 120], [0.6, 85], [2.4, 55]], [[0.1, 0.45 * v], [1.8, 0.35 * v], [2.6, 0.0001]], 500, [22, 12]);
        this.burst(p, t, 2.4, 'bandpass', 250, 0.8, 0.6 * v, 0.1);
        break;
      case 'elk':
        this.tone(p, t, 'sawtooth', [[0, 380], [0.7, 980], [1.3, 760], [2.2, 520]], [[0.15, 0.2 * v], [1.5, 0.16 * v], [2.4, 0.0001]], 2200, [7, 25]);
        this.tone(p, t, 'sine', [[0, 760], [0.7, 1960], [1.3, 1520], [2.2, 1040]], [[0.15, 0.04 * v], [2.4, 0.0001]]);
        break;
      case 'elephant':
        this.tone(p, t, 'sawtooth', [[0, 260], [0.35, 640], [1.1, 560], [1.8, 330]], [[0.1, 0.4 * v], [1.2, 0.3 * v], [1.9, 0.0001]], 2000, [14, 20]);
        this.burst(p, t, 1.6, 'bandpass', 900, 1, 0.3 * v, 0.05);
        break;
      case 'hippo':
        for (let i = 0; i < 4; i++) this.tone(p, t + i * 0.42, 'sawtooth', [[0, 85], [0.3, 60]], [[0.03, 0.4 * v], [0.35, 0.0001]], 320, [30, 6]);
        break;
      case 'bear':
        this.tone(p, t, 'sawtooth', [[0, 95], [0.5, 65], [1.2, 50]], [[0.05, 0.4 * v], [1.2, 0.0001]], 400, [38, 14]);
        this.burst(p, t, 1.2, 'bandpass', 180, 0.7, 0.5 * v, 0.05);
        break;
      case 'eagle':
        for (let i = 0; i < 4; i++) this.tone(p, t + i * 0.28, 'square', [[0, 3100], [0.12, 2300], [0.24, 2000]], [[0.01, 0.07 * v], [0.24, 0.0001]], 4200, [48, 160]);
        break;
      case 'heron':
        this.tone(p, t, 'sawtooth', [[0, 420], [0.25, 230], [0.5, 200]], [[0.02, 0.3 * v], [0.5, 0.0001]], 1100, [30, 20]);
        this.burst(p, t, 0.5, 'bandpass', 700, 1, 0.3 * v);
        break;
      case 'duck':
        for (let i = 0; i < 3; i++) this.tone(p, t + i * 0.2, 'square', [[0, 560], [0.12, 330]], [[0.01, 0.09 * v], [0.14, 0.0001]], 1500, [60, 40]);
        break;
      case 'zebra':
        for (let i = 0; i < 3; i++) this.tone(p, t + i * 0.28, 'sawtooth', [[0, 520 + i * 40], [0.12, 880], [0.26, 420]], [[0.02, 0.22 * v], [0.26, 0.0001]], 1800, [14, 25]);
        break;
      case 'goat': this.tone(p, t, 'sawtooth', [[0, 420], [0.8, 360]], [[0.05, 0.22 * v], [0.8, 0.0001]], 1500, [32, 40]); break;
      case 'bison': this.tone(p, t, 'sawtooth', [[0, 75], [0.7, 62]], [[0.05, 0.4 * v], [0.8, 0.0001]], 350, [40, 6]); break;
      case 'giraffe': this.tone(p, t, 'sine', [[0, 90], [1.5, 70]], [[0.2, 0.35 * v], [1.5, 0.0001]]); break;
      case 'fox':
        for (let i = 0; i < 2; i++) this.tone(p, t + i * 0.35, 'sawtooth', [[0, 900], [0.18, 1500], [0.3, 1100]], [[0.02, 0.2 * v], [0.3, 0.0001]], 2600);
        break;
      case 'rabbit': this.tone(p, t, 'sine', [[0, 120], [0.1, 60]], [[0.01, 0.5 * v], [0.12, 0.0001]]); break;
      case 'leopard': this.burst(p, t, 0.6, 'bandpass', 400, 1.2, 0.5 * v, 0.03); this.tone(p, t, 'sawtooth', [[0, 200], [0.6, 120]], [[0.05, 0.2 * v], [0.6, 0.0001]], 700, [40, 8]); break;
      default: {
        const base = 2800 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) this.tone(p, t + i * 0.11, 'sine', [[0, base * (0.9 + Math.random() * 0.2)], [0.05, base * (1.1 + Math.random() * 0.3)], [0.09, base * 0.95]], [[0.01, 0.08 * v], [0.09, 0.0001]]);
      }
    }
    setTimeout(() => { try { p.disconnect(); } catch { /* */ } }, 6000);
  }

  update(dt: number, s: AudioState) {
    if (!this.started) return;
    const ctx = this.ctx, L = ctx.listener;
    this.pos = { x: s.x, y: s.y, z: s.z };
    if (L.positionX) {
      L.positionX.value = s.x; L.positionY.value = s.y; L.positionZ.value = s.z;
      L.forwardX.value = s.fx; L.forwardY.value = s.fy; L.forwardZ.value = s.fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(s.x, s.y, s.z); L.setOrientation(s.fx, s.fy, s.fz, 0, 1, 0); }
    const wl = clamp(s.wind / 9) * (1 - 0.5 * s.forest) * (1 - 0.4 * s.cover);
    this.windLvl = damp(this.windLvl, wl, 1, dt);
    this.windG.gain.value = 0.05 + this.windLvl * 0.5 + Math.sin(ctx.currentTime * 0.4) * 0.03 * this.windLvl;
    this.windF.frequency.value = 280 + this.windLvl * 700 + Math.sin(ctx.currentTime * 0.23) * 90;
    this.breezeG.gain.value = (0.01 + this.windLvl * 0.08) * (0.6 + 0.4 * s.forest);
    this.rainLvl = damp(this.rainLvl, s.rain, 1, dt);
    this.rainG.gain.value = this.rainLvl * (0.35 + 0.25 * s.forest) * (1 - 0.4 * s.cover);
    this.waterLvl = damp(this.waterLvl, s.water, 2, dt);
    this.waterG.gain.value = this.waterLvl * 0.55;
    this.cricketLvl = damp(this.cricketLvl, s.night * (1 - s.rain) * 0.9, 0.5, dt);
    this.cricketG.gain.value = this.cricketLvl * 0.6;
    this.padG.gain.value = 0.02 * (0.5 + 0.5 * s.night);

    // birds
    this.nextBird -= dt;
    if (this.nextBird <= 0) {
      const act = s.day * (1 - s.rain) * (0.5 + 0.5 * s.forest);
      this.nextBird = rr(0.8, 3.5) / Math.max(0.15, act + 0.2);
      if (act > 0.15) {
        const a = Math.random() * 6.28, d = rr(10, 70);
        this.call('songbird', s.x + Math.cos(a) * d, s.y + rr(2, 14), s.z + Math.sin(a) * d, rr(0.6, 1.3));
      }
    }
    this.nextFar -= dt;
    if (this.nextFar <= 0) {
      this.nextFar = rr(25, 70);
      const a = Math.random() * 6.28, d = rr(160, 320);
      const px = s.x + Math.cos(a) * d, pz = s.z + Math.sin(a) * d;
      if (s.night > 0.5) this.call(Math.random() < 0.6 ? 'wolf' : 'fox', px, s.y + 5, pz, 1.8);
      else if (s.day > 0.4 && Math.random() < 0.5) this.call(Math.random() < 0.5 ? 'eagle' : 'elk', px, s.y + 20, pz, 1.8);
    }
  }
}
export const audio = new AudioSys();
