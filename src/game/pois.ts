import * as THREE from 'three';
import { Terrain, WL, HALF } from './terrain';
import { conifer, oak, rock } from './vegetation';

export type POIType = 'station' | 'camp' | 'lookout' | 'hidden' | 'landmark';
export interface POI { id: string; name: string; type: POIType; x: number; z: number; y: number; desc: string; radius: number; known: boolean }

const SPECS: { id: string; name: string; type: POIType; x: number; z: number; desc: string; high?: number }[] = [
  { id: 'station', name: 'Aspen Ridge Ranger Station', type: 'station', x: -30, z: 90, desc: 'Your home base. Rangers keep a radio and a warm stove here.' },
  { id: 'meadow', name: 'Meadow Camp', type: 'camp', x: 230, z: -110, desc: 'A quiet camp on the grassy slopes above the lake.' },
  { id: 'pine', name: 'Pinewood Camp', type: 'camp', x: -430, z: -80, desc: 'Tents beneath towering conifers. Elk are often heard at dusk.' },
  { id: 'marsh', name: 'Marsh Camp', type: 'camp', x: -330, z: 360, desc: 'Raised boardwalk camp on the edge of the wetlands.' },
  { id: 'highland', name: 'Highland Camp', type: 'camp', x: 80, z: -540, desc: 'The last camp before the alpine wilderness.' },
  { id: 'eagle', name: 'Eagle Point', type: 'lookout', x: 260, z: -690, desc: 'A windswept summit with views over the entire reserve.', high: 140 },
  { id: 'overlook', name: 'Savanna Overlook', type: 'lookout', x: 520, z: 480, desc: 'A rocky rise overlooking the open plains.', high: 150 },
  { id: 'lakeview', name: 'Lakeview Tower', type: 'lookout', x: 340, z: -55, desc: 'A wooden observation tower on the northern lake shore.' },
  { id: 'firetower', name: 'Old Fire Tower', type: 'landmark', x: -240, z: 640, desc: 'A decommissioned fire tower, now home to swallows.' },
  { id: 'falls', name: 'Hidden Falls', type: 'hidden', x: -125, z: -640, desc: 'A secluded waterfall at the source of the river.' },
  { id: 'cave', name: 'Whisper Cave', type: 'hidden', x: -700, z: -560, desc: 'A cave mouth in the northern cliffs. Wind whistles from within.', high: 90 },
  { id: 'grove', name: 'Ancient Grove', type: 'hidden', x: -640, z: 120, desc: 'Giant trees older than the reserve itself.' },
  { id: 'hide', name: 'Heron Hide', type: 'hidden', x: -520, z: 470, desc: 'A birdwatcher\'s hide overlooking the reed beds.' },
  { id: 'stones', name: 'Standing Stones', type: 'hidden', x: 640, z: 150, desc: 'A ring of ancient stones in the badlands.' },
  { id: 'cairn', name: 'Frost Cairn', type: 'hidden', x: 430, z: -770, desc: 'A lonely cairn marking the roof of the reserve.', high: 80 },
];

/** Total number of discoverable locations (used by long-term collection/achievement tracking). */
export const POI_COUNT = SPECS.length;

function findSpot(t: Terrain, x: number, z: number, high = 0) {
  let best = { x, z, s: -1e9 };
  const R = high || 70;
  for (let r = 0; r <= R; r += high ? 10 : 6) {
    const n = r === 0 ? 1 : Math.ceil(r / 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) > HALF - 60 || Math.abs(pz) > HALF - 60) continue;
      const h = t.height(px, pz), sl = t.slope(px, pz);
      if (h < WL + 1.5 || t.depth(px, pz) > 0) continue;
      const s = high ? h - sl * 20 : -r - sl * 60;
      if (!high && sl > 0.3) continue;
      if (s > best.s) best = { x: px, z: pz, s };
    }
    if (!high && best.s > -1e8) break;
  }
  return best;
}

export function buildPOIs(t: Terrain, scene: THREE.Scene) {
  const pois: POI[] = [];
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a30, roughness: 0.9 });
  const woodD = new THREE.MeshStandardMaterial({ color: 0x3e2b1c, roughness: 0.9 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x777470, roughness: 0.95 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x6b2d22, roughness: 0.8 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: new THREE.Color(1, 0.7, 0.3), emissiveIntensity: 0, roughness: 0.5 });
  const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.2, 0.3) });
  const tentM = [0xc8641e, 0x5b7a3a, 0x3c5a8a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide }));
  const fires: THREE.Object3D[] = [];
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; return b;
  };
  const tent = (m: THREE.Material, x: number, z: number, ry: number) => {
    const g = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.7, 4, 1, true), m);
    g.rotation.y = Math.PI / 4 + ry; g.scale.z = 1.35; g.position.set(x, 0.85, z); g.castShadow = true;
    return g;
  };
  const tower = (h: number) => {
    const g = new THREE.Group();
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, h, 6), wood); l.position.set(x * (1 + 0.0), h / 2 - 1, z); l.castShadow = true; g.add(l);
    }
    for (let y = 2; y < h - 1; y += 3) {
      g.add(box(3.3, 0.12, 0.12, woodD, 0, y, 1.5), box(3.3, 0.12, 0.12, woodD, 0, y, -1.5), box(0.12, 0.12, 3.3, woodD, 1.5, y, 0), box(0.12, 0.12, 3.3, woodD, -1.5, y, 0));
    }
    g.add(box(4, 0.25, 4, wood, 0, h - 1, 0));
    g.add(box(4, 0.1, 0.1, woodD, 0, h - 0.0, 2), box(4, 0.1, 0.1, woodD, 0, h - 0.0, -2), box(0.1, 0.1, 4, woodD, 2, h, 0), box(0.1, 0.1, 4, woodD, -2, h, 0));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.6, 1.6, 4), roofM); roof.rotation.y = Math.PI / 4; roof.position.y = h + 2.4; roof.castShadow = true; g.add(roof);
    for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 5), woodD); p.position.set(x, h + 0.9, z); g.add(p); }
    return g;
  };
  const campfire = (g: THREE.Group, x: number, z: number) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28;
      const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), stone); r.position.set(x + Math.cos(a) * 0.7, 0.12, z + Math.sin(a) * 0.7); g.add(r);
    }
    for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1, 5), woodD); l.rotation.z = 1.2; l.rotation.y = i * 2.1; l.position.set(x, 0.18, z); g.add(l); }
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.9, 6), flameM); f.position.set(x, 0.55, z); g.add(f);
    f.userData.fire = true; fires.push(f);
  };

  for (const s of SPECS) {
    const spot = findSpot(t, s.x, s.z, s.high || 0);
    const y = t.height(spot.x, spot.z);
    const poi: POI = { id: s.id, name: s.name, type: s.type, x: spot.x, z: spot.z, y, desc: s.desc, radius: s.type === 'hidden' ? 20 : 28, known: s.type !== 'hidden' };
    pois.push(poi);
    const g = new THREE.Group();
    g.position.set(spot.x, y, spot.z);
    g.rotation.y = Math.random() * 6;
    switch (s.id) {
      case 'station': {
        g.add(box(8, 3.2, 5.5, wood, 0, 1.6, 0), box(8, 1.5, 0.3, wood, 0, 0.0, 0));
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 5.2, 2.0, 4), roofM); roof.rotation.y = Math.PI / 4; roof.scale.set(1.0, 1, 0.75); roof.position.y = 4.2; roof.castShadow = true; g.add(roof);
        g.add(box(1.0, 2.0, 0.1, woodD, 0, 1.0, 2.78), box(1.4, 1.0, 0.1, glow, -2.4, 1.9, 2.78), box(1.4, 1.0, 0.1, glow, 2.4, 1.9, 2.78), box(8.4, 0.2, 2, wood, 0, 0.1, 3.8));
        g.add(box(0.15, 8, 0.15, woodD, 5.5, 4, 3), box(1.6, 1.0, 0.04, new THREE.MeshStandardMaterial({ color: 0x2f7a3a }), 6.3, 7.3, 3));
        campfire(g, -6, 4);
        g.add(tent(tentM[1], 7, -3, 0.3));
        break;
      }
      case 'meadow': case 'pine': case 'marsh': case 'highland': {
        g.add(tent(tentM[0], 4, 0, 0.2), tent(tentM[1], -3.5, 3, 1), tent(tentM[2], -2, -4, 2));
        campfire(g, 0, 0.5);
        g.add(box(2.2, 0.35, 0.5, wood, 2, 0.4, 3), box(0.5, 0.4, 2, wood, -2.4, 0.2, 0.5));
        g.add(box(0.15, 4, 0.15, woodD, 7, 2, 0), box(1.0, 0.7, 0.03, new THREE.MeshStandardMaterial({ color: 0xcc3a2a }), 7.5, 3.5, 0));
        break;
      }
      case 'eagle': case 'overlook': case 'lakeview': g.add(tower(s.id === 'lakeview' ? 9 : 6)); break;
      case 'firetower': { const tw = tower(15); tw.scale.set(1.2, 1, 1.2); g.add(tw); break; }
      case 'falls': {
        const cl = document.createElement('canvas'); cl.width = 64; cl.height = 256;
        const cx = cl.getContext('2d')!; const gr = cx.createLinearGradient(0, 0, 0, 256);
        for (let i = 0; i < 40; i++) { cx.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.6})`; cx.fillRect(Math.random() * 60, Math.random() * 256, 2 + Math.random() * 3, 30 + Math.random() * 80); }
        void gr;
        const tx = new THREE.CanvasTexture(cl); tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 14), new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.75, color: new THREE.Color(0.8, 0.9, 1), side: THREE.DoubleSide, depthWrite: false, fog: true }));
        m.position.set(0, 6, 0); g.add(m); (g as any).userData.falls = tx;
        for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(rock(), stone); r.scale.setScalar(1.5 + Math.random() * 2.5); r.position.set((Math.random() - 0.5) * 12, 0.5, (Math.random() - 0.5) * 6 + 2); g.add(r); }
        break;
      }
      case 'cave': {
        for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; const r = new THREE.Mesh(rock(), stone); r.scale.set(2.6, 3.2, 2.6); r.position.set(Math.cos(a) * 5, Math.sin(a) * 5 + 0.5, 0); g.add(r); }
        const d = new THREE.Mesh(new THREE.CircleGeometry(4.3, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x020202, side: THREE.DoubleSide })); d.position.set(0, 0.4, 0.1); g.add(d);
        break;
      }
      case 'grove': {
        const cg = conifer(), og = oak();
        const mm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * 6.28 + 0.3, tr = new THREE.Mesh(i % 2 ? og : cg, mm);
          tr.position.set(Math.cos(a) * 11, -0.3, Math.sin(a) * 11); tr.scale.setScalar(2.6 + Math.random()); tr.castShadow = true; g.add(tr);
        }
        break;
      }
      case 'hide': {
        g.add(box(4, 0.2, 3, woodD, 0, 0.1, 0), box(0.15, 2.4, 0.15, wood, -1.9, 1.2, -1.4), box(0.15, 2.4, 0.15, wood, 1.9, 1.2, -1.4), box(4, 1.2, 0.12, wood, 0, 1.2, -1.45), box(0.12, 1.6, 3, wood, -1.95, 1.2, 0), box(0.12, 1.6, 3, wood, 1.95, 1.2, 0));
        const r = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 3.8), roofM); r.position.set(0, 2.5, 0); r.rotation.x = 0.1; g.add(r);
        break;
      }
      case 'stones': {
        for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; const b = box(1.0, 3.5 + Math.random() * 1.5, 0.6, stone, Math.cos(a) * 7, 1.6, Math.sin(a) * 7); b.rotation.y = -a; b.rotation.z = (Math.random() - 0.5) * 0.15; g.add(b); }
        g.add(box(2.2, 0.8, 1.2, stone, 0, 0.4, 0));
        break;
      }
      case 'cairn': {
        for (let i = 0; i < 6; i++) { const r = new THREE.Mesh(rock(), stone); r.scale.set(1.1 - i * 0.14, 0.45, 1.1 - i * 0.14); r.position.y = 0.3 + i * 0.5; r.rotation.y = i; g.add(r); }
        const cols = [0xd83a3a, 0x3a7ad8, 0xe8c23a, 0xffffff, 0x3aa84a];
        cols.forEach((c, i) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); f.position.set(1 + i * 0.7, 2.6 - i * 0.06, 0); g.add(f); });
        g.add(box(0.1, 0.1, 5, woodD, 2.2, 2.9, 0));
        break;
      }
    }
    scene.add(g);
    (poi as any).group = g;
  }
  return { pois, glow, fires };
}
