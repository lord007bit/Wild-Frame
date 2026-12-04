import { useSyncExternalStore } from 'react';
import { PhotoRecord, SubjectResult, BODIES, LENSES, UPGRADES } from './photo';
import { SPECIES, SP, BEHAVIORS } from './species';
import { POIType, POI_COUNT } from './pois';
import { evaluateAchievements, type AchievementResult } from './achievements';
import { collectionProgress, type CollectionProgress } from './collection';
import { checkSaveHealth, type SaveHealth } from './savehealth';
import {
  Save, GuideEntry, Stats,
  freshSave, SAVE_KEY, migrateSave, serializeSave, parseSave, downloadSave,
} from './save';
export type { GuideEntry, Stats, Options, Save } from './save';

export type PhotoReq = {
  species?: string[]; behaviors?: string[]; minScore?: number; biome?: string[]; tod?: 'golden' | 'night' | 'dawn'; weather?: string[]; minDist?: number; rare?: boolean; morph?: boolean;
  danger?: number; carnivore?: boolean; mammal?: boolean; any?: boolean;
};
export interface MissionDef {
  id: string; title: string; brief: string; kind: 'photo' | 'explore' | 'discover' | 'stat'; cat: 'Assignment' | 'Contract' | 'Exploration' | 'Challenge' | 'Collection';
  minLevel: number; credits: number; xp: number; req?: PhotoReq;
  poi?: { types: POIType[]; count: number }; discover?: { kind: 'seen' | 'photographed' | 'behaviors'; count: number }; stat?: { key: keyof Stats; target: number; label: string };
}

const M = (m: MissionDef) => m;
export const MISSIONS: MissionDef[] = [
  M({ id: 'first_light', title: 'First Light', brief: 'Photograph any animal. Aim for a sharp, well-exposed frame. (Score 30+)', kind: 'photo', cat: 'Assignment', minLevel: 1, credits: 150, xp: 60, req: { minScore: 30, any: true } }),
  M({ id: 'ranger_tour', title: 'Ranger\'s Tour', brief: 'Visit three camps or ranger stations to learn the lay of the land.', kind: 'explore', cat: 'Exploration', minLevel: 1, credits: 200, xp: 80, poi: { types: ['camp', 'station'], count: 3 } }),
  M({ id: 'grazers', title: 'Peaceful Grazers', brief: 'Photograph a zebra, elk or bison grazing. (Score 40+)', kind: 'photo', cat: 'Assignment', minLevel: 1, credits: 250, xp: 90, req: { species: ['zebra', 'elk', 'bison'], behaviors: ['graze'], minScore: 40 } }),
  M({ id: 'guide5', title: 'Field Notes', brief: 'Spot five different species with your own eyes or through the lens.', kind: 'discover', cat: 'Collection', minLevel: 1, credits: 300, xp: 100, discover: { kind: 'seen', count: 5 } }),
  M({ id: 'thirst', title: 'Thirsty Work', brief: 'Capture any animal drinking at the water\'s edge. (Score 40+)', kind: 'photo', cat: 'Assignment', minLevel: 1, credits: 300, xp: 100, req: { behaviors: ['drink'], minScore: 40 } }),
  M({ id: 'lookouts', title: 'High Ground', brief: 'Reach three lookout points and survey the reserve.', kind: 'explore', cat: 'Exploration', minLevel: 1, credits: 400, xp: 150, poi: { types: ['lookout'], count: 3 } }),
  M({ id: 'forest_stag', title: 'King of the Forest', brief: 'Photograph a bull elk in the forest. (Score 50+)', kind: 'photo', cat: 'Contract', minLevel: 2, credits: 380, xp: 130, req: { species: ['elk'], biome: ['Dense Forest'], minScore: 50 } }),
  M({ id: 'golden', title: 'Golden Hour', brief: 'Photograph a mammal in the warm light just after sunrise or before sunset. (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 2, credits: 450, xp: 150, req: { mammal: true, tod: 'golden', minScore: 55 } }),
  M({ id: 'reach', title: 'Long Reach', brief: 'Take a sharp photo of an animal from more than 100 m away. (Score 50+)', kind: 'photo', cat: 'Challenge', minLevel: 2, credits: 450, xp: 140, req: { any: true, minDist: 100, minScore: 50 } }),
  M({ id: 'hidden3', title: 'Off the Trail', brief: 'Discover three hidden locations in the wilderness.', kind: 'explore', cat: 'Exploration', minLevel: 2, credits: 600, xp: 200, poi: { types: ['hidden'], count: 3 } }),
  M({ id: 'predator', title: 'Predator\'s Gaze', brief: 'Photograph a lion or a wolf. Stay downwind! (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 3, credits: 650, xp: 200, req: { species: ['lion', 'wolf'], minScore: 55 } }),
  M({ id: 'night', title: 'Night Shift', brief: 'Photograph an animal at night with a usable exposure. (Score 45+)', kind: 'photo', cat: 'Challenge', minLevel: 3, credits: 750, xp: 240, req: { any: true, tod: 'night', minScore: 45 } }),
  M({ id: 'rain', title: 'Singing in the Rain', brief: 'Photograph an animal during rain or a thunderstorm. (Score 45+)', kind: 'photo', cat: 'Challenge', minLevel: 3, credits: 700, xp: 220, req: { any: true, weather: ['Rain', 'Thunderstorm'], minScore: 45 } }),
  M({ id: 'giant', title: 'Gentle Giants', brief: 'Photograph an African elephant. (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 3, credits: 750, xp: 250, req: { species: ['elephant'], minScore: 55 } }),
  M({ id: 'river_horse', title: 'River Horse', brief: 'Photograph a hippopotamus from a safe distance. (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 3, credits: 700, xp: 230, req: { species: ['hippo'], minScore: 55 } }),
  M({ id: 'wanderer', title: 'Wanderer', brief: 'Walk 10 km through the wilderness.', kind: 'stat', cat: 'Exploration', minLevel: 2, credits: 500, xp: 150, stat: { key: 'distance', target: 10000, label: 'metres walked' } }),
  M({ id: 'guide10', title: 'Naturalist', brief: 'Spot ten different species.', kind: 'discover', cat: 'Collection', minLevel: 3, credits: 800, xp: 250, discover: { kind: 'seen', count: 10 } }),
  M({ id: 'hunt', title: 'Circle of Life', brief: 'Document a predator hunting or stalking prey. (Score 45+)', kind: 'photo', cat: 'Contract', minLevel: 4, credits: 1000, xp: 320, req: { behaviors: ['hunt', 'stalk'], minScore: 45 } }),
  M({ id: 'fisher', title: 'The Fisher King', brief: 'Photograph a brown bear fishing in the river. (Score 50+)', kind: 'photo', cat: 'Contract', minLevel: 4, credits: 1000, xp: 320, req: { species: ['bear'], behaviors: ['fish'], minScore: 50 } }),
  M({ id: 'eagle', title: 'Wings Over the Peaks', brief: 'Photograph a bald eagle in flight. (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 4, credits: 900, xp: 280, req: { species: ['eagle'], behaviors: ['soar', 'fly', 'dive'], minScore: 55 } }),
  M({ id: 'duel', title: 'Clash of Antlers', brief: 'Capture a territorial fight between males. (Score 45+)', kind: 'photo', cat: 'Contract', minLevel: 4, credits: 1100, xp: 350, req: { behaviors: ['fight'], minScore: 45 } }),
  M({ id: 'howl', title: 'Call of the Wild', brief: 'Photograph an animal calling. (Score 45+)', kind: 'photo', cat: 'Challenge', minLevel: 4, credits: 850, xp: 270, req: { behaviors: ['call'], minScore: 45 } }),
  M({ id: 'danger', title: 'Danger Close', brief: 'Photograph a dangerous animal (bear, lion, hippo, elephant, bison). Keep your distance! (Score 50+)', kind: 'photo', cat: 'Challenge', minLevel: 4, credits: 1000, xp: 300, req: { danger: 0.5, minScore: 50 } }),
  M({ id: 'hidden_all', title: 'Secrets of the Reserve', brief: 'Discover all six hidden locations.', kind: 'explore', cat: 'Exploration', minLevel: 4, credits: 1800, xp: 500, poi: { types: ['hidden'], count: 6 } }),
  M({ id: 'behaviors', title: 'Behavioural Ecologist', brief: 'Document 15 different species behaviours with photographs.', kind: 'discover', cat: 'Collection', minLevel: 4, credits: 1500, xp: 450, discover: { kind: 'behaviors', count: 15 } }),
  M({ id: 'perfect', title: 'Portfolio Piece', brief: 'Take a near-perfect wildlife photograph. (Score 85+)', kind: 'photo', cat: 'Challenge', minLevel: 5, credits: 1500, xp: 500, req: { any: true, minScore: 85 } }),
  M({ id: 'ghost_stag', title: 'The Ghost Stag', brief: 'Rumours tell of a pure white elk in the forests. Photograph the rare morph. (Score 50+)', kind: 'photo', cat: 'Contract', minLevel: 5, credits: 2500, xp: 700, req: { species: ['elk'], morph: true, minScore: 50 } }),
  M({ id: 'rare_any', title: 'Once in a Lifetime', brief: 'Photograph any rare colour morph (white, black or golden animals). (Score 50+)', kind: 'photo', cat: 'Challenge', minLevel: 5, credits: 2000, xp: 600, req: { morph: true, minScore: 50 } }),
  M({ id: 'snow_leopard', title: 'Ghost of the Mountains', brief: 'Find and photograph the elusive snow leopard in the alpine cliffs. (Score 55+)', kind: 'photo', cat: 'Contract', minLevel: 6, credits: 4000, xp: 1000, req: { species: ['leopard'], minScore: 55 } }),
  M({ id: 'guide_all', title: 'Complete Field Guide', brief: 'Photograph every species in the reserve.', kind: 'discover', cat: 'Collection', minLevel: 6, credits: 5000, xp: 1500, discover: { kind: 'photographed', count: SPECIES.length } }),
];

export function photoMatches(req: PhotoReq, p: PhotoRecord): number {
  const minScore = req.minScore ?? 0;
  for (let i = 0; i < p.subjects.length; i++) {
    const s = p.subjects[i];
    if (!s.ident || s.score < minScore) continue;
    const sp = SP[s.speciesId];
    if (req.species && !req.species.includes(s.speciesId)) continue;
    if (req.behaviors && !req.behaviors.includes(s.behavior)) continue;
    if (req.minDist && s.dist < req.minDist) continue;
    if (req.rare && !s.rare) continue;
    if (req.morph && !s.morph) continue;
    if (req.danger && sp.danger < req.danger) continue;
    if (req.carnivore && sp.diet !== 'carnivore') continue;
    if (req.mammal && sp.kind === 'bird') continue;
    if (req.biome && !req.biome.includes(p.biome)) continue;
    if (req.weather && !req.weather.includes(p.weather)) continue;
    if (req.tod === 'golden' && !(p.sunY > 0 && p.sunY < 0.24)) continue;
    if (req.tod === 'night' && !(p.sunY < -0.04)) continue;
    return i;
  }
  return -1;
}

export function levelInfo(xp: number) {
  let level = 1, rem = xp;
  while (rem >= 120 + level * 110 && level < 15) { rem -= 120 + level * 110; level++; }
  return { level, cur: rem, next: level >= 15 ? 1 : 120 + level * 110 };
}

type Toast = { id: number; kind: 'info' | 'good' | 'rare' | 'warn'; title: string; text?: string };

class Store {
  save: Save = freshSave();
  photos: PhotoRecord[] = [];
  version = 0;
  listeners = new Set<() => void>();
  toasts: Toast[] = [];
  tid = 1;
  hasSave = false;
  lastWrite = 0;
  levelCb?: (l: number) => void;
  // Stage 7 — long-term engagement: cached achievement + collection state.
  unlockedAchievements = new Set<string>();
  achievementCache: AchievementResult[] = [];
  collectionCache: CollectionProgress | null = null;

  constructor() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const res = migrateSave(raw ? JSON.parse(raw) : null);
        if (res.ok) {
          // Stage 7 — validate structural integrity before trusting the save.
          const health = checkSaveHealth(res.save);
          if (health.ok) {
            this.save = res.save;
            this.hasSave = true;
          } else {
            const err = health.issues.find((i) => i.level === 'error');
            this.toast('warn', 'Save was corrupted', err ? err.message : 'Restarting with a fresh expedition.', 6000);
          }
        }
      }
    } catch { /* ignore corrupt storage */ }
  }
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getVersion = () => this.version;
  notify() { this.version++; this.listeners.forEach((l) => l()); }
  persist(force = false) {
    const n = Date.now();
    if (!force && n - this.lastWrite < 3000) return;
    this.lastWrite = n;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* ignore */ }
  }
  reset() { this.save = freshSave(); this.hasSave = false; this.persist(true); this.notify(); }
  /** Serialize the current progress to a portable JSON document (photos live in IndexedDB, not here). */
  exportProgress(): string { return serializeSave(this.save); }
  /** Download the current progress as a JSON file. */
  downloadProgress(): void { downloadSave(`wildframe-save-${new Date().toISOString().slice(0, 10)}.json`, this.exportProgress()); }
  /**
   * Restore progress from an exported JSON document. Validates and migrates
   * through the same pipeline as loading from storage; only replaces state on
   * success so a bad file never wipes an existing save. Returns a result string
   * the UI can surface.
   */
  importProgress(text: string): { ok: true } | { ok: false; reason: string } {
    const res = parseSave(text);
    if (!res.ok) return res;
    this.save = res.save;
    this.hasSave = true;
    this.persist(true);
    this.notify();
    return { ok: true };
  }
  toast(kind: Toast['kind'], title: string, text?: string, ms = 4500) {
    const t = { id: this.tid++, kind, title, text };
    this.toasts = [...this.toasts.slice(-3), t];
    this.notify();
    setTimeout(() => { this.toasts = this.toasts.filter((x) => x.id !== t.id); this.notify(); }, ms);
  }
  get level() { return levelInfo(this.save.xp).level; }
  addXp(n: number) {
    const before = this.level;
    this.save.xp += n;
    const after = this.level;
    if (after > before) { this.toast('good', `Level ${after} reached!`, 'New equipment and contracts are available.', 6000); this.levelCb?.(after); }
  }
  addCredits(n: number) { this.save.credits += n; if (n > 0) this.save.stats.earned += n; }
  guideOf(id: string): GuideEntry {
    if (!this.save.guide[id]) this.save.guide[id] = { seen: 0, photographed: 0, bestScore: 0, documented: [], observed: [], biomes: [], morphs: [] };
    return this.save.guide[id];
  }
  markSeen(id: string, biome: string, x: number, z: number, morph?: string | null, behavior?: string) {
    const g = this.guideOf(id);
    const isNew = g.seen === 0;
    g.seen++;
    g.last = { x, z, t: Date.now() };
    if (!g.biomes.includes(biome)) g.biomes.push(biome);
    if (morph && !g.morphs.includes(morph)) { g.morphs.push(morph); this.toast('rare', `Rare sighting: ${morph}!`, 'A colour morph few have ever seen.', 6000); }
    if (behavior && !g.observed.includes(behavior) && BEHAVIORS[behavior]) g.observed.push(behavior);
    if (isNew) { g.first = Date.now(); this.toast('good', `New species discovered: ${SP[id].name}`, 'Added to your field guide. Photograph it to complete the entry.'); this.addXp(40); this.checkAuto(); }
    this.collectionCache = null;
    this.checkAchievements();
    return isNew;
  }
  discoverPOI(id: string, name: string, kind: string) {
    if (this.save.pois[id]) return;
    this.save.pois[id] = true;
    this.toast('good', `Discovered: ${name}`, kind === 'hidden' ? 'A hidden location!' : 'Location unlocked on your map.');
    this.addXp(kind === 'hidden' ? 80 : 30);
    this.checkAuto();
    this.collectionCache = null;
    this.checkAchievements();
    this.persist(true);
  }
  /** register a captured photo; returns summary of progression */
  registerPhoto(p: PhotoRecord) {
    const sv = this.save;
    sv.stats.photos++;
    const newSp: string[] = [], newBeh: string[] = [];
    let xp = 6 + Math.round(p.score * 0.35);
    p.subjects.forEach((s: SubjectResult, i) => {
      if (!s.ident) return;
      const g = this.guideOf(s.speciesId);
      g.photographed++;
      if (g.photographed === 1) { newSp.push(s.name); xp += 50; }
      if (!g.biomes.includes(p.biome)) g.biomes.push(p.biome);
      if (s.morph && !g.morphs.includes(s.morph)) g.morphs.push(s.morph);
      if (s.score >= 30 && !g.documented.includes(s.behavior)) { g.documented.push(s.behavior); newBeh.push(`${s.name}: ${s.behaviorLabel}`); xp += 25; }
      if (i === p.primary && s.score > g.bestScore) { g.bestScore = s.score; g.bestId = p.id; }
      xp += SP[s.speciesId].rarity * 3;
    });
    if (p.score > sv.stats.best) sv.stats.best = p.score;
    p.xp = xp;
    this.addXp(xp);
    this.photos.unshift(p);
    this.checkAuto();
    this.collectionCache = null;
    this.checkAchievements();
    this.persist(true);
    this.notify();
    return { newSp, newBeh, xp };
  }
  sell(id: string) {
    const p = this.photos.find((x) => x.id === id);
    if (!p || p.sold) return;
    p.sold = true;
    this.addCredits(p.value);
    this.save.stats.sold++;
    saveDb(p);
    this.toast('good', `Sold for ${p.value} cr`, p.label);
    this.collectionCache = null;
    this.checkAchievements();
    this.persist(true); this.notify();
  }
  removePhoto(id: string) {
    this.photos = this.photos.filter((p) => p.id !== id);
    deleteDb(id);
    for (const g of Object.values(this.save.guide)) if (g.bestId === id) { g.bestId = undefined; }
    this.notify();
  }
  toggleFav(id: string) { const p = this.photos.find((x) => x.id === id); if (p) { p.fav = !p.fav; saveDb(p); this.notify(); } }
  missionProgress(m: MissionDef): { cur: number; target: number } {
    const sv = this.save;
    if (m.poi) {
      // count discovered by types
      const ids = Object.keys(sv.pois).filter((k) => sv.pois[k] && POI_TYPES[k] && m.poi!.types.includes(POI_TYPES[k]));
      return { cur: Math.min(ids.length, m.poi.count), target: m.poi.count };
    }
    if (m.discover) {
      const gs = Object.values(sv.guide);
      const cur = m.discover.kind === 'seen' ? gs.filter((g) => g.seen > 0).length : m.discover.kind === 'photographed' ? gs.filter((g) => g.photographed > 0).length : gs.reduce((n, g) => n + g.documented.length, 0);
      return { cur: Math.min(cur, m.discover.count), target: m.discover.count };
    }
    if (m.stat) return { cur: Math.min(sv.stats[m.stat.key], m.stat.target), target: m.stat.target };
    return { cur: 0, target: 1 };
  }
  checkAuto() {
    for (const m of MISSIONS) {
      if (m.kind === 'photo' || this.save.missions[m.id]?.done || this.level < m.minLevel) continue;
      const pr = this.missionProgress(m);
      if (pr.cur >= pr.target) this.completeMission(m);
    }
  }
  completeMission(m: MissionDef, photoId?: string) {
    this.save.missions[m.id] = { done: true, photo: photoId };
    this.addCredits(m.credits);
    this.toast('rare', `Assignment complete: ${m.title}`, `+${m.credits} credits, +${m.xp} XP`, 6500);
    this.addXp(m.xp);
    this.collectionCache = null;
    this.checkAchievements();
    this.persist(true); this.notify();
  }
  submit(m: MissionDef, photoId: string) {
    const p = this.photos.find((x) => x.id === photoId);
    if (!p || !m.req || photoMatches(m.req, p) < 0 || this.save.missions[m.id]?.done) return false;
    this.completeMission(m, photoId);
    return true;
  }
  buy(kind: 'bodies' | 'lenses' | 'upgrades', id: string) {
    const list: { id: string; price: number; level: number; name: string }[] = kind === 'bodies' ? BODIES : kind === 'lenses' ? LENSES : UPGRADES;
    const it = list.find((x) => x.id === id);
    if (!it || this.save.owned[kind].includes(id) || this.save.credits < it.price || this.level < it.level) return false;
    this.save.credits -= it.price;
    this.save.owned[kind].push(id);
    this.toast('good', `Purchased: ${it.name}`);
    this.persist(true); this.notify();
    return true;
  }
  equip(kind: 'body' | 'lens', id: string) {
    if (kind === 'body') this.save.cam.body = id; else this.save.cam.lens = id;
    this.persist(true); this.notify();
  }
  has(up: string) { return this.save.owned.upgrades.includes(up); }

  /** Stage 7 — evaluate all achievements against the current save, caching
   *  the full roster and the set of unlocked ids. */
  refreshAchievements(): AchievementResult[] {
    const results = evaluateAchievements(this.save, SPECIES, { missionsTotal: MISSIONS.length, poiTotal: POI_COUNT });
    this.achievementCache = results;
    this.unlockedAchievements = new Set(results.filter((a) => a.unlocked).map((a) => a.id));
    return results;
  }

  /** Stage 7 — check for newly-unlocked achievements and toast them. Called
   *  after meaningful progress. Returns the ids newly unlocked this call. */
  checkAchievements(): string[] {
    const prev = this._prevUnlocked ?? new Set<string>();
    const results = this.refreshAchievements();
    const newly: string[] = [];
    for (const a of results) {
      if (a.unlocked && !prev.has(a.id)) newly.push(a.id);
    }
    this._prevUnlocked = new Set(this.unlockedAchievements);
    for (const id of newly) {
      const a = results.find((x) => x.id === id);
      if (a) this.toast('rare', `Achievement: ${a.name}`, a.desc, 6000);
    }
    if (newly.length) this.notify();
    return newly;
  }
  private _prevUnlocked: Set<string> | null = null;

  /** Stage 7 — collection completion across all categories (cached). */
  collection(): CollectionProgress {
    if (!this.collectionCache) {
      this.collectionCache = collectionProgress(this.save, SPECIES, POI_COUNT);
    }
    return this.collectionCache;
  }

  /** Stage 7 — validate the current save's structural integrity. */
  saveHealth(): SaveHealth {
    return checkSaveHealth(this.save);
  }
}

export const POI_TYPES: Record<string, POIType> = {};
export const store = new Store();
export function useStore() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}

// ---------- HUD (high-frequency) store ----------
export interface HudState {
  raised: number; paused: boolean; fps: number; hour: number; day: number; weather: string; temp: number; heading: number; x: number; z: number; biome: string; alt: number;
  stamina: number; health: number; breath: number; crouch: boolean; sprint: boolean; noise: number;
  cam: { focal: number; aperture: number; shutter: number; iso: number; ev: number; wb: string; af: boolean; focus: number; drive: string; stab: boolean; lens: string; body: string; evErr: number; shots: number; fov: number; dofNear: number; dofFar: number; burst: boolean };
  af: { x: number; y: number; locked: boolean; has: boolean; name: string; dist: number; w: number; h: number };
  prompt: string | null; objective: string | null; nearPoi: string | null; windDir: number; windSpeed: number; stealth: number; stealthLabel: string; alerts: number; flash: number; fade: number; hurt: number; perfScale: number; perfTier: string;
  poiList: { id: string; name: string; type: string; bearing: number; dist: number }[];
  subjects: { x: number; y: number; name: string }[];
}
let hudState: HudState | null = null;
const hudL = new Set<() => void>();
export const hud = {
  get: () => hudState as HudState,
  set: (s: HudState) => { hudState = s; hudL.forEach((l) => l()); },
  sub: (l: () => void) => { hudL.add(l); return () => { hudL.delete(l); }; },
};
export function useHud(): HudState | null {
  return useSyncExternalStore(hud.sub, hud.get);
}

// ---------- IndexedDB for photos ----------
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('wildframe', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
function isQuotaError(e: unknown): boolean {
  // Safari/Firefox name the error differently; code 22 is the standard
  // DOMException code for quota exceeded.
  return !!e && typeof e === 'object' && ((e as { name?: string }).name === 'QuotaExceededError' || (e as { code?: number }).code === 22);
}

/**
 * Best-effort recovery when IndexedDB is full: drop the lowest-value
 * photographs (never favourites or the photo being saved) until the write
 * fits, then retry once. Progress is surfaced as a toast so the player knows
 * why photos are disappearing.
 */
async function putWithQuotaRecovery(p: PhotoRecord): Promise<boolean> {
  try {
    const d = await db();
    d.transaction('photos', 'readwrite').objectStore('photos').put(p);
    return true;
  } catch (e) {
    if (!isQuotaError(e)) return false;
    // Cull candidates: unsold, non-favourite, lowest value first.
    const candidates = store.photos
      .filter((x) => x.id !== p.id && !x.fav && !x.sold)
      .sort((a, b) => a.value - b.value);
    for (const c of candidates) {
      store.photos = store.photos.filter((x) => x.id !== c.id);
      for (const g of Object.values(store.save.guide)) if (g.bestId === c.id) g.bestId = undefined;
      try { await deleteDb(c.id); } catch { /* best effort */ }
      store.notify();
      try {
        const d = await db();
        d.transaction('photos', 'readwrite').objectStore('photos').put(p);
        return true;
      } catch (e2) {
        if (!isQuotaError(e2)) return false;
      }
    }
    store.toast('warn', 'Storage full', 'Photo storage is full — oldest low-value photos were removed to save new ones.');
    return false;
  }
}

export async function saveDb(p: PhotoRecord) { try { await putWithQuotaRecovery(p); } catch { /* ignore */ } }
export async function deleteDb(id: string) { try { const d = await db(); d.transaction('photos', 'readwrite').objectStore('photos').delete(id); } catch { /* ignore */ } }
export async function loadPhotos() {
  try {
    const d = await db();
    return await new Promise<PhotoRecord[]>((res) => {
      const r = d.transaction('photos').objectStore('photos').getAll();
      r.onsuccess = () => res((r.result as PhotoRecord[]).sort((a, b) => b.t - a.t));
      r.onerror = () => res([]);
    });
  } catch { return []; }
}
export async function clearDb() { try { const d = await db(); d.transaction('photos', 'readwrite').objectStore('photos').clear(); } catch { /* ignore */ } }
export async function initStore() { store.photos = await loadPhotos(); store.notify(); }
