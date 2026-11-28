import * as THREE from 'three';
import { Terrain, Biome, HALF, WL } from './terrain';
import { Atmosphere } from './atmosphere';
import { SpeciesDef, SPECIES, SP } from './species';
import { createRig, Rig } from './models';
import { clamp, lerp, angDiff, rr, pick, smoothstep, damp, hash2 } from './util';

export interface PlayerInfo { pos: THREE.Vector3; noise: number; visible: number; crouch: number; sprinting: boolean; speed: number }
export interface WorldCtx {
  terrain: Terrain; atm: Atmosphere; player: PlayerInfo; animals: Animal[]; scentMult: number; hour: number;
  call: (kind: string, pos: THREE.Vector3, vol: number) => void;
  fx: (kind: string, pos: THREE.Vector3) => void;
  hurt: (dmg: number, from: THREE.Vector3) => void;
  event: (type: string, a: Animal, b?: Animal) => void;
}

class Group { members: Animal[] = []; leader!: Animal; }

const STRIDE = 0.35;
const approach = (a: number, b: number, d: number) => (a < b ? Math.min(b, a + d) : Math.max(b, a - d));
const CALM = new Set(['idle', 'graze', 'walk', 'rest', 'sleep', 'drink', 'play', 'call', 'wade', 'preen', 'swim', 'dabble', 'forage', 'perch', 'bathe', 'fish']);
let ID = 1;

export class Animal {
  id = ID++;
  sp: SpeciesDef; male: boolean; young: boolean; morphKind: 'white' | 'black' | 'gold' | null; morph: string | null; name: string;
  rig: Rig; pos = new THREE.Vector3(); heading = Math.random() * 6.28; speed = 0; state = 'idle'; stateT = 0; stateDur = 5;
  behavior = 'idle'; group: Group | null = null; home = new THREE.Vector3(); tgt = new THREE.Vector3(); hasTgt = false; speedWant = 0;
  hunger = Math.random() * 0.6; thirst = Math.random() * 0.5; alert = 0; lastKnown = new THREE.Vector3(); playerDist = 999; playerSeen = false; detect = 0;
  target: Animal | null = null; rival: Animal | null = null; dead = false; deadT = 0; feedT = 0; huntCool = rr(5, 40);
  air = false; alt = 0; altT = 0; vy = 0; thinkT = Math.random() * 0.5; phase = Math.random() * 6; lying = 0; headDown = 0; lookYaw = 0; lookAmt = 0; tailUp = 0;
  flap = 0; bank = 0; scale = 1; height: number; length: number; scrVel = new THREE.Vector2(); scrPos = new THREE.Vector2(); inFrame = false;
  grazeRot: number; submerge = 0; swipe = 0; swipeT = 0; chaseT = 0; hop = 0; needTgt = true; strength = Math.random(); fleeFrom = new THREE.Vector3(); orbit = Math.random() * 6.28;
  respawnT = 0; warnCool = 0; surf = 0; prevY = 0; pitch = 0; roll = 0; callCool = rr(10, 60); restNeed = Math.random() * 0.5; speciesVisible = true; lastFlee = 0; hadAlert = 0;

  constructor(sp: SpeciesDef, male: boolean, young: boolean, morph: 'white' | 'black' | 'gold' | null) {
    this.sp = sp; this.male = male; this.young = young; this.morphKind = morph;
    this.morph = morph && sp.morph ? sp.morph.name : null;
    this.name = this.morph || sp.name;
    this.rig = createRig(sp, male, morph);
    this.scale = (young ? 0.55 : 1) * sp.scale * (0.93 + Math.random() * 0.14);
    this.rig.root.scale.setScalar(this.scale);
    this.height = this.rig.geo.height; this.length = this.rig.geo.length;
    const g = this.rig.geo;
    const N0y = g.head!.p.y;
    if (sp.model.kind === 'quad') {
      const reach = sp.model.neckL + sp.model.headL * 0.7;
      const ratio = clamp((0.2 - N0y) / reach, -1, 1);
      this.grazeRot = clamp(sp.model.neckA - Math.asin(ratio) - 0.1, 0.3, 2.2);
    } else this.grazeRot = 1.0;
    this.rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).frustumCulled = true; });
  }

  get isFlier() { return !!this.sp.flier; }
  get isPred() { return this.sp.prey.length > 0; }

  setState(s: string, dur = 5) { this.state = s; this.stateT = 0; this.stateDur = dur; if (s !== 'flee') this.chaseT = 0; }

  place(x: number, z: number, w: WorldCtx) {
    this.pos.set(x, w.terrain.height(x, z), z);
    this.home.copy(this.pos);
    this.prevY = this.pos.y;
    if (this.sp.id === 'eagle') { this.air = true; this.alt = rr(60, 110); this.altT = this.alt; this.setState('soar', 60); this.speed = 14; }
    if (this.sp.id === 'duck' || this.sp.id === 'hippo') { this.pos.y = Math.max(this.pos.y, WL); }
  }

  // ------------------------------------------------------------------ helpers
  activity(w: WorldCtx) {
    const h = w.hour, a = w.atm, rain = a.rain;
    let v: number;
    const day = a.dayAmt;
    switch (this.sp.activity) {
      case 'nocturnal': v = 0.2 + 0.8 * (1 - day); break;
      case 'crepuscular': {
        const dawn = Math.exp(-Math.pow((h - 6.5) / 2.2, 2)), dusk = Math.exp(-Math.pow((h - 18.5) / 2.4, 2));
        v = 0.38 + 0.62 * Math.max(dawn, dusk) + (day > 0.5 ? 0.1 : 0);
        break;
      }
      default: v = 0.12 + 0.88 * day * (h > 12 && h < 15.5 ? 0.82 : 1);
    }
    return clamp(v * (1 - 0.35 * rain));
  }
  blocked(x: number, z: number, w: WorldCtx) {
    if (Math.abs(x) > HALF - 45 || Math.abs(z) > HALF - 45) return true;
    const t = w.terrain, sp = this.sp;
    if (this.air) return false;
    const d = t.depth(x, z);
    if (sp.id === 'duck') return d < 0.45;
    if (!sp.swimmer) {
      const maxD = sp.id === 'elephant' ? 1.3 : sp.semi ? 1.0 : 0.55;
      if (d > maxD) return true;
    }
    return t.slope(x, z) > sp.maxSlope * (sp.id === 'hippo' ? 1 : 1);
  }
  suitable(x: number, z: number, w: WorldCtx) {
    const t = w.terrain, sp = this.sp;
    if (Math.abs(x) > HALF - 60 || Math.abs(z) > HALF - 60) return false;
    if (sp.id === 'duck') return t.depth(x, z) > 0.8;
    if (sp.id === 'hippo') return t.depth(x, z) > 0.2 || (t.depth(x, z) <= 0 && t.height(x, z) < WL + 3);
    const b = t.biome(x, z);
    if (b === Biome.Water) return !!sp.semi && t.depth(x, z) < 0.6;
    if (this.isPred && !sp.climber) return t.slope(x, z) < sp.maxSlope;
    if (sp.habitats.includes(b)) return t.slope(x, z) < sp.maxSlope;
    return Math.random() < 0.08 && t.slope(x, z) < sp.maxSlope * 0.6;
  }
  pickWander(w: WorldCtx, min = 15, max = 70, nearHome = true) {
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.28, d = rr(min, max);
      let x = this.pos.x + Math.sin(a) * d, z = this.pos.z + Math.cos(a) * d;
      if (nearHome && Math.hypot(x - this.home.x, z - this.home.z) > this.sp.homeR) { x = lerp(x, this.home.x, 0.6); z = lerp(z, this.home.z, 0.6); }
      if (this.suitable(x, z, w)) { this.tgt.set(x, 0, z); this.hasTgt = true; this.needTgt = false; return true; }
    }
    this.tgt.set(this.home.x, 0, this.home.z); this.hasTgt = true; this.needTgt = false; return false;
  }
  nearestWater(w: WorldCtx, maxD = 400, deep = false) {
    const list = deep ? w.terrain.deepPts : w.terrain.shorePts;
    let best: THREE.Vector2 | null = null, bd = maxD * maxD;
    for (const p of list) {
      const d = (p.x - this.pos.x) ** 2 + (p.y - this.pos.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  fleeFromPoint(p: THREE.Vector3, w: WorldCtx, dist = 130, silent = false) {
    let a = Math.atan2(this.pos.x - p.x, this.pos.z - p.z) + rr(-0.5, 0.5);
    for (let k = 0; k < 8; k++) {
      const x = this.pos.x + Math.sin(a) * dist, z = this.pos.z + Math.cos(a) * dist;
      if (this.suitable(x, z, w) || this.air) { this.tgt.set(x, 0, z); this.hasTgt = true; break; }
      a += k % 2 ? 0.7 * (k + 1) / 2 : -0.7 * (k + 1) / 2;
      if (k === 7) { this.tgt.set(x, 0, z); this.hasTgt = true; }
    }
    this.fleeFrom.copy(p);
    if (silent) { this.needTgt = false; return; }
    this.setState('flee', rr(7, 13));
    if (this.isFlier && !this.air && this.sp.id !== 'rabbit') this.takeoff(rr(14, 35));
    w.event('flee', this);
    if (this.group) for (const m of this.group.members) {
      if (m !== this && !m.dead && CALM.has(m.state) && m.pos.distanceTo(this.pos) < 90) { m.alert = Math.max(m.alert, 0.6); m.lastKnown.copy(p); if (Math.random() < 0.85) m.fleeFromPoint(p, w, dist); }
    }
  }
  takeoff(altT: number) { if (!this.sp.flier) return; this.air = true; this.altT = altT; this.speed = Math.max(this.speed, 3); }
  alertTo(p: THREE.Vector3, dur = rr(3, 6)) {
    if (this.air) return;
    this.lastKnown.copy(p); this.setState('alert', dur); this.speed = 0;
    if (this.group) for (const m of this.group.members) if (m !== this && !m.dead && CALM.has(m.state) && m.pos.distanceTo(this.pos) < 80 && Math.random() < 0.7) { m.lastKnown.copy(p); m.alert = Math.max(m.alert, 0.4); m.setState('alert', dur + rr(0, 2)); m.speed = 0; }
  }
  die(w: WorldCtx) { this.dead = true; this.deadT = 0; this.speed = 0; this.setState('dead', 9999); w.event('kill', this); }

  // ------------------------------------------------------------------ perception
  perceive(dt: number, w: WorldCtx) {
    const p = w.player, sp = this.sp, a = w.atm;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    this.playerDist = d;
    if (d > 420) { this.alert = Math.max(0, this.alert - dt * 0.3); this.detect = 0; return; }
    const nightF = this.sp.activity === 'nocturnal' ? 1 : lerp(0.5, 1, a.dayAmt);
    let sight = sp.sight * nightF * (1 - 0.5 * a.fogAmt - 0.2 * a.rain) * p.visible;
    if (this.state === 'sleep' || this.state === 'rest') sight *= 0.6;
    const ang = angDiff(this.heading, Math.atan2(dx, dz));
    let seen = 0;
    if (Math.abs(ang) < sp.fov / 2 && d < sight && w.terrain.los(this.pos.x, this.pos.y + this.height * 0.8, this.pos.z, p.pos.x, p.pos.y, p.pos.z)) seen = 1 - d / sight;
    const losAtt = d < 40 ? 1 : 0.7;
    const hear = p.noise * sp.hear * (1 - 0.4 * a.rain) * losAtt * (this.state === 'sleep' ? 0.5 : 1);
    const heard = d < hear ? 1 - d / hear : 0;
    let smell = 0;
    if (sp.smell > 0 && d > 0.1) {
      const down = (a.windVec.x * (-dx) + a.windVec.y * (-dz)) / d; // animal in direction wind blows from player
      const range = sp.smell * (0.3 + a.windSpeed / 6) * w.scentMult * clamp(down * 1.6, 0, 1);
      if (d < range) smell = 1 - d / range;
    }
    this.detect = Math.max(seen, heard * 0.9, smell * 0.8);
    this.playerSeen = seen > 0;
    if (this.detect > 0.05) {
      this.alert = Math.min(1.2, this.alert + this.detect * dt * (0.7 + sp.skittish * 1.8));
      if (this.detect > 0.2) this.lastKnown.copy(p.pos);
    } else this.alert = Math.max(0, this.alert - dt * 0.12);
  }

  // ------------------------------------------------------------------ brain
  think(w: WorldCtx) {
    const sp = this.sp, p = w.player, T = this.stateT;
    this.perceive(0.3, w);
    this.hunger = Math.min(1.2, this.hunger + 0.3 / (sp.diet === 'carnivore' ? 420 : 900));
    this.thirst = Math.min(1, this.thirst + 0.3 / 700);
    this.restNeed = Math.min(1, this.restNeed + 0.3 / 1100);
    this.huntCool -= 0.3; this.warnCool -= 0.3; this.callCool -= 0.3;
    const d = this.playerDist;
    const flightD = sp.flightDist * (p.crouch > 0.5 ? 0.8 : 1) * (p.sprinting ? 1.25 : 1);
    const act = this.activity(w);

    if (this.state === 'dead') return;
    // fear of predators
    if (sp.fear.length && this.state !== 'flee') {
      for (const o of w.animals) {
        if (o.dead || !sp.fear.includes(o.sp.id)) continue;
        const dd = o.pos.distanceTo(this.pos);
        const hunting = o.state === 'chase' || o.state === 'stalk' || o.state === 'dive';
        const lazy = o.state === 'rest' || o.state === 'sleep' || o.state === 'feed';
        if (hunting ? dd < sp.sight * 0.7 : dd < (lazy ? 8 : 22)) { this.fleeFromPoint(o.pos, w, 140); return; }
      }
    }
    // player reactions
    const dangerous = sp.danger >= 0.5;
    if (dangerous) {
      const warnD = 10 + sp.danger * 16;
      if (this.state === 'charge') { /* handled in step */ }
      else if (this.state === 'warn') {
        if (d > warnD * 1.5) { this.setState('idle', 3); this.warnCool = 12; }
        else if (d < warnD * 0.5 && this.warnCool < 0) { this.setState('charge', 4); w.event('charge', this); }
      } else if (this.state !== 'flee' && d < warnD && (this.alert > 0.35 || this.playerSeen) && this.warnCool < 0 && sp.id !== 'hippo' || (sp.id === 'hippo' && d < 14 && this.alert > 0.3 && this.warnCool < 0 && this.state !== 'charge' && this.state !== 'warn')) {
        this.setState('warn', rr(5, 9)); this.speed = 0; this.lastKnown.copy(p.pos);
        w.call(sp.call, this.pos, 1.1);
        return;
      }
      if (this.state === 'warn' || this.state === 'charge') return;
    }
    if (this.state !== 'flee' && !dangerous) {
      const skit = sp.skittish;
      if ((this.alert > 0.95 && skit > 0.25) || (this.playerSeen && d < flightD * (0.7 + skit * 0.4) && skit > 0.2)) { this.fleeFromPoint(p.pos, w, 120 + sp.flightDist); return; }
      if (this.alert > 0.35 && this.state !== 'alert' && (skit > 0.25 || sp.id === 'wolf')) {
        // curious predators investigate rather than freeze
        if (this.isPred && skit < 0.55 && d > flightD * 1.3 && Math.random() < 0.5) { this.tgt.copy(this.lastKnown); this.hasTgt = true; this.setState('investigate', rr(8, 14)); return; }
        this.alertTo(this.lastKnown); return;
      }
    }

    switch (this.state) {
      case 'flee':
        this.chaseT += 0.3;
        if (T > this.stateDur || (d > flightD * 3 && this.fleeFrom.distanceTo(this.pos) > 90)) {
          this.hasTgt = false; this.speedWant = 0;
          if (this.isFlier && this.air && sp.id !== 'eagle') { this.setState('fly', rr(10, 20)); this.pickFlyTarget(w); } else this.setState('alert', rr(3, 5));
          this.alertTo(this.fleeFrom, 4);
        } else if (this.needTgt) this.fleeFromPoint(this.fleeFrom, w, 120, true);
        return;
      case 'alert':
        if (T > this.stateDur) { if (this.alert > 0.5 && this.detect > 0.1 && T < this.stateDur + 6) { this.stateDur += 2; return; } this.setState('idle', 1); }
        return;
      case 'investigate':
        if (T > this.stateDur || (this.hasTgt && this.pos.distanceTo(this.tgt) < Math.max(25, flightD * 1.1))) { this.hasTgt = false; this.setState('alert', rr(4, 7)); }
        return;
      case 'stalk': case 'chase': return this.thinkHunt(w);
      case 'feed':
        if (T > this.stateDur) { this.hunger = 0; this.setState('rest', rr(20, 40)); this.target = null; }
        return;
      case 'fight':
        return;
    }
    if (this.isFlier) return this.thinkFlier(w, act);
    if (this.sp.id === 'bear' && this.state === 'fish') {
      if (T > this.stateDur) { this.setState('walk', 10); this.pickWander(w, 30, 100); }
      return;
    }

    // follower logic
    const g = this.group;
    if (g && g.leader !== this && !g.leader.dead && g.leader.state !== 'dead') {
      const L = g.leader, dl = L.pos.distanceTo(this.pos);
      const maxR = 7 + g.members.length * 1.8;
      if (dl > maxR && ['idle', 'graze', 'walk', 'rest', 'play', 'call'].includes(this.state) === true) {
        this.tgt.set(L.pos.x + rr(-5, 5), 0, L.pos.z + rr(-5, 5)); this.hasTgt = true;
        if (this.state !== 'walk') this.setState('walk', 8);
        return;
      }
      if (this.state === 'walk' && dl <= maxR) { this.hasTgt = false; this.setState('idle', 1); }
      if (T > this.stateDur || this.state === 'idle') {
        if (['graze', 'rest', 'sleep', 'drink'].includes(L.state) && Math.random() < 0.7) {
          const ls = L.state === 'drink' ? 'graze' : L.state;
          this.setState(ls, rr(8, 30)); this.hasTgt = false;
          if (L.state === 'drink') { this.tgt.copy(L.tgt); this.hasTgt = true; this.setState('walk', 10); }
          return;
        }
      }
    }
    if (T < this.stateDur && this.state !== 'idle') {
      if (this.state === 'walk' && this.hasTgt && this.pos.distanceTo(this.tgt) < 3) { this.hasTgt = false; this.setState('idle', rr(1, 3)); }
      if (this.state !== 'walk' || this.hasTgt) { this.sideChecks(w, act); return; }
    }
    this.chooseNext(w, act);
  }

  sideChecks(w: WorldCtx, act: number) {
    // opportunistic behaviours while calm
    const sp = this.sp;
    if (this.state === 'drink' || this.state === 'walk' || this.state === 'bathe') return;
    if (this.isPred && this.huntCool < 0 && this.hunger > 0.55 && act > 0.4 && this.state !== 'feed') this.tryStartHunt(w);
  }

  tryStartHunt(w: WorldCtx) {
    const sp = this.sp;
    let best: Animal | null = null, bd = 1e9;
    const sightR = sp.sight * (1 - 0.5 * w.atm.fogAmt) * (this.sp.activity === 'nocturnal' ? 1 : lerp(0.6, 1, w.atm.dayAmt));
    for (const o of w.animals) {
      if (o.dead || !sp.prey.includes(o.sp.id) || o.state === 'dead') continue;
      const d = o.pos.distanceTo(this.pos);
      if (d < sightR * 0.85 && d < bd && w.terrain.los(this.pos.x, this.pos.y + 0.6, this.pos.z, o.pos.x, o.pos.y + 0.6, o.pos.z)) { bd = d; best = o; }
    }
    if (best) {
      this.target = best;
      this.setState('stalk', 40);
      this.hasTgt = true; this.tgt.copy(best.pos);
      if (this.group && sp.pack) for (const m of this.group.members) if (m !== this && !m.dead && CALM.has(m.state)) { m.target = best; m.setState('stalk', 40); m.hasTgt = true; }
      return true;
    }
    this.huntCool = rr(15, 40);
    return false;
  }

  thinkHunt(w: WorldCtx) {
    const sp = this.sp, t = this.target;
    if (!t || t.dead || t.state === 'dead') { this.target = null; this.setState('idle', 4); this.huntCool = 40; this.hasTgt = false; return; }
    const d = t.pos.distanceTo(this.pos);
    this.tgt.copy(t.pos);
    if (this.state === 'stalk') {
      const charge = sp.id === 'lion' ? 30 : sp.id === 'wolf' ? 42 : sp.id === 'fox' ? 10 : 28;
      const noticed = t.state === 'alert' || t.state === 'flee';
      if (d < charge || (noticed && d < charge * 2.2)) { this.setState('chase', sp.pack ? 16 : 10); this.chaseT = 0; return; }
      if (d > sp.sight * 1.2 || this.stateT > 55) { this.target = null; this.setState('rest', 12); this.huntCool = 60; this.hasTgt = false; }
    } else {
      this.chaseT += 0.3;
      if (d < 2.2 && this.pos.y - t.pos.y < 3) {
        const chance = 0.4 + (t.young ? 0.3 : 0) + (sp.pack ? 0.1 : 0) + (this.hunger > 0.9 ? 0.1 : 0);
        if (Math.random() < chance) { t.die(w); this.setState('feed', 50); this.hasTgt = false; this.speed = 0; this.feedT = 0; if (this.group) for (const m of this.group.members) if (m !== this && !m.dead) { m.target = t; m.setState('feed', 40); } }
        else { this.target = null; this.setState('rest', 18); this.huntCool = 70; this.hasTgt = false; }
      } else if (this.stateT > this.stateDur) { this.target = null; this.setState('rest', 18); this.huntCool = 70; this.hasTgt = false; }
    }
  }

  chooseNext(w: WorldCtx, act: number) {
    const sp = this.sp, r = Math.random();
    const g = this.group;
    // resting preference by activity
    if (r > act * 1.1 + 0.05) {
      this.setState(act < 0.35 && Math.random() < 0.7 ? 'sleep' : 'rest', rr(25, 70)); this.hasTgt = false; this.restNeed = 0; return;
    }
    if (this.isPred && this.huntCool < 0 && this.hunger > 0.55 && act > 0.4 && this.tryStartHunt(w)) return;
    // bear fishing
    if (sp.id === 'bear' && this.hunger > 0.35 && Math.random() < 0.6) {
      const wp = this.nearestWater(w, 350);
      if (wp) {
        // find a shore point reachable
        this.tgt.set(wp.x, 0, wp.y); this.hasTgt = true; this.setState('walk', 60); this.fishTrip = true; return;
      }
    }
    if (this.thirst > 0.55 && sp.id !== 'hippo' && !this.isFlier) {
      const wp = this.nearestWater(w, 380);
      if (wp) { this.tgt.set(wp.x, 0, wp.y); this.hasTgt = true; this.setState('walk', 90); this.drinkTrip = true; return; }
    }
    if (sp.id === 'hippo') {
      if (act > 0.6 && this.hunger > 0.4) { this.pickWander(w, 20, 90, true); this.setState('walk', 40); return; }
      const wp = this.nearestWater(w, 250, true);
      if (wp && w.terrain.depth(this.pos.x, this.pos.z) < 1) { this.tgt.set(wp.x, 0, wp.y); this.hasTgt = true; this.setState('walk', 60); return; }
      this.setState(Math.random() < 0.8 ? 'bathe' : 'rest', rr(20, 60)); return;
    }
    if (sp.id === 'elephant' && Math.random() < 0.15) { const wp = this.nearestWater(w, 300); if (wp) { this.tgt.set(wp.x, 0, wp.y); this.hasTgt = true; this.setState('walk', 90); this.bathTrip = true; return; } }
    // social behaviours
    if (this.callCool < 0 && this.shouldCall(w)) { this.callCool = rr(40, 120); this.setState('call', 3.5); w.call(sp.call, this.pos, 1.3); this.speed = 0; return; }
    if (this.male && ['elk', 'bison', 'goat'].includes(sp.id) && !this.young && Math.random() < 0.18) {
      for (const o of w.animals) if (o !== this && o.sp === sp && o.male && !o.young && !o.dead && CALM.has(o.state) && o.state !== 'fight' && o.pos.distanceTo(this.pos) < 55) {
        this.rival = o; o.rival = this; this.setState('fight', rr(9, 14)); o.setState('fight', this.stateDur);
        if (sp.id === 'elk') w.call('elk', this.pos, 1.3);
        return;
      }
    }
    if (g && g.members.some((m) => m.young && m !== this) && Math.random() < 0.08 && this.young) { this.setState('play', rr(10, 18)); this.pickWander(w, 8, 25); return; }
    if (this.young && Math.random() < 0.25) { this.setState('play', rr(10, 18)); this.pickWander(w, 8, 25); return; }
    if (this.isPred && Math.random() < 0.15 && g) { this.setState('play', rr(8, 14)); this.pickWander(w, 6, 20); return; }
    const hungryGraze = !this.isPred && (this.hunger > 0.15 || this.sp.id === 'bear');
    if (r < 0.5 && hungryGraze && !this.isPred) { this.setState('graze', rr(15, 45)); this.hasTgt = false; if (Math.random() < 0.5) { this.hunger *= 0.6; } return; }
    if (r < 0.62 && !this.isPred) { this.setState('idle', rr(3, 9)); this.hasTgt = false; return; }
    // wander (leader or solo)
    if (!g || g.leader === this || g.leader.dead) {
      this.pickWander(w, 20, sp.id === 'elephant' ? 120 : 80);
      this.setState('walk', 60);
    } else { this.setState('idle', rr(2, 5)); }
  }
  fishTrip = false; drinkTrip = false; bathTrip = false;

  shouldCall(w: WorldCtx) {
    const h = w.hour, sp = this.sp;
    switch (sp.id) {
      case 'elk': return this.male && (h < 8 || h > 17) && Math.random() < 0.3;
      case 'wolf': return (h > 20 || h < 6) && Math.random() < 0.4;
      case 'lion': return (h > 17 || h < 7) && Math.random() < 0.3;
      case 'hippo': case 'elephant': return Math.random() < 0.08;
      case 'zebra': case 'goat': case 'fox': return Math.random() < 0.04;
      case 'bear': return Math.random() < 0.03;
      default: return false;
    }
  }

  // ------------------------------------------------------------------ fliers
  pickFlyTarget(w: WorldCtx) {
    const sp = this.sp;
    let tx = this.pos.x + rr(-1, 1) * 160, tz = this.pos.z + rr(-1, 1) * 160;
    if (sp.id === 'duck') { const wp = pick(w.terrain.deepPts); if (wp) { tx = wp.x + rr(-8, 8); tz = wp.y + rr(-8, 8); } }
    else if (sp.id === 'heron') { const wp = pick(w.terrain.shorePts); if (wp) { tx = wp.x; tz = wp.y; } }
    else if (Math.hypot(tx - this.home.x, tz - this.home.z) > sp.homeR * 1.5) { tx = this.home.x + rr(-60, 60); tz = this.home.z + rr(-60, 60); }
    this.tgt.set(tx, 0, tz); this.hasTgt = true; this.landing = false;
  }
  landing = false;
  thinkFlier(w: WorldCtx, act: number) {
    const sp = this.sp, T = this.stateT, id = sp.id;
    if (id === 'eagle') {
      if (!['soar', 'dive', 'feed', 'perch'].includes(this.state)) { this.air = true; this.landing = false; this.setState('soar', 40); return; }
      if (this.state === 'soar') {
        if (this.huntCool < 0 && this.hunger > 0.5 && act > 0.4) {
          for (const o of w.animals) if (!o.dead && sp.prey.includes(o.sp.id) && o.pos.distanceTo(this.pos) < 190 && CALM.has(o.state) || (!o.dead && sp.prey.includes(o.sp.id) && o.pos.distanceTo(this.pos) < 190)) { this.target = o; this.setState('dive', 14); return; }
          const wp = this.nearestWater(w, 380, true);
          if (wp && Math.random() < 0.5) { this.tgt.set(wp.x + rr(-5, 5), 0, wp.y + rr(-5, 5)); this.hasTgt = true; this.target = null; this.setState('dive', 16); return; }
          this.huntCool = rr(25, 60);
        }
        if (this.callCool < 0 && Math.random() < 0.3) { this.callCool = rr(50, 120); w.call('eagle', this.pos, 2); }
        if (T > this.stateDur) { this.setState('soar', rr(40, 90)); this.home.x += rr(-60, 60); this.home.z += rr(-60, 60); this.home.x = clamp(this.home.x, -900, 900); this.home.z = clamp(this.home.z, -900, 900); }
        if (act < 0.2 && Math.random() < 0.3) { this.setState('perch', rr(40, 90)); this.air = true; this.landing = true; const a = Math.random() * 6; this.tgt.set(this.pos.x + Math.sin(a) * 40, 0, this.pos.z + Math.cos(a) * 40); this.hasTgt = true; }
      } else if (this.state === 'dive') {
        if (T > this.stateDur) { this.target = null; this.setState('soar', 40); this.huntCool = 60; this.altT = rr(60, 100); }
      } else if (this.state === 'feed') { if (T > this.stateDur) { this.hunger = 0; this.takeoff(80); this.setState('soar', 40); this.huntCool = 90; } }
      else if (this.state === 'perch') { if (T > this.stateDur || act > 0.5) { this.air = true; this.landing = false; this.altT = 70; this.setState('soar', 50); } }
      return;
    }
    if (id === 'heron') {
      if (this.air) { if (T > this.stateDur) { this.landing = true; } return; }
      if (T < this.stateDur) { if (this.state === 'wade' && this.hasTgt && this.pos.distanceTo(this.tgt) < 1.5) { this.hasTgt = false; this.setState('wade', rr(6, 20)); } return; }
      const r = Math.random();
      if (act < 0.2) { this.setState('preen', rr(20, 50)); return; }
      if (r < 0.35) { const wp = pick(w.terrain.shorePts.filter((p) => Math.hypot(p.x - this.pos.x, p.y - this.pos.z) < 60)); if (wp) { this.tgt.set(wp.x, 0, wp.y); this.hasTgt = true; this.setState('wade', 40); } else this.setState('wade', 10); }
      else if (r < 0.65) { this.setState('strike', rr(8, 16)); this.swipeT = rr(2, 5); }
      else if (r < 0.8) this.setState('preen', rr(8, 16));
      else if (r < 0.9 && this.callCool < 0) { this.callCool = 120; this.setState('call', 2); w.call('heron', this.pos, 1.2); }
      else { this.takeoff(rr(8, 20)); this.setState('fly', rr(14, 24)); this.pickFlyTarget(w); }
      return;
    }
    if (id === 'duck') {
      if (this.air) { if (T > this.stateDur) this.landing = true; return; }
      if (T < this.stateDur && this.state !== 'swim') return;
      if (T < this.stateDur && this.hasTgt && this.pos.distanceTo(this.tgt) > 2) return;
      const r = Math.random();
      if (act < 0.25) { this.setState('rest', rr(30, 60)); this.hasTgt = false; return; }
      if (r < 0.35) { this.setState('dabble', rr(4, 8)); this.hasTgt = false; }
      else if (r < 0.5) { this.setState('preen', rr(5, 10)); this.hasTgt = false; }
      else if (r < 0.57 && this.callCool < 0) { this.callCool = 90; this.setState('call', 2); w.call('duck', this.pos, 1); }
      else if (r < 0.62 && this.group && this.group.leader === this && Math.random() < 0.4) { for (const m of this.group.members) { m.takeoff(rr(14, 26)); m.setState('fly', 18); m.pickFlyTarget(w); } }
      else { this.pickWander(w, 8, 40); this.setState('swim', 40); }
      return;
    }
    // songbird
    if (this.air) { if (T > this.stateDur) this.landing = true; return; }
    if (T < this.stateDur) return;
    const r = Math.random();
    if (act < 0.2) { this.setState('perch', rr(30, 60)); return; }
    if (r < 0.4) { this.setState('forage', rr(5, 12)); this.pickWander(w, 2, 8); }
    else if (r < 0.55) this.setState('preen', rr(4, 8));
    else if (r < 0.7 && this.callCool < 0) { this.callCool = 20; this.setState('call', 2.5); w.call('songbird', this.pos, 1.0); }
    else if (r < 0.85) { this.takeoff(rr(3, 8)); this.setState('fly', rr(4, 8)); this.pickWanderFly(w); }
    else this.setState('perch', rr(5, 12));
  }
  pickWanderFly(w: WorldCtx) {
    const a = Math.random() * 6.28, d = rr(15, 45);
    const g = this.group;
    const cx = g && g.leader !== this && !g.leader.dead ? g.leader.pos.x : this.pos.x, cz = g && g.leader !== this && !g.leader.dead ? g.leader.pos.z : this.pos.z;
    this.tgt.set(cx + Math.sin(a) * d, 0, cz + Math.cos(a) * d); this.hasTgt = true; this.landing = false;
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number, w: WorldCtx, camPos: THREE.Vector3) {
    const dCam = this.pos.distanceTo(camPos);
    this.stateT += dt;
    if (this.dead) {
      this.deadT += dt;
      this.lying = damp(this.lying, 1, 4, dt);
      this.rig.root.visible = dCam < 500;
      this.pos.y = w.terrain.height(this.pos.x, this.pos.z);
      this.applyPose(dt, w, dCam);
      if (this.deadT > 140) { this.respawnT = rr(60, 150); this.dead = false; this.rig.root.visible = false; this.state = 'respawn'; }
      return;
    }
    if (this.state === 'respawn') {
      this.respawnT -= dt;
      this.rig.root.visible = false;
      if (this.respawnT < 0) {
        for (let k = 0; k < 30; k++) {
          const x = rr(-HALF + 100, HALF - 100), z = rr(-HALF + 100, HALF - 100);
          if (this.suitable(x, z, w) && Math.hypot(x - camPos.x, z - camPos.z) > 200) { this.place(x, z, w); this.lying = 0; this.hunger = 0.2; this.setState('idle', 3); this.group = null; break; }
        }
      }
      return;
    }
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = (dCam > 350 ? 0.8 : 0.3) + Math.random() * 0.12; this.think(w); }
    this.step(dt, w);
    if (dCam > 380) { this.rig.root.visible = false; this.rig.root.position.set(this.pos.x, this.pos.y, this.pos.z); return; }
    this.rig.root.visible = true;
    this.applyPose(dt, w, dCam);
  }

  step(dt: number, w: WorldCtx) {
    const sp = this.sp, st = this.state;
    // look target
    const lookPlayer = st === 'alert' || st === 'warn' || st === 'charge' || (st === 'graze' && this.alert > 0.2);
    // desired speed
    let want = 0, move = false;
    const wk = sp.walk, rn = sp.run;
    switch (st) {
      case 'walk': case 'investigate': want = wk; move = true; break;
      case 'swim': want = wk * 0.7; move = true; break;
      case 'wade': want = wk * 0.5; move = this.hasTgt; break;
      case 'forage': want = wk * 0.5; move = this.hasTgt; break;
      case 'stalk': want = wk * 0.45; move = true; break;
      case 'chase': want = rn; move = true; break;
      case 'flee': want = rn * (this.isFlier && this.air ? 1 : 0.95); move = this.hasTgt; break;
      case 'charge': want = rn; move = true; this.tgt.copy(w.player.pos); this.hasTgt = true; break;
      case 'play': want = rn * 0.5; move = this.hasTgt; break;
      case 'graze': want = this.sp.id === 'bear' ? wk * 0.2 : wk * 0.18; move = this.stateT % 14 > 8; if (!this.hasTgt) move = false; break;
      case 'fight': {
        const o = this.rival;
        if (o && !o.dead) { const d = o.pos.distanceTo(this.pos); this.tgt.copy(o.pos); this.hasTgt = true; if (d > 2.6) { want = wk * 1.2; move = true; } else this.heading += angDiff(this.heading, Math.atan2(o.pos.x - this.pos.x, o.pos.z - this.pos.z)) * 0.1; if (this.stateT > this.stateDur) this.endFight(w); }
        else this.setState('idle', 2);
        break;
      }
      case 'soar': case 'dive': case 'fly': case 'perch': break;
    }
    if (this.sp.id === 'fox' && st === 'chase') want = rn;
    if (this.young && (st === 'walk' || st === 'flee')) want *= 1.1;
    if (this.isFlier) return this.stepFlier(dt, w, want, move);
    if (st === 'bear' || (sp.id === 'bear' && (this.fishTrip || this.drinkTrip) && st === 'walk' && this.hasTgt && this.pos.distanceTo(this.tgt) < 2.5)) { /* noop */ }
    // arrivals for trips
    if (st === 'walk' && this.hasTgt && this.pos.distanceTo(this.tgt) < 2.5) {
      this.hasTgt = false;
      if (this.fishTrip) { this.fishTrip = false; this.setState('fish', rr(35, 70)); this.swipeT = rr(3, 6); this.moveInto(w); }
      else if (this.drinkTrip) { this.drinkTrip = false; this.setState('drink', rr(10, 25)); this.thirst = 0; if (this.group) for (const m of this.group.members) if (m !== this && Math.random() < 0.6 && CALM.has(m.state)) { m.tgt.set(this.pos.x + rr(-4, 4), 0, this.pos.z + rr(-4, 4)); m.hasTgt = true; m.drinkTrip = true; m.setState('walk', 30); } }
      else if (this.bathTrip) { this.bathTrip = false; this.setState('bathe', rr(20, 45)); this.moveInto(w); }
      else this.setState('idle', rr(2, 5));
    }
    if (st === 'drink' && this.stateT > this.stateDur) this.setState('idle', 2);
    if (st === 'bathe' && sp.id !== 'hippo' && this.stateT > this.stateDur) this.setState('walk', 20), this.pickWander(w, 10, 40);
    if (st === 'bathe' && sp.id === 'elephant') { want = 0; }
    if (st === 'fish') {
      this.swipeT -= dt;
      if (this.swipeT < 0) { this.swipe = 1; this.swipeT = rr(3, 7); if (Math.random() < 0.3) { this.hunger = Math.max(0, this.hunger - 0.4); } w.fx('splash', this.rig.root.position.clone().add(new THREE.Vector3(Math.sin(this.heading) * 1.2, 0, Math.cos(this.heading) * 1.2))); }
    }
    if (st === 'fight') { /* handled above */ }
    if (st === 'charge') this.chargeStep(dt, w);
    if (st === 'warn') { this.heading += clamp(angDiff(this.heading, Math.atan2(w.player.pos.x - this.pos.x, w.player.pos.z - this.pos.z)), -dt * 2, dt * 2); }
    if (lookPlayer && st !== 'warn' && st !== 'charge') this.faceLast(dt);
    if (st === 'feed' || st === 'rest' || st === 'sleep' || st === 'drink' || st === 'call' || st === 'idle' || st === 'alert') move = false;
    if (move && this.hasTgt) this.moveToward(dt, w, this.tgt.x, this.tgt.z, want);
    else this.speed = approach(this.speed, 0, sp.run * 1.6 * dt);
    if (this.speed > 0.05 && !move) this.advance(dt, w);
    // lying
    const wantLie = st === 'rest' ? 1 : st === 'sleep' ? 1 : 0;
    this.lying = damp(this.lying, wantLie, 1.6, dt);
    if (st === 'play' && this.hasTgt && this.pos.distanceTo(this.tgt) < 2.5) { this.pickWander(w, 8, 25); }
    if (st === 'play' && this.stateT > this.stateDur) this.setState('idle', 2);
    if (st === 'idle' && this.stateT > this.stateDur) this.think(w);
    if (this.needTgt && (st === 'walk')) { this.pickWander(w, 15, 60); }
  }
  moveInto(w: WorldCtx) {
    // walk into water a little for bathing / fishing
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.28, x = this.pos.x + Math.sin(a) * 4, z = this.pos.z + Math.cos(a) * 4;
      const d = w.terrain.depth(x, z);
      if (d > 0.25 && d < (this.sp.id === 'elephant' ? 1.2 : 0.9)) { this.pos.x = x; this.pos.z = z; this.heading = a; return; }
    }
  }
  faceLast(dt: number) {
    const a = Math.atan2(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z);
    this.heading += clamp(angDiff(this.heading, a), -dt * 2.2, dt * 2.2);
  }
  endFight(w: WorldCtx) {
    const o = this.rival;
    this.rival = null;
    if (!o) { this.setState('idle', 2); return; }
    o.rival = null;
    const loser = this.strength < o.strength ? this : o, winner = loser === this ? o : this;
    loser.fleeFromPoint(winner.pos, w, 60); winner.setState('call', 3); w.call(winner.sp.call, winner.pos, 1.1);
  }
  chargeStep(dt: number, w: WorldCtx) {
    const p = w.player.pos, d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
    this.chaseT += dt;
    if (d < 2.4 && Math.abs(p.y - this.pos.y) < 3) {
      w.hurt(18 + this.sp.danger * 24, this.pos);
      this.warnCool = 25; this.fleeFromPoint(p, w, 40); this.setState('walk', 8); this.pickWander(w, 30, 60);
      this.hasTgt = true;
    } else if (this.chaseT > 4.5 || d > 40) { this.warnCool = 18; this.setState('alert', 4); this.hasTgt = false; this.speed *= 0.3; }
    else if (d < 6 && this.chaseT > 1.2 && this.sp.id !== 'hippo' && Math.random() < 0.012) { this.warnCool = 15; this.setState('call', 2.5); w.call(this.sp.call, this.pos, 1.3); }
  }
  moveToward(dt: number, w: WorldCtx, tx: number, tz: number, want: number) {
    const sp = this.sp;
    const dx = tx - this.pos.x, dz = tz - this.pos.z;
    const desired = Math.atan2(dx, dz);
    const dh = angDiff(this.heading, desired);
    const maxTurn = sp.turn * dt * (0.5 + 0.5 * (1 - Math.min(1, this.speed / (sp.run * 1.3))));
    this.heading += clamp(dh, -maxTurn, maxTurn);
    let tgtSpeed = want * Math.max(0.1, Math.cos(Math.min(Math.abs(dh), 1.45)));
    if (w.terrain.depth(this.pos.x, this.pos.z) > 0.3 && !sp.swimmer) tgtSpeed *= 0.65;
    this.speed = approach(this.speed, tgtSpeed, (tgtSpeed > this.speed ? sp.run * 0.9 : sp.run * 1.6) * dt);
    this.advance(dt, w);
  }
  advance(dt: number, w: WorldCtx) {
    const nx = this.pos.x + Math.sin(this.heading) * this.speed * dt, nz = this.pos.z + Math.cos(this.heading) * this.speed * dt;
    if (this.blocked(nx, nz, w)) {
      this.speed *= 0.4; this.needTgt = true;
      if (this.state === 'flee') { this.heading += 0.9; }
      else if (this.hasTgt) { this.hasTgt = false; if (this.state === 'walk' || this.state === 'swim') { this.setState('idle', 1.5); } }
      return;
    }
    this.pos.x = nx; this.pos.z = nz;
  }

  stepFlier(dt: number, w: WorldCtx, want: number, move: boolean) {
    const sp = this.sp, st = this.state, t = w.terrain;
    const ground = Math.max(t.height(this.pos.x, this.pos.z), WL);
    if (this.air) {
      let speedT = sp.id === 'eagle' ? 16 : sp.id === 'duck' ? 17 : sp.id === 'heron' ? 9 : 9;
      if (st === 'soar') {
        speedT = 13;
        this.orbit += dt * (13 / 110);
        const R = 110;
        this.tgt.set(this.home.x + Math.cos(this.orbit) * R, 0, this.home.z + Math.sin(this.orbit) * R);
        this.altT = 75 + Math.sin(this.orbit * 2.3) * 25;
        this.altT = Math.max(this.altT, ground - ground + 40);
      }
      if (st === 'dive') {
        const o = this.target;
        speedT = 22;
        if (o && !o.dead) {
          this.tgt.copy(o.pos);
          const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
          this.altT = d > 40 ? 40 : Math.max(0, d * 0.4);
          if (d < 3 && this.alt < 4) {
            if (Math.random() < 0.3) { o.die(w); this.air = false; this.alt = 0; this.setState('feed', 25); this.target = null; return; }
            this.target = null; this.setState('soar', 20); this.huntCool = 50; this.altT = 80; o.fleeFromPoint(this.pos, w, 80);
          }
        } else {
          const d = Math.hypot(this.tgt.x - this.pos.x, this.tgt.z - this.pos.z);
          this.altT = d > 50 ? 45 : Math.max(0.3, d * 0.5);
          if (d < 4 && this.alt < 3) { w.fx('splash', new THREE.Vector3(this.pos.x, WL, this.pos.z)); if (Math.random() < 0.55) w.event('catch', this); this.setState('soar', 20); this.huntCool = 70; this.altT = 70; this.hunger = Math.max(0, this.hunger - 0.5); }
        }
      }
      if (this.landing) {
        speedT = Math.min(speedT, 10);
        this.altT = 0;
        const d = Math.hypot(this.tgt.x - this.pos.x, this.tgt.z - this.pos.z);
        if (!this.hasTgt) this.pickFlyTarget(w), (this.landing = true);
        if (this.alt < 0.4 && d < 6 || this.alt < 0.15) { this.air = false; this.alt = 0; this.speed = 2; const ns = sp.id === 'duck' ? 'swim' : sp.id === 'heron' ? 'wade' : st === 'perch' ? 'perch' : 'forage'; this.setState(ns, rr(4, 10)); this.hasTgt = false; this.landing = false; return; }
      } else if (st === 'fly' && this.hasTgt && Math.hypot(this.tgt.x - this.pos.x, this.tgt.z - this.pos.z) < 12) { this.landing = true; }
      if (st === 'flee' && this.alt < 8 && !this.landing) this.altT = 30;
      // steer
      const dx = this.tgt.x - this.pos.x, dz = this.tgt.z - this.pos.z;
      const dh = angDiff(this.heading, Math.atan2(dx, dz));
      const maxTurn = (sp.id === 'eagle' ? 1.2 : 2.4) * dt;
      this.heading += clamp(dh, -maxTurn, maxTurn);
      this.bank = damp(this.bank, clamp(dh, -1, 1) * 0.7, 3, dt);
      this.speed = approach(this.speed, speedT, 6 * dt);
      this.pos.x += Math.sin(this.heading) * this.speed * dt; this.pos.z += Math.cos(this.heading) * this.speed * dt;
      const climb = sp.id === 'eagle' && st === 'dive' ? 22 : 7;
      this.alt = approach(this.alt, this.altT, climb * dt);
      this.pos.y = ground + this.alt;
      this.flap += dt * (sp.id === 'songbird' ? 22 : sp.id === 'eagle' ? 4.5 : 9);
      this.pos.x = clamp(this.pos.x, -HALF + 40, HALF - 40); this.pos.z = clamp(this.pos.z, -HALF + 40, HALF - 40);
      return;
    }
    // on ground / water
    this.bank = damp(this.bank, 0, 4, dt);
    if (st === 'flee' && !this.air) this.takeoff(25);
    if (st === 'swim' || st === 'wade' || st === 'forage' || st === 'flee') move = this.hasTgt;
    if (st === 'strike') {
      this.swipeT -= dt;
      if (this.swipeT < 0) { this.swipe = 1; this.swipeT = rr(3, 8); if (Math.random() < 0.3) w.fx('splash', this.pos.clone().add(new THREE.Vector3(Math.sin(this.heading) * 0.5, 0, Math.cos(this.heading) * 0.5))); }
    }
    if (st === 'wade' && this.hasTgt && this.pos.distanceTo(this.tgt) < 1.2) { this.hasTgt = false; }
    if (move && this.hasTgt) this.moveToward(dt, w, this.tgt.x, this.tgt.z, want);
    else this.speed = approach(this.speed, 0, 4 * dt);
    if (st === 'swim' && move && this.pos.distanceTo(this.tgt) < 2) { this.hasTgt = false; this.setState('swim', rr(3, 8)); }
    if (this.needTgt && st === 'swim') this.pickWander(w, 8, 35);
  }

  // ------------------------------------------------------------------ pose / animation
  applyPose(dt: number, w: WorldCtx, dCam: number) {
    const sp = this.sp, rig = this.rig, t = w.terrain, st = this.state;
    const anim = dCam < 280;
    const root = rig.root;
    const flying = this.air;
    const depth = t.depth(this.pos.x, this.pos.z);
    let y = this.pos.y;
    const floating = !flying && (sp.id === 'duck' || sp.id === 'hippo') && depth > 0.4;
    if (floating) {
      const surf = t.surface(this.pos.x, this.pos.z);
      y = surf - (sp.id === 'hippo' ? this.height * 0.5 * this.scale * (st === 'bathe' || st === 'rest' ? 0.75 : 0.5) : 0.03);
    }
    this.surf = floating ? 1 : 0;
    if (!flying) this.prevY = damp(this.prevY, y, 14, dt);
    root.position.set(this.pos.x, flying ? y : this.prevY, this.pos.z);
    root.rotation.y = this.heading;
    if (!anim) return;
    this.phase += dt * (this.speed / (sp.model.kind === 'quad' ? sp.model.legL * 0.8 + 0.3 : 0.4)) * 2.2;
    const body = rig.body, geo = rig.geo;
    const isQuad = sp.model.kind === 'quad';
    // terrain orientation
    let pitch = 0, roll = 0;
    if (!flying && !floating && isQuad) {
      const f = this.length * this.scale * 0.4, sn = Math.sin(this.heading), cs = Math.cos(this.heading);
      const hf = t.height(this.pos.x + sn * f, this.pos.z + cs * f), hb = t.height(this.pos.x - sn * f, this.pos.z - cs * f);
      pitch = -Math.atan2(hf - hb, 2 * f) * 0.9;
      const wd = Math.min(this.length, this.height) * this.scale * 0.35;
      const hr = t.height(this.pos.x + cs * wd, this.pos.z - sn * wd), hl = t.height(this.pos.x - cs * wd, this.pos.z + sn * wd);
      roll = Math.atan2(hr - hl, 2 * wd) * 0.7;
    }
    if (flying) { pitch = clamp(-(this.altT - this.alt) * 0.02, -0.5, 0.5) * (st === 'dive' ? 2 : 1); roll = -this.bank; if (st === 'dive') pitch = 0.9; }
    this.pitch = damp(this.pitch, pitch, 8, dt); this.roll = damp(this.roll, roll, 8, dt);
    const lying = this.lying;
    const wlk = clamp(this.speed / Math.max(0.5, sp.walk * 1.6));
    const run = clamp((this.speed - sp.walk * 1.3) / Math.max(1, sp.run - sp.walk * 1.3));
    const stalk = st === 'stalk' ? 1 : 0;
    let bodyY = 0, bodyPitch = this.pitch;
    const legL = geo.legL;
    if (isQuad) {
      bodyY -= legL * 0.78 * lying + legL * 0.28 * stalk * 0.0 + (stalk ? legL * 0.3 : 0);
      if (st === 'dead') { body.rotation.z = damp(body.rotation.z, Math.PI / 2 * 0.98, 5, dt); bodyY = -legL * 0.1; }
      else body.rotation.z = this.roll;
      if (sp.hop && this.speed > 0.3) { this.hop = Math.abs(Math.sin(this.phase * 0.9)); bodyY += this.hop * 0.28 * clamp(this.speed / 4); bodyPitch += Math.sin(this.phase * 0.9) * 0.2; }
      else this.hop = 0;
      if (st === 'fight') {
        const k = Math.max(0, Math.sin(this.stateT * 2.6));
        bodyPitch -= (sp.id === 'goat' ? 0.55 : 0.28) * k; bodyY += 0.0;
      }
      if (st === 'charge' || st === 'warn') bodyPitch += st === 'charge' ? 0 : 0.0;
      if (this.sp.id === 'bear' && this.swipe > 0) bodyPitch -= this.swipe * 0.4;
      if (sp.id === 'elephant' && (st === 'call')) bodyPitch -= 0.25;
      if (!sp.hop) bodyY += Math.abs(Math.sin(this.phase)) * 0.015 * wlk * (run > 0.3 ? 2 : 1);
      if (run > 0.4 && !sp.hop) bodyPitch += Math.sin(this.phase * 1.0) * 0.06 * run;
    } else {
      if (!flying) bodyY += Math.abs(Math.sin(this.phase)) * (sp.id === 'songbird' ? 0.02 : 0.005) * wlk;
      body.rotation.z = this.roll;
    }
    body.position.y = damp(body.position.y, bodyY, 10, dt);
    body.rotation.x = bodyPitch;
    if (sp.id === 'duck' && st === 'dabble') body.rotation.x = 0.85 * Math.sin(Math.min(1, this.stateT * 2) * Math.PI / 2);
    if (sp.id === 'duck' && floating) body.rotation.x += Math.sin(w.atm.elapsed * 1.5 + this.id) * 0.03;

    // legs
    const legs = rig.legs;
    if (isQuad) {
      const amp = (0.38 * wlk + 0.55 * run) * (sp.id === 'elephant' ? 0.6 : 1);
      const ph = this.phase;
      const gallop = run > 0.35 && !sp.hop;
      const L = [0, 0, 0, 0];
      if (sp.hop) { const s = Math.sin(ph * 0.9) * 0.9 * clamp(this.speed / 3); L[0] = L[1] = s * 0.8; L[2] = L[3] = -s * 1.1; }
      else if (gallop) { const s = Math.sin(ph), s2 = Math.sin(ph + 0.9); L[0] = s * amp * 1.4; L[1] = Math.sin(ph + 0.25) * amp * 1.4; L[2] = s2 * amp * 1.4; L[3] = Math.sin(ph + 1.15) * amp * 1.4; }
      else { L[0] = Math.sin(ph) * amp; L[3] = Math.sin(ph) * amp; L[1] = Math.sin(ph + Math.PI) * amp; L[2] = Math.sin(ph + Math.PI) * amp; }
      for (let i = 0; i < 4; i++) {
        let a = L[i];
        const front = i < 2;
        a = lerp(a, front ? -1.55 : 1.55, lying);
        if (st === 'dead') a = front ? -0.3 : 0.3;
        if (st === 'drink' && front && sp.id === 'giraffe') a = -0.7;
        if (st === 'fight') a += front ? -Math.max(0, Math.sin(this.stateT * 2.6)) * 0.9 : 0;
        if (this.swipe > 0 && i === 0 && sp.id === 'bear') a = -1.2 * this.swipe;
        if (st === 'charge' || (st === 'warn' && front && Math.random() < 0.0)) a *= 1;
        if (st === 'warn' && i === 0) a = Math.sin(w.atm.elapsed * 6) * 0.2 - 0.3;
        legs[i].rotation.x = damp(legs[i].rotation.x, a, 14, dt);
      }
    } else {
      for (let i = 0; i < legs.length; i++) {
        let a = Math.sin(this.phase + i * Math.PI) * 0.6 * wlk;
        if (flying) a = 1.3;
        if (sp.id === 'duck' && floating) a = 0.4;
        legs[i].rotation.x = damp(legs[i].rotation.x, a, 12, dt);
      }
    }
    // wings
    if (rig.wings.length) {
      let fy = 1.4, fz = 0;
      if (flying) {
        fy = 0;
        const glide = st === 'soar' || (st === 'dive' && sp.id === 'eagle');
        const burst = sp.id === 'eagle' && glide ? Math.max(0, Math.sin(w.atm.elapsed * 0.4 + this.id * 3) - 0.8) * 4 : 0;
        fz = glide ? 0.08 + Math.sin(w.atm.elapsed * 1.1 + this.id) * 0.05 + (st === 'dive' ? -0.55 : 0) + Math.sin(this.flap) * burst * 0.5 : Math.sin(this.flap) * (sp.id === 'songbird' ? 0.9 : 0.75);
      } else if (st === 'preen' || st === 'call') fy = 1.3;
      rig.wings[0].rotation.y = damp(rig.wings[0].rotation.y, fy, 10, dt);
      rig.wings[1].rotation.y = damp(rig.wings[1].rotation.y, -fy, 10, dt);
      rig.wings[0].rotation.z = fz; rig.wings[1].rotation.z = -fz;
    }
    // head
    const head = rig.head;
    let hx = 0.0, hy = 0;
    this.headDown = damp(this.headDown, 0, 5, dt);
    const grazing = st === 'graze' && this.alert < 0.3;
    let hd = 0;
    if (grazing) hd = this.grazeRot * (0.7 + 0.3 * Math.max(0, Math.sin(this.stateT * 0.5 + this.id)));
    else if (st === 'drink') hd = this.grazeRot;
    else if (st === 'feed') hd = this.grazeRot * (0.55 + 0.4 * Math.max(0, Math.sin(this.stateT * 1.7)));
    else if (st === 'stalk') hd = 0.5 * this.grazeRot * 0.7;
    else if (st === 'fight') hd = 0.5 + Math.max(0, Math.sin(this.stateT * 2.6)) * 0.5;
    else if (st === 'sleep') hd = this.grazeRot * 0.8;
    else if (st === 'rest') hd = -0.1;
    else if (st === 'call') hd = -0.65 + Math.sin(this.stateT * 6) * 0.06;
    else if (st === 'alert' || st === 'warn') hd = st === 'warn' ? 0.35 : -0.25;
    else if (st === 'fish') hd = this.grazeRot * (this.swipe > 0.2 ? 0.9 : 0.6);
    else if (st === 'bathe') hd = sp.id === 'hippo' ? 0.0 : 0.4;
    else if (st === 'charge') hd = 0.5;
    else if (st === 'investigate') hd = -0.1;
    else if (st === 'chase' || st === 'flee') hd = -0.1;
    else hd = Math.sin(this.phase * 0.5) * 0.05 * wlk - 0.0;
    if (!isQuad) {
      hd = 0;
      if (st === 'strike') hd = this.swipe > 0.3 ? 1.3 : -0.2 + Math.sin(w.atm.elapsed * 2 + this.id) * 0.05;
      else if (st === 'dabble') hd = 1.2;
      else if (st === 'forage') hd = 0.8 * Math.max(0, Math.sin(w.atm.elapsed * 6 + this.id));
      else if (st === 'preen') hd = 1.0 * Math.max(0, Math.sin(w.atm.elapsed * 1.7 + this.id)); // bend toward the wing
      else if (st === 'rest' || st === 'perch') hd = 0.6;
      else if (flying) hd = 0.0;
      else hd = Math.sin(this.phase) * 0.15 * wlk;
      if (sp.id === 'heron' && !flying && !(st === 'strike')) hd -= 0.35;
      if (flying && sp.id === 'heron') hd = 0.9; // neck retracted
    }
    hx = hd;
    if (this.swipe > 0) this.swipe = Math.max(0, this.swipe - dt * 2.2);
    // look at player/threat
    const la = (st === 'alert' || st === 'warn' || st === 'charge') ? 1 : (st === 'graze' && this.alert > 0.15 ? 0.8 : 0);
    this.lookAmt = damp(this.lookAmt, la, 4, dt);
    if (this.lookAmt > 0.02) {
      const a = angDiff(this.heading, Math.atan2(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z));
      hy = clamp(a, -1.0, 1.0) * this.lookAmt;
    }
    this.lookYaw = damp(this.lookYaw, hy, 6, dt);
    head.rotation.x = damp(head.rotation.x, hx, st === 'strike' && this.swipe > 0.3 ? 30 : 5, dt);
    head.rotation.y = this.lookYaw + (st === 'investigate' ? Math.sin(w.atm.elapsed * 1.5 + this.id) * 0.3 : 0) + (st === 'preen' ? 0.9 : 0);
    if (sp.id === 'elephant' && (st === 'call' || st === 'bathe')) head.rotation.x = -0.4;
    // tail
    if (rig.tail) {
      let tx = Math.sin(w.atm.elapsed * (2 + this.id % 3) + this.id) * 0.12;
      if (st === 'flee' || st === 'chase') tx = -0.5 + Math.sin(this.phase) * 0.15;
      if (st === 'alert' || st === 'warn') tx = -0.6;
      if (st === 'stalk') tx = 0.2;
      rig.tail.rotation.x = damp(rig.tail.rotation.x, tx, 6, dt);
      rig.tail.rotation.y = Math.sin(w.atm.elapsed * 2.6 + this.id) * (st === 'graze' ? 0.4 : 0.1);
    }
    // behaviour label
    this.behavior = this.behaviorKey();
  }

  behaviorKey() {
    const s = this.state, sp = this.sp;
    if (s === 'dead') return 'idle';
    if (s === 'chase') return 'hunt';
    if (s === 'warn') return 'alert';
    if (s === 'walk' || s === 'investigate' && this.speed > 0.4) return this.speed > sp.walk * 1.7 ? 'run' : s === 'walk' ? 'walk' : 'investigate';
    if (s === 'flee') return this.air ? 'fly' : 'flee';
    if (s === 'idle' && this.speed > 0.4) return 'walk';
    if (s === 'fly') return 'fly';
    if (s === 'bathe') return sp.id === 'hippo' ? 'swim' : 'bathe';
    if (s === 'rest' && sp.id === 'duck') return 'swim';
    if (s === 'drink' || s === 'graze' || s === 'rest' || s === 'sleep' || s === 'alert' || s === 'stalk' || s === 'feed' || s === 'fish' || s === 'fight' || s === 'call' || s === 'play' || s === 'swim' || s === 'wade' || s === 'preen' || s === 'dabble' || s === 'forage' || s === 'perch' || s === 'soar' || s === 'dive' || s === 'charge' || s === 'strike' || s === 'investigate') return s;
    return 'idle';
  }
}

// ---------------------------------------------------------------------- spawning
export function spawnAnimals(w: WorldCtx, scene: THREE.Scene, spawn: THREE.Vector3, quality = 1) {
  const out: Animal[] = [];
  const t = w.terrain;
  const guaranteed: Record<string, boolean> = { elk: true, wolf: true };
  for (const sp of SPECIES) {
    const avg = (sp.group[0] + sp.group[1]) / 2;
    const total = Math.round(sp.count * Math.min(1, 0.6 + quality * 0.4));
    let made = 0, tries = 0;
    while (made < total && tries < 400) {
      tries++;
      const size = Math.min(total - made, Math.round(rr(sp.group[0], sp.group[1] + 0.49)) || 1);
      const proto = new Animal(sp, true, false, null);
      let cx = 0, cz = 0, ok = false;
      for (let k = 0; k < 80; k++) {
        if (sp.id === 'duck' || sp.id === 'hippo') { const p = pick(t.deepPts); if (!p) break; cx = p.x; cz = p.y; }
        else if (sp.id === 'heron') { const p = pick(t.shorePts); if (!p) break; cx = p.x; cz = p.y; }
        else if (sp.id === 'bear' && Math.random() < 0.6) { const p = pick(t.shorePts); cx = p.x + rr(-100, 100); cz = p.y + rr(-100, 100); }
        else { cx = rr(-HALF + 120, HALF - 120); cz = rr(-HALF + 120, HALF - 120); }
        if (Math.hypot(cx - spawn.x, cz - spawn.z) < 90) continue;
        if (proto.suitable(cx, cz, w) && (sp.id !== 'bear' || t.biome(cx, cz) !== Biome.Water)) { ok = true; break; }
      }
      scene.remove(proto.rig.root);
      if (!ok) continue;
      const g = new Group();
      const morphG = (guaranteed[sp.id] && made === 0 && sp.morph) ? sp.morph.kind : (sp.morph && Math.random() < 0.04 ? sp.morph.kind : null);
      guaranteed[sp.id] = false;
      for (let i = 0; i < size; i++) {
        const young = size >= 3 && i === size - 1 && sp.kind === 'mammal' && !['hippo', 'bear', 'leopard'].includes(sp.id) && Math.random() < 0.75;
        const male = i === 0 ? Math.random() < 0.6 : Math.random() < 0.4;
        const morph = i === 0 ? morphG : null;
        const a = new Animal(sp, male, young, morph);
        let x = cx, z = cz;
        for (let k = 0; k < 20 && i > 0; k++) {
          const ang = Math.random() * 6.28, d = rr(2, 4 + size * 1.4);
          x = cx + Math.sin(ang) * d; z = cz + Math.cos(ang) * d;
          if (a.suitable(x, z, w)) break;
          x = cx; z = cz;
        }
        a.place(x, z, w);
        a.home.set(cx, 0, cz);
        a.group = g; g.members.push(a);
        a.hunger = Math.random() * 0.6;
        const st = Math.random();
        if (sp.id === 'duck') a.setState('swim', 5);
        else if (sp.id === 'hippo') a.setState(Math.random() < 0.5 ? 'bathe' : 'rest', rr(5, 30));
        else if (sp.id !== 'eagle') a.setState(st < 0.4 ? 'graze' : st < 0.6 ? 'rest' : st < 0.8 ? 'idle' : 'walk', rr(3, 25));
        if (a.state === 'walk') a.pickWander(w, 15, 60);
        a.stateT = rr(0, 10);
        a.heading = Math.random() * 6.28;
        scene.add(a.rig.root);
        out.push(a);
      }
      g.leader = g.members[0];
      made += size;
    }
    void avg;
  }
  void SP; void smoothstep; void hash2;
  return out;
}
