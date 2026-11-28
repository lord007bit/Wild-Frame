import { Biome } from './terrain';

export interface QuadSpec {
  kind: 'quad';
  L: number; H: number; W: number; legL: number; legT: number;
  neckL: number; neckA: number; headL: number; headW: number; snoutL: number; snoutW: number; headPitch: number;
  earL: number; earW: number; earType: 'point' | 'round' | 'long' | 'flap' | 'none';
  tail: 'thin' | 'tuft' | 'bushy' | 'stub' | 'long' | 'rope'; tailL: number;
  main: number; belly: number; dark: number; accent: number;
  pattern?: 'stripes' | 'spots' | 'patches';
  antlers?: boolean; horns?: 'goat' | 'bison'; mane?: boolean; hump?: boolean; trunk?: boolean; tusks?: boolean; ossicones?: boolean;
  socks?: boolean; rump?: boolean; saddle?: boolean; paws?: boolean; manePatch?: boolean; fluff?: number;
}
export interface BirdSpec {
  kind: 'bird';
  bodyL: number; bodyH: number; neckL: number; neckA: number; headL: number; beakL: number; legL: number; span: number; chord: number; tailL: number;
  main: number; belly: number; head: number; beak: number; wing: number; tail: number; legs: number; hook?: boolean; crest?: boolean; flat?: boolean;
}

export interface SpeciesDef {
  id: string; name: string; latin: string; desc: string; kind: 'mammal' | 'bird' | 'small';
  diet: 'herbivore' | 'carnivore' | 'omnivore' | 'piscivore' | 'insectivore';
  habitats: Biome[]; count: number; group: [number, number]; rarity: number; value: number;
  walk: number; run: number; turn: number; sight: number; hear: number; smell: number; fov: number; skittish: number; danger: number; flightDist: number;
  activity: 'diurnal' | 'nocturnal' | 'crepuscular';
  prey: string[]; fear: string[]; call: string;
  flier?: boolean; swimmer?: boolean; semi?: boolean; climber?: boolean; hop?: boolean; pack?: boolean;
  homeR: number; maxSlope: number; behaviors: string[]; scale: number;
  morph?: { name: string; kind: 'white' | 'black' | 'gold' };
  model: QuadSpec | BirdSpec;
}

const { Grass: G, Forest: F, Wetland: W, Rock: R, Alpine: A, Water: WT } = Biome;

export const BEHAVIORS: Record<string, { label: string; mult: number }> = {
  idle: { label: 'Standing', mult: 1.0 }, graze: { label: 'Grazing', mult: 1.3 }, walk: { label: 'Walking', mult: 1.2 }, run: { label: 'Running', mult: 1.8 },
  drink: { label: 'Drinking', mult: 1.7 }, rest: { label: 'Resting', mult: 1.0 }, sleep: { label: 'Sleeping', mult: 1.1 }, alert: { label: 'Alert', mult: 1.6 },
  flee: { label: 'Fleeing', mult: 1.9 }, hunt: { label: 'Hunting', mult: 3.2 }, stalk: { label: 'Stalking', mult: 2.8 }, feed: { label: 'Feeding on Kill', mult: 2.6 },
  fish: { label: 'Fishing', mult: 2.7 }, fight: { label: 'Territorial Fight', mult: 2.9 }, call: { label: 'Calling', mult: 2.3 }, play: { label: 'Playing', mult: 2.4 },
  fly: { label: 'In Flight', mult: 1.9 }, soar: { label: 'Soaring', mult: 1.8 }, dive: { label: 'Hunting Dive', mult: 3.4 }, swim: { label: 'Swimming', mult: 1.6 },
  bathe: { label: 'Bathing', mult: 2.1 }, wade: { label: 'Wading', mult: 1.4 }, preen: { label: 'Preening', mult: 1.7 }, dabble: { label: 'Dabbling', mult: 1.7 },
  forage: { label: 'Foraging', mult: 1.3 }, perch: { label: 'Perched', mult: 1.1 }, investigate: { label: 'Investigating', mult: 1.5 }, charge: { label: 'Charging', mult: 2.2 },
  strike: { label: 'Striking Prey', mult: 3.0 },
};

export const SPECIES: SpeciesDef[] = [
  {
    id: 'elk', name: 'Bull Elk', latin: 'Cervus canadensis', kind: 'mammal', diet: 'herbivore', habitats: [F, G, A], count: 22, group: [3, 7], rarity: 2, value: 90,
    walk: 1.3, run: 11, turn: 3, sight: 130, hear: 100, smell: 170, fov: 5, skittish: 0.7, danger: 0, flightDist: 38, activity: 'crepuscular', prey: [], fear: ['wolf', 'bear'], call: 'elk',
    homeR: 160, maxSlope: 0.8, scale: 1, behaviors: ['graze', 'drink', 'call', 'alert', 'flee', 'rest', 'fight', 'walk', 'play'],
    desc: 'Majestic forest deer. Bulls bugle at dawn and dusk and clash antlers over territory.', morph: { name: 'Ghost Stag', kind: 'white' },
    model: { kind: 'quad', L: 1.9, H: 0.72, W: 0.52, legL: 1.0, legT: 0.14, neckL: 0.8, neckA: 1.0, headL: 0.5, headW: 0.26, snoutL: 0.22, snoutW: 0.16, headPitch: 0.55, earL: 0.2, earW: 0.07, earType: 'point', tail: 'stub', tailL: 0.14, main: 0x7a5236, belly: 0xb09a7c, dark: 0x1c1410, accent: 0xd8c8a4, antlers: true, rump: true, socks: false, manePatch: true },
  },
  {
    id: 'zebra', name: 'Plains Zebra', latin: 'Equus quagga', kind: 'mammal', diet: 'herbivore', habitats: [G], count: 28, group: [5, 10], rarity: 1, value: 45,
    walk: 1.4, run: 13, turn: 3.5, sight: 140, hear: 100, smell: 120, fov: 5.2, skittish: 0.75, danger: 0, flightDist: 42, activity: 'diurnal', prey: [], fear: ['lion'], call: 'zebra',
    homeR: 220, maxSlope: 0.6, scale: 1, behaviors: ['graze', 'drink', 'alert', 'flee', 'rest', 'play', 'walk'],
    desc: 'Striped herds of the savanna. Their stripes confuse predators and every pattern is unique.', morph: { name: 'Golden Zebra', kind: 'gold' },
    model: { kind: 'quad', L: 1.7, H: 0.62, W: 0.42, legL: 0.85, legT: 0.11, neckL: 0.62, neckA: 0.85, headL: 0.5, headW: 0.2, snoutL: 0.24, snoutW: 0.15, headPitch: 0.65, earL: 0.14, earW: 0.05, earType: 'point', tail: 'thin', tailL: 0.6, main: 0xeeeae0, belly: 0xf2efe6, dark: 0x111111, accent: 0x111111, pattern: 'stripes', manePatch: true },
  },
  {
    id: 'bison', name: 'American Bison', latin: 'Bison bison', kind: 'mammal', diet: 'herbivore', habitats: [G], count: 16, group: [4, 8], rarity: 2, value: 85,
    walk: 1.0, run: 9, turn: 2.2, sight: 70, hear: 90, smell: 160, fov: 5, skittish: 0.3, danger: 0.55, flightDist: 18, activity: 'diurnal', prey: [], fear: ['wolf'], call: 'bison',
    homeR: 200, maxSlope: 0.6, scale: 1, behaviors: ['graze', 'drink', 'rest', 'fight', 'alert', 'walk', 'play'],
    desc: 'Massive grazers of the open plains. Bulls wrestle during rut and can be dangerous up close.', morph: { name: 'White Bison', kind: 'white' },
    model: { kind: 'quad', L: 2.0, H: 0.95, W: 0.75, legL: 0.72, legT: 0.17, neckL: 0.42, neckA: 0.25, headL: 0.6, headW: 0.4, snoutL: 0.24, snoutW: 0.28, headPitch: 0.9, earL: 0.1, earW: 0.06, earType: 'round', tail: 'tuft', tailL: 0.5, main: 0x4a3426, belly: 0x362619, dark: 0x120d09, accent: 0x6b4b36, hump: true, horns: 'bison', saddle: true, fluff: 1 },
  },
  {
    id: 'giraffe', name: 'Reticulated Giraffe', latin: 'Giraffa reticulata', kind: 'mammal', diet: 'herbivore', habitats: [G], count: 7, group: [2, 4], rarity: 3, value: 180,
    walk: 1.6, run: 14, turn: 2, sight: 240, hear: 100, smell: 100, fov: 5, skittish: 0.5, danger: 0, flightDist: 55, activity: 'diurnal', prey: [], fear: ['lion'], call: 'giraffe',
    homeR: 260, maxSlope: 0.5, scale: 1, behaviors: ['graze', 'drink', 'alert', 'walk', 'rest', 'flee'],
    desc: 'The tallest animal on Earth, browsing acacia crowns across the savanna.',
    model: { kind: 'quad', L: 1.7, H: 0.78, W: 0.45, legL: 2.0, legT: 0.13, neckL: 2.2, neckA: 1.18, headL: 0.5, headW: 0.2, snoutL: 0.24, snoutW: 0.14, headPitch: 0.8, earL: 0.17, earW: 0.06, earType: 'point', tail: 'tuft', tailL: 0.8, main: 0xd4a85c, belly: 0xe8d4a8, dark: 0x6a3d1e, accent: 0x3a2a1a, pattern: 'patches', ossicones: true },
  },
  {
    id: 'elephant', name: 'African Elephant', latin: 'Loxodonta africana', kind: 'mammal', diet: 'herbivore', habitats: [G, W], count: 8, group: [3, 5], rarity: 3, value: 200,
    walk: 1.3, run: 6.5, turn: 1.6, sight: 60, hear: 130, smell: 260, fov: 4.8, skittish: 0.1, danger: 0.8, flightDist: 12, activity: 'diurnal', prey: [], fear: [], call: 'elephant', semi: true,
    homeR: 260, maxSlope: 0.5, scale: 1, behaviors: ['graze', 'drink', 'bathe', 'call', 'play', 'rest', 'alert', 'walk', 'charge'],
    desc: 'Gentle giants living in close family herds. Protective of calves, they will charge intruders.',
    model: { kind: 'quad', L: 3.0, H: 1.75, W: 1.45, legL: 1.55, legT: 0.42, neckL: 0.35, neckA: 0.2, headL: 1.1, headW: 0.85, snoutL: 0.3, snoutW: 0.4, headPitch: 0.25, earL: 1.15, earW: 0.05, earType: 'flap', tail: 'rope', tailL: 0.9, main: 0x8c8780, belly: 0x9a958d, dark: 0x3a3632, accent: 0xe8e0cc, trunk: true, tusks: true, socks: false },
  },
  {
    id: 'lion', name: 'African Lion', latin: 'Panthera leo', kind: 'mammal', diet: 'carnivore', habitats: [G], count: 8, group: [2, 4], rarity: 3, value: 220,
    walk: 1.4, run: 16, turn: 4, sight: 170, hear: 130, smell: 130, fov: 2.4, skittish: 0.15, danger: 0.9, flightDist: 8, activity: 'crepuscular', prey: ['zebra', 'bison', 'elk'], fear: [], call: 'lion', pack: true,
    homeR: 240, maxSlope: 0.6, scale: 1, behaviors: ['hunt', 'stalk', 'feed', 'rest', 'sleep', 'call', 'play', 'walk', 'drink', 'alert'],
    desc: 'Apex predator of the savanna. Prides hunt together, most often at dusk and dawn.', morph: { name: 'White Lion', kind: 'white' },
    model: { kind: 'quad', L: 1.45, H: 0.58, W: 0.45, legL: 0.62, legT: 0.17, neckL: 0.28, neckA: 0.5, headL: 0.42, headW: 0.34, snoutL: 0.18, snoutW: 0.2, headPitch: 0.35, earL: 0.08, earW: 0.07, earType: 'round', tail: 'tuft', tailL: 0.85, main: 0xc4965a, belly: 0xdcc59a, dark: 0x1b1008, accent: 0x4a2a14, mane: true, paws: true },
  },
  {
    id: 'wolf', name: 'Grey Wolf', latin: 'Canis lupus', kind: 'mammal', diet: 'carnivore', habitats: [F, A, G], count: 8, group: [3, 5], rarity: 3, value: 190,
    walk: 1.7, run: 15, turn: 5, sight: 150, hear: 160, smell: 220, fov: 2.6, skittish: 0.5, danger: 0.45, flightDist: 32, activity: 'crepuscular', prey: ['elk', 'rabbit', 'goat'], fear: [], call: 'wolf', pack: true,
    homeR: 260, maxSlope: 0.9, scale: 1, behaviors: ['hunt', 'stalk', 'feed', 'call', 'rest', 'play', 'walk', 'alert', 'investigate'],
    desc: 'Intelligent pack hunters. Their haunting howls carry for kilometres through the forest.', morph: { name: 'Shadow Wolf', kind: 'black' },
    model: { kind: 'quad', L: 1.0, H: 0.38, W: 0.26, legL: 0.58, legT: 0.09, neckL: 0.24, neckA: 0.7, headL: 0.3, headW: 0.18, snoutL: 0.15, snoutW: 0.09, headPitch: 0.35, earL: 0.1, earW: 0.06, earType: 'point', tail: 'bushy', tailL: 0.45, main: 0x7d7a74, belly: 0xc9c2b4, dark: 0x1a1816, accent: 0xd5cdbd, saddle: true, paws: true },
  },
  {
    id: 'bear', name: 'Brown Bear', latin: 'Ursus arctos', kind: 'mammal', diet: 'omnivore', habitats: [F, W], count: 4, group: [1, 1], rarity: 4, value: 400,
    walk: 1.4, run: 11, turn: 2.6, sight: 80, hear: 120, smell: 280, fov: 3.2, skittish: 0.1, danger: 1, flightDist: 12, activity: 'diurnal', prey: [], fear: [], call: 'bear', semi: true,
    homeR: 300, maxSlope: 0.8, scale: 1, behaviors: ['fish', 'graze', 'drink', 'rest', 'call', 'walk', 'alert', 'charge', 'play'],
    desc: 'Solitary giants. Skilled anglers who wade into rivers to snatch salmon.', morph: { name: 'Spirit Bear', kind: 'white' },
    model: { kind: 'quad', L: 1.7, H: 0.88, W: 0.72, legL: 0.58, legT: 0.2, neckL: 0.3, neckA: 0.2, headL: 0.5, headW: 0.36, snoutL: 0.22, snoutW: 0.2, headPitch: 0.5, earL: 0.1, earW: 0.08, earType: 'round', tail: 'stub', tailL: 0.1, main: 0x5a3b26, belly: 0x4a3020, dark: 0x120b07, accent: 0x7a5538, hump: true, paws: true, fluff: 1 },
  },
  {
    id: 'goat', name: 'Mountain Goat', latin: 'Oreamnos americanus', kind: 'mammal', diet: 'herbivore', habitats: [R, A], count: 14, group: [3, 5], rarity: 2, value: 100,
    walk: 1.2, run: 9, turn: 4, sight: 140, hear: 90, smell: 100, fov: 5, skittish: 0.5, danger: 0, flightDist: 26, activity: 'diurnal', prey: [], fear: ['wolf', 'leopard'], call: 'goat', climber: true,
    homeR: 160, maxSlope: 2.4, scale: 1, behaviors: ['graze', 'fight', 'alert', 'rest', 'walk', 'flee', 'play'],
    desc: 'Sure-footed climbers of sheer cliffs. Males spar with sharp horns.',
    model: { kind: 'quad', L: 1.0, H: 0.46, W: 0.32, legL: 0.58, legT: 0.1, neckL: 0.3, neckA: 0.8, headL: 0.3, headW: 0.16, snoutL: 0.13, snoutW: 0.1, headPitch: 0.6, earL: 0.1, earW: 0.05, earType: 'point', tail: 'stub', tailL: 0.1, main: 0xf0ece2, belly: 0xe8e2d4, dark: 0x1a1a1a, accent: 0xdedacc, horns: 'goat', fluff: 1 },
  },
  {
    id: 'fox', name: 'Red Fox', latin: 'Vulpes vulpes', kind: 'small', diet: 'carnivore', habitats: [G, F], count: 7, group: [1, 1], rarity: 2, value: 110,
    walk: 1.1, run: 11, turn: 6, sight: 100, hear: 140, smell: 140, fov: 3.4, skittish: 0.6, danger: 0, flightDist: 24, activity: 'crepuscular', prey: ['rabbit'], fear: ['wolf'], call: 'fox',
    homeR: 160, maxSlope: 0.9, scale: 1, behaviors: ['hunt', 'stalk', 'feed', 'rest', 'play', 'walk', 'alert', 'investigate', 'call'],
    desc: 'Cunning and curious. Foxes pounce on prey hidden in the grass.',
    model: { kind: 'quad', L: 0.62, H: 0.24, W: 0.17, legL: 0.27, legT: 0.055, neckL: 0.14, neckA: 0.8, headL: 0.2, headW: 0.12, snoutL: 0.1, snoutW: 0.06, headPitch: 0.3, earL: 0.1, earW: 0.055, earType: 'point', tail: 'bushy', tailL: 0.42, main: 0xc2561e, belly: 0xf1ebe0, dark: 0x16100c, accent: 0xf6f0e6, socks: true, paws: true },
  },
  {
    id: 'rabbit', name: 'Cottontail Rabbit', latin: 'Sylvilagus floridanus', kind: 'small', diet: 'herbivore', habitats: [G, F], count: 24, group: [1, 3], rarity: 1, value: 40,
    walk: 0.8, run: 11, turn: 8, sight: 80, hear: 120, smell: 60, fov: 5.4, skittish: 0.9, danger: 0, flightDist: 14, activity: 'crepuscular', prey: [], fear: ['fox', 'wolf', 'eagle', 'lion'], call: 'rabbit', hop: true,
    homeR: 80, maxSlope: 0.9, scale: 1, behaviors: ['graze', 'alert', 'flee', 'rest', 'play', 'walk'],
    desc: 'Timid and quick. Constant prey for foxes, wolves and eagles.',
    model: { kind: 'quad', L: 0.36, H: 0.2, W: 0.15, legL: 0.12, legT: 0.045, neckL: 0.05, neckA: 0.8, headL: 0.12, headW: 0.09, snoutL: 0.05, snoutW: 0.05, headPitch: 0.3, earL: 0.14, earW: 0.035, earType: 'long', tail: 'tuft', tailL: 0.07, main: 0x8a7458, belly: 0xe0d8c8, dark: 0x1a1410, accent: 0xf2efe6 },
  },
  {
    id: 'hippo', name: 'Hippopotamus', latin: 'Hippopotamus amphibius', kind: 'mammal', diet: 'herbivore', habitats: [WT, W], count: 6, group: [2, 3], rarity: 3, value: 190,
    walk: 1.0, run: 7, turn: 1.8, sight: 70, hear: 90, smell: 100, fov: 4, skittish: 0.1, danger: 1, flightDist: 9, activity: 'nocturnal', prey: [], fear: [], call: 'hippo', semi: true, swimmer: true,
    homeR: 120, maxSlope: 0.4, scale: 1, behaviors: ['swim', 'bathe', 'rest', 'call', 'graze', 'alert', 'charge'],
    desc: 'Rest in the water by day and graze on land at night. Territorial and deadly.',
    model: { kind: 'quad', L: 2.9, H: 1.55, W: 1.5, legL: 0.5, legT: 0.34, neckL: 0.25, neckA: 0.1, headL: 1.0, headW: 0.78, snoutL: 0.4, snoutW: 0.7, headPitch: 0.3, earL: 0.14, earW: 0.08, earType: 'round', tail: 'stub', tailL: 0.2, main: 0x7a6a66, belly: 0xa88a80, dark: 0x2a2220, accent: 0xb09088 },
  },
  {
    id: 'leopard', name: 'Snow Leopard', latin: 'Panthera uncia', kind: 'mammal', diet: 'carnivore', habitats: [A, R], count: 2, group: [1, 1], rarity: 5, value: 900,
    walk: 1.3, run: 17, turn: 5, sight: 220, hear: 160, smell: 120, fov: 2.4, skittish: 0.8, danger: 0.3, flightDist: 55, activity: 'crepuscular', prey: ['goat', 'rabbit'], fear: [], call: 'leopard', climber: true,
    homeR: 200, maxSlope: 2.2, scale: 1, behaviors: ['hunt', 'stalk', 'feed', 'rest', 'walk', 'alert'],
    desc: 'The elusive ghost of the mountains. Few photographers ever see one.', morph: { name: 'Black Leopard', kind: 'black' },
    model: { kind: 'quad', L: 1.1, H: 0.4, W: 0.3, legL: 0.5, legT: 0.14, neckL: 0.22, neckA: 0.6, headL: 0.3, headW: 0.24, snoutL: 0.12, snoutW: 0.15, headPitch: 0.35, earL: 0.06, earW: 0.06, earType: 'round', tail: 'long', tailL: 1.0, main: 0xc9c6bd, belly: 0xeeebe4, dark: 0x25221f, accent: 0x6a6660, pattern: 'spots', paws: true },
  },
  {
    id: 'eagle', name: 'Bald Eagle', latin: 'Haliaeetus leucocephalus', kind: 'bird', diet: 'piscivore', habitats: [A, R, F, WT], count: 4, group: [1, 1], rarity: 4, value: 380,
    walk: 1.0, run: 6, turn: 2, sight: 400, hear: 80, smell: 20, fov: 3, skittish: 0.5, danger: 0, flightDist: 40, activity: 'diurnal', prey: ['rabbit'], fear: [], call: 'eagle', flier: true,
    homeR: 400, maxSlope: 1, scale: 1, behaviors: ['soar', 'fly', 'dive', 'fish', 'perch', 'call', 'preen'],
    desc: 'Master of the skies. Plunges from great heights to seize fish and small prey.',
    model: { kind: 'bird', bodyL: 0.78, bodyH: 0.3, neckL: 0.1, neckA: 0.9, headL: 0.17, beakL: 0.1, legL: 0.2, span: 2.1, chord: 0.42, tailL: 0.3, main: 0x3a2a1c, belly: 0x44301f, head: 0xf4f2ee, beak: 0xe8b82a, wing: 0x33261a, tail: 0xf4f2ee, legs: 0xe8b82a, hook: true },
  },
  {
    id: 'heron', name: 'Great Blue Heron', latin: 'Ardea herodias', kind: 'bird', diet: 'piscivore', habitats: [W, WT], count: 7, group: [1, 1], rarity: 2, value: 95,
    walk: 0.7, run: 4, turn: 3, sight: 120, hear: 80, smell: 10, fov: 4, skittish: 0.55, danger: 0, flightDist: 28, activity: 'diurnal', prey: [], fear: [], call: 'heron', flier: true, semi: true,
    homeR: 130, maxSlope: 0.5, scale: 1, behaviors: ['wade', 'strike', 'fly', 'preen', 'call', 'alert'],
    desc: 'Statuesque fisher of the wetlands, motionless until the lightning strike.',
    model: { kind: 'bird', bodyL: 0.62, bodyH: 0.2, neckL: 0.62, neckA: 1.3, headL: 0.16, beakL: 0.2, legL: 0.75, span: 1.75, chord: 0.32, tailL: 0.16, main: 0x7a8a9a, belly: 0xc2c8d0, head: 0xe8eaee, beak: 0xd8b04a, wing: 0x5a6a7a, tail: 0x6a7a8a, legs: 0x8a7a50, crest: true },
  },
  {
    id: 'duck', name: 'Mallard Duck', latin: 'Anas platyrhynchos', kind: 'bird', diet: 'omnivore', habitats: [WT], count: 16, group: [3, 6], rarity: 1, value: 35,
    walk: 0.6, run: 3, turn: 4, sight: 80, hear: 80, smell: 10, fov: 5, skittish: 0.7, danger: 0, flightDist: 20, activity: 'diurnal', prey: [], fear: [], call: 'duck', flier: true, swimmer: true,
    homeR: 120, maxSlope: 0.4, scale: 1, behaviors: ['swim', 'dabble', 'fly', 'preen', 'call', 'alert'],
    desc: 'Common dabbling ducks that upend to feed, and rise noisily when startled.',
    model: { kind: 'bird', bodyL: 0.5, bodyH: 0.22, neckL: 0.12, neckA: 1.0, headL: 0.12, beakL: 0.07, legL: 0.07, span: 0.88, chord: 0.2, tailL: 0.1, main: 0x8a7a6a, belly: 0xb8b0a0, head: 0x1e6a3a, beak: 0xe2b020, wing: 0x6a6258, tail: 0x2a2a2a, legs: 0xe08a20, flat: true },
  },
  {
    id: 'songbird', name: 'Mountain Bluebird', latin: 'Sialia currucoides', kind: 'bird', diet: 'insectivore', habitats: [F, G, W], count: 20, group: [4, 8], rarity: 1, value: 30,
    walk: 0.5, run: 2.5, turn: 8, sight: 60, hear: 60, smell: 5, fov: 5.4, skittish: 0.8, danger: 0, flightDist: 12, activity: 'diurnal', prey: [], fear: [], call: 'songbird', flier: true, hop: true,
    homeR: 90, maxSlope: 1, scale: 1, behaviors: ['forage', 'fly', 'perch', 'call', 'preen'],
    desc: 'Flashes of sky-blue darting between the meadow and the treeline.',
    model: { kind: 'bird', bodyL: 0.16, bodyH: 0.07, neckL: 0.02, neckA: 0.9, headL: 0.055, beakL: 0.025, legL: 0.04, span: 0.3, chord: 0.07, tailL: 0.08, main: 0x3a8ae0, belly: 0xb8d4ee, head: 0x4a98e8, beak: 0x1a1a1a, wing: 0x2a6ac8, tail: 0x2a6ac8, legs: 0x222222 },
  },
];

export const SP: Record<string, SpeciesDef> = Object.fromEntries(SPECIES.map((s) => [s.id, s]));
export const RARITY_LABEL = ['', 'Common', 'Uncommon', 'Rare', 'Very Rare', 'Legendary'];
