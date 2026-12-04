import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore, MISSIONS, photoMatches, levelInfo, MissionDef } from '../game/state';
import { SPECIES, SP, BEHAVIORS, RARITY_LABEL } from '../game/species';
import { BODIES, LENSES, UPGRADES, PhotoRecord } from '../game/photo';
import { BIOME_NAMES } from '../game/terrain';
import { engine } from '../game/engine';
import { fmtShutter } from '../game/util';
import { curateAll, primaryName } from '../game/curate';
import { Bar, Btn, Panel, Stars, gradeBg, gradeColor, money, clockStr } from './common';
import Controls from './Controls';

const TABS = [
  ['missions', 'Assignments'], ['guide', 'Field Guide'], ['gallery', 'Gallery'], ['gear', 'Equipment'], ['map', 'Map & GPS'], ['stats', 'Career'], ['help', 'Handbook'],
] as const;

export function Journal({ tab, setTab, onClose, openPhotoId }: { tab: string; setTab: (t: string) => void; onClose: () => void; openPhotoId: string | null }) {
  const st = useStore();
  const li = levelInfo(st.save.xp);
  return (
    <div className="fixed inset-0 z-40 flex flex-col text-white" style={{ background: 'linear-gradient(180deg,#0d1812 0%,#070c09 100%)' }}>
      <div className="flex items-center gap-4 px-6 pt-4 border-b border-white/10">
        <div className="text-xl font-black tracking-[0.2em] mr-4" style={{ fontFamily: 'Georgia, serif' }}>WILD<span className="text-amber-300">FRAME</span></div>
        <div className="flex gap-1 flex-1 overflow-x-auto">
          {TABS.map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`px-3 py-2.5 text-sm rounded-t-lg border-b-2 transition whitespace-nowrap ${tab === id ? 'border-amber-300 text-amber-200 bg-white/5' : 'border-transparent text-white/60 hover:text-white'}`}>{label}</button>
          ))}
        </div>
        <div className="text-right text-xs pb-2">
          <div className="text-amber-200 text-sm font-semibold">{money(st.save.credits)} cr</div>
          <div className="text-white/60">Level {li.level} · {li.cur}/{li.next} XP</div>
        </div>
        <Btn kind="primary" onClick={onClose} className="mb-2">Resume (Tab)</Btn>
      </div>
      <div className="flex-1 overflow-y-auto">
        {tab === 'missions' && <MissionsTab />}
        {tab === 'guide' && <GuideTab />}
        {tab === 'gallery' && <GalleryTab openId={openPhotoId} />}
        {tab === 'gear' && <GearTab />}
        {tab === 'map' && <MapTab />}
        {tab === 'stats' && <StatsTab />}
        {tab === 'help' && <HelpTab />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ missions
function MissionsTab() {
  const st = useStore();
  const [pick, setPick] = useState<MissionDef | null>(null);
  const lvl = st.level;
  const groups = ['Assignment', 'Contract', 'Challenge', 'Exploration', 'Collection'] as const;
  const done = MISSIONS.filter((m) => st.save.missions[m.id]?.done).length;
  return (
    <div className="max-w-6xl mx-auto p-6">
      <div className="flex items-end justify-between mb-4">
        <div><h2 className="text-2xl font-semibold">Mission Board</h2><p className="text-white/55 text-sm">Photo contracts are completed by submitting a qualifying photograph from your gallery. Exploration and collection goals complete automatically.</p></div>
        <div className="text-sm text-white/70">{done}/{MISSIONS.length} complete</div>
      </div>
      {groups.map((g) => {
        const list = MISSIONS.filter((m) => m.cat === g);
        return (
          <div key={g} className="mb-6">
            <div className="text-xs tracking-widest uppercase text-amber-300 mb-2">{g}s</div>
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
              {list.map((m) => {
                const d = st.save.missions[m.id]?.done, locked = m.minLevel > lvl;
                const pr = st.missionProgress(m);
                const matches = m.req && !d && !locked ? st.photos.filter((p) => photoMatches(m.req!, p) >= 0).length : 0;
                return (
                  <Panel key={m.id} className={`p-4 ${locked ? 'opacity-45' : ''} ${d ? 'border-emerald-400/30' : ''}`}>
                    <div className="flex justify-between items-start gap-2">
                      <div className="font-semibold">{d ? '✓ ' : ''}{m.title}</div>
                      <div className="text-[11px] text-amber-200 whitespace-nowrap">{money(m.credits)} cr · {m.xp} XP</div>
                    </div>
                    <div className="text-xs text-white/65 mt-1 min-h-[34px]">{m.brief}</div>
                    {locked && <div className="text-[11px] text-red-300 mt-2">Unlocks at level {m.minLevel}</div>}
                    {!locked && !d && m.kind !== 'photo' && (
                      <div className="mt-2"><Bar v={pr.cur / pr.target} color="bg-sky-400" /><div className="text-[11px] text-white/50 mt-1">{Math.floor(pr.cur)} / {pr.target} {m.stat?.label || ''}</div></div>
                    )}
                    {!locked && !d && m.kind === 'photo' && (
                      <div className="mt-2 flex items-center justify-between">
                        <span className={`text-[11px] ${matches ? 'text-emerald-300' : 'text-white/40'}`}>{matches ? `${matches} qualifying photo${matches > 1 ? 's' : ''}` : 'No qualifying photo yet'}</span>
                        <Btn kind={matches ? 'primary' : 'default'} disabled={!matches} onClick={() => setPick(m)} className="!py-1 !px-3 text-xs">Submit photo</Btn>
                      </div>
                    )}
                    {d && <div className="text-[11px] text-emerald-300 mt-2">Completed</div>}
                  </Panel>
                );
              })}
            </div>
          </div>
        );
      })}
      {pick && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-8" onClick={() => setPick(null)}>
          <div className="max-w-4xl w-full max-h-[80vh] overflow-y-auto rounded-xl bg-[#0d1812] border border-white/15 p-5" onClick={(e) => e.stopPropagation()}>
            <div className="text-lg font-semibold mb-1">Submit for: {pick.title}</div>
            <div className="text-xs text-white/60 mb-4">{pick.brief}</div>
            <div className="grid grid-cols-3 gap-3">
              {st.photos.filter((p) => photoMatches(pick.req!, p) >= 0).map((p) => (
                <button key={p.id} onClick={() => { st.submit(pick, p.id); setPick(null); }} className="relative rounded-lg overflow-hidden border border-white/15 hover:border-amber-300 text-left">
                  <img src={p.img} className="w-full h-28 object-cover" />
                  <div className={`absolute top-1 right-1 px-2 rounded ${gradeBg(p.grade)} font-bold`}>{p.grade}</div>
                  <div className="p-2 text-xs"><div className="font-semibold">{p.label}</div><div className="text-white/60">Score {p.score}</div></div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------ field guide
function GuideTab() {
  const st = useStore();
  const [sel, setSel] = useState(SPECIES[0].id);
  const sp = SP[sel];
  const g = st.save.guide[sel];
  const seen = !!g?.seen;
  const best = g?.bestId ? st.photos.find((p) => p.id === g.bestId) : undefined;
  const completed = SPECIES.filter((s) => st.save.guide[s.id]?.photographed).length;
  const discovered = SPECIES.filter((s) => st.save.guide[s.id]?.seen).length;
  return (
    <div className="max-w-7xl mx-auto p-6 grid lg:grid-cols-[1fr_440px] gap-6">
      <div>
        <div className="flex items-end justify-between mb-4">
          <div><h2 className="text-2xl font-semibold">Wildlife Field Guide</h2><p className="text-white/55 text-sm">Spot animals to discover them. Photograph them to complete entries and document behaviours.</p></div>
          <div className="text-sm text-white/70 text-right">Discovered {discovered}/{SPECIES.length}<br />Photographed {completed}/{SPECIES.length}</div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {SPECIES.map((s) => {
            const e = st.save.guide[s.id];
            const photo = e?.bestId ? st.photos.find((p) => p.id === e.bestId) : undefined;
            return (
              <button key={s.id} onClick={() => setSel(s.id)} className={`text-left rounded-xl overflow-hidden border transition ${sel === s.id ? 'border-amber-300' : 'border-white/10 hover:border-white/30'} bg-black/40`}>
                <div className="h-24 bg-gradient-to-br from-emerald-950 to-black flex items-center justify-center relative">
                  {photo ? <img src={photo.img} className="absolute inset-0 w-full h-full object-cover" /> : <div className="text-4xl opacity-30">{e?.seen ? '🐾' : '?'}</div>}
                  {e?.photographed ? <div className="absolute top-1 right-1 text-[10px] bg-emerald-500/80 rounded px-1.5">📷</div> : null}
                </div>
                <div className="p-2">
                  <div className="text-sm font-semibold">{e?.seen ? s.name : '??? Unknown species'}</div>
                  <Stars n={s.rarity} size={10} />
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <Panel className="p-5 h-fit lg:sticky lg:top-4">
        {!seen ? (
          <div className="text-center py-16 text-white/50"><div className="text-6xl mb-3">?</div>Undiscovered species.<div className="text-xs mt-2">Rarity: {RARITY_LABEL[sp.rarity]} · Habitat: {sp.habitats.map((h) => BIOME_NAMES[h]).join(', ')}</div></div>
        ) : (
          <>
            <div className="text-xl font-semibold">{sp.name}</div>
            <div className="text-xs italic text-white/50">{sp.latin}</div>
            <div className="my-2"><Stars n={sp.rarity} /> <span className="text-xs text-white/60 ml-2">{RARITY_LABEL[sp.rarity]}</span></div>
            {best ? <img src={best.img} className="w-full rounded-lg mb-2" /> : <div className="h-40 rounded-lg bg-black/40 flex items-center justify-center text-white/40 text-sm mb-2">No photograph yet</div>}
            {best && <div className="text-xs text-white/60 mb-2">Best photo: score {best.score} ({best.grade})</div>}
            <p className="text-sm text-white/75 mb-3">{sp.desc}</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-3">
              <Row k="Diet" v={sp.diet} /><Row k="Active" v={sp.activity} /><Row k="Danger" v={sp.danger > 0.7 ? 'Deadly' : sp.danger > 0.3 ? 'Dangerous' : 'Harmless'} />
              <Row k="Habitat" v={sp.habitats.map((h) => BIOME_NAMES[h].split(' ').pop()).join(', ')} /><Row k="Sightings" v={String(g.seen)} /><Row k="Photos" v={String(g.photographed)} />
              <Row k="Base value" v={`${sp.value} cr`} /><Row k="Social" v={sp.group[1] > 1 ? `Groups of ${sp.group[0]}–${sp.group[1]}` : 'Solitary'} />
            </div>
            <div className="text-[11px] tracking-widest text-amber-300 uppercase mb-1">Behaviours</div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {sp.behaviors.map((b) => {
                const doc = g.documented.includes(b), obs = g.observed.includes(b);
                const bd = BEHAVIORS[b];
                return <span key={b} className={`text-[11px] px-2 py-0.5 rounded-full border ${doc ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200' : obs ? 'border-sky-400/50 text-sky-200' : 'border-white/15 text-white/30'}`}>{doc ? '📷 ' : obs ? '👁 ' : ''}{obs || doc ? bd.label : '???'}</span>;
              })}
            </div>
            {sp.morph && <div className="text-xs"><span className="text-fuchsia-300">Rare morph ({g.morphs.length}/1):</span> {g.morphs.length ? g.morphs.join(', ') : '??? — rumoured to exist'}</div>}
            {g.last && <div className="text-[11px] text-white/45 mt-2">Last seen near ({Math.round(g.last.x)}, {Math.round(g.last.z)}) · {g.biomes.join(', ')}</div>}
          </>
        )}
      </Panel>
    </div>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between"><span className="text-white/45">{k}</span><span className="capitalize text-white/85 text-right">{v}</span></div>;

// ------------------------------------------------------------ gallery
function GalleryTab({ openId }: { openId: string | null }) {
  const st = useStore();
  const [filter, setFilter] = useState<'all' | 'fav' | 'unsold' | 'species'>('all');
  const [sort, setSort] = useState<'recent' | 'score' | 'value'>('recent');
  const [sel, setSel] = useState<string | null>(openId);
  const [slide, setSlide] = useState<{ ids: string[]; start: number } | null>(null);
  // Sync an externally-requested photo (openId) into local state during render.
  // React re-renders immediately without committing, avoiding a cascading effect.
  if (openId && sel !== openId) setSel(openId);
  const list = useMemo(() => {
    let l = st.photos.slice();
    if (filter === 'fav') l = l.filter((p) => p.fav);
    if (filter === 'unsold') l = l.filter((p) => !p.sold);
    if (filter === 'species') l = l.filter((p) => p.primary >= 0);
    if (sort === 'score') l.sort((a, b) => b.score - a.score);
    if (sort === 'value') l.sort((a, b) => b.value - a.value);
    return l;
  }, [st.photos, filter, sort, st.version]);
  const photo = sel ? st.photos.find((p) => p.id === sel) : undefined;
  const unsoldValue = st.photos.filter((p) => !p.sold).reduce((n, p) => n + p.value, 0);
  const curated = useMemo(() => curateAll(st.photos), [st.photos, st.version]);
  return (
    <div className="max-w-7xl mx-auto p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div><h2 className="text-2xl font-semibold">Photo Gallery</h2><p className="text-white/55 text-sm">{st.photos.length} photographs · unsold portfolio value {money(unsoldValue)} cr</p></div>
        <div className="flex gap-2 text-xs">
          {(['all', 'fav', 'unsold', 'species'] as const).map((f) => <Btn key={f} kind={filter === f ? 'primary' : 'default'} onClick={() => setFilter(f)} className="!py-1 !px-3">{{ all: 'All', fav: '★ Favourites', unsold: 'Unsold', species: 'Wildlife' }[f]}</Btn>)}
          <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="bg-black/50 border border-white/20 rounded px-2">
            <option value="recent">Newest</option><option value="score">Best score</option><option value="value">Highest value</option>
          </select>
        </div>
      </div>
      {st.photos.length > 0 && (
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs tracking-widest uppercase text-amber-300">Auto-Curated Highlights</div>
            <Btn kind="primary" onClick={() => { const ids = curated.find((c) => c.ids.length)?.ids ?? []; if (ids.length) setSlide({ ids, start: 0 }); }} className="!py-1 !px-3 text-xs">▶ Slideshow</Btn>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {curated.map((c) => (
              <Panel key={c.kind} className="p-3">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm">{c.label}</div>
                  <span className="text-[11px] text-white/40">{c.ids.length}</span>
                </div>
                <div className="text-[11px] text-white/55 mt-1 leading-snug">{c.desc}</div>
                <button disabled={!c.ids.length} onClick={() => setSlide({ ids: c.ids, start: 0 })} className="mt-2 w-full text-[11px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed py-1">▶ Show {c.ids.length ? c.ids.length + ' frame' + (c.ids.length > 1 ? 's' : '') : 'none'}</button>
              </Panel>
            ))}
          </div>
        </div>
      )}
      {st.photos.length === 0 && <div className="text-center text-white/45 py-24">No photographs yet. Raise your camera (hold right mouse or press F) and click to shoot.</div>}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
        {list.map((p) => (
          <button key={p.id} onClick={() => setSel(p.id)} className="group relative rounded-xl overflow-hidden border border-white/10 hover:border-amber-300 text-left bg-black/40">
            <img src={p.img} className="w-full aspect-video object-cover group-hover:scale-105 transition duration-300" />
            <div className={`absolute top-2 right-2 w-8 h-8 rounded-md ${gradeBg(p.grade)} font-black flex items-center justify-center`}>{p.grade}</div>
            {p.fav && <div className="absolute top-2 left-2 text-amber-300">★</div>}
            {p.sold && <div className="absolute bottom-10 right-2 text-[10px] bg-black/70 px-1.5 rounded text-emerald-300">SOLD</div>}
            <div className="p-2 text-xs flex justify-between"><span className="font-semibold truncate">{p.label}</span><span className="text-amber-200">{money(p.value)} cr</span></div>
          </button>
        ))}
      </div>
      {photo && <PhotoModal p={photo} onClose={() => setSel(null)} onSlideshow={() => setSlide({ ids: list.map((p) => p.id), start: list.findIndex((p) => p.id === photo.id) })} />}
      {slide && <Slideshow ids={slide.ids} start={slide.start} onClose={() => setSlide(null)} onOpen={(id) => { setSel(id); setSlide(null); }} />}
    </div>
  );
}

function PhotoModal({ p, onClose, onSlideshow }: { p: PhotoRecord; onClose: () => void; onSlideshow?: () => void }) {
  const st = useStore();
  const [confirm, setConfirm] = useState(false);
  const subj = p.primary >= 0 ? p.subjects[p.primary] : null;
  const matches = MISSIONS.filter((m) => m.req && !st.save.missions[m.id]?.done && m.minLevel <= st.level && photoMatches(m.req, p) >= 0);
  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6" onClick={onClose}>
      <div className="max-w-6xl w-full max-h-[92vh] overflow-y-auto grid lg:grid-cols-[1fr_340px] gap-4 rounded-xl bg-[#0b130e] border border-white/15 p-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <img src={p.img} className="w-full rounded-lg" />
          <div className="mt-2 text-[11px] text-white/55 flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
            <span>{p.exif.body}</span><span>{p.exif.lens}</span><span>{p.exif.focal}mm</span><span>f/{p.exif.aperture}</span><span>{fmtShutter(p.exif.shutter)}s</span><span>ISO {p.exif.iso}</span>
            <span>EV {p.exif.ev >= 0 ? '+' : ''}{p.exif.ev.toFixed(1)}</span><span>WB {p.exif.wb}</span><span>Focus {p.exif.focus.toFixed(1)}m</span><span>{clockStr(p.hour)} · Day {p.day}</span><span>{p.weather}</span><span>{p.biome}</span>
          </div>
        </div>
        <div className="text-sm">
          <div className="flex items-center gap-3">
            <div className={`w-14 h-14 rounded-xl ${gradeBg(p.grade)} text-4xl font-black flex items-center justify-center`}>{p.grade}</div>
            <div><div className="text-lg font-semibold">{p.label}</div><div className="text-white/60 text-xs">{subj ? `${subj.behaviorLabel} · ${Math.round(subj.dist)}m` : 'Landscape'}{subj?.morph ? ` · ${subj.morph}` : ''}</div></div>
          </div>
          <div className="flex justify-between mt-3 text-white/80"><span>Score <b className={`${gradeColor(p.grade)} text-lg`}>{p.score}</b></span><span>Value <b className="text-amber-300 text-lg">{money(p.value)} cr</b></span></div>
          <div className="mt-3 space-y-1.5">
            {Object.entries(p.breakdown).map(([k, v]) => (
              <div key={k}><div className="flex justify-between text-[11px] text-white/65"><span>{k}</span><span>{Math.round(v * 100)}%</span></div><Bar v={v} color={v > 0.7 ? 'bg-emerald-400' : v > 0.4 ? 'bg-amber-400' : 'bg-red-400'} h={5} /></div>
            ))}
          </div>
          {p.subjects.length > 1 && <div className="mt-3 text-[11px] text-white/55">Also in frame: {p.subjects.filter((_, i) => i !== p.primary).map((s) => s.name).join(', ')}</div>}
          <ul className="mt-3 text-xs text-white/70 list-disc ml-4 space-y-1">{p.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          {matches.length > 0 && <div className="mt-3 text-xs text-emerald-300">Qualifies for: {matches.map((m) => m.title).join(', ')}</div>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Btn kind="primary" disabled={p.sold || p.value <= 0} onClick={() => st.sell(p.id)}>{p.sold ? 'Sold' : `Sell for ${money(p.value)} cr`}</Btn>
            <Btn onClick={() => st.toggleFav(p.id)}>{p.fav ? '★ Unfavourite' : '☆ Favourite'}</Btn>
            <a href={p.img} download={`wildframe-${p.id}.jpg`} className="px-4 py-2 rounded-lg border text-sm bg-white/10 hover:bg-white/20 border-white/15">Download</a>
            {onSlideshow && <Btn onClick={onSlideshow}>▶ Slideshow</Btn>}
            {!confirm ? <Btn kind="ghost" onClick={() => setConfirm(true)}>Delete</Btn> : <Btn kind="danger" onClick={() => { st.removePhoto(p.id); onClose(); }}>Confirm delete</Btn>}
            <Btn kind="ghost" onClick={onClose}>Close</Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Full-screen auto-advancing slideshow over a curated photo set. */
function Slideshow({ ids, start, onClose, onOpen }: { ids: string[]; start: number; onClose: () => void; onOpen: (id: string) => void }) {
  const st = useStore();
  const [i, setI] = useState(Math.max(0, Math.min(start, ids.length - 1)));
  const [play, setPlay] = useState(true);
  const p = st.photos.find((x) => x.id === ids[i]);
  useEffect(() => {
    if (!play || ids.length <= 1) return;
    const t = setTimeout(() => setI((x) => (x + 1) % ids.length), 4000);
    return () => clearTimeout(t);
  }, [i, play, ids.length]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % ids.length);
      else if (e.key === 'ArrowLeft') setI((x) => (x - 1 + ids.length) % ids.length);
      else if (e.key === ' ') { e.preventDefault(); setPlay((v) => !v); }
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ids.length, onClose]);
  if (!p) return null;
  const subj = p.primary >= 0 ? p.subjects[p.primary] : null;
  return (
    <div className="fixed inset-0 z-50 bg-black/95 flex flex-col text-white" onClick={onClose}>
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/10" onClick={(e) => e.stopPropagation()}>
        <div><div className="text-sm font-semibold">Slideshow · {ids.length} frame{ids.length > 1 ? 's' : ''}</div><div className="text-[11px] text-white/55">{primaryName(p)}</div></div>
        <div className="flex items-center gap-2">
          <Btn kind={play ? 'primary' : 'default'} onClick={() => setPlay((v) => !v)} className="!py-1 !px-3 text-xs">{play ? '⏸ Pause' : '▶ Play'}</Btn>
          <Btn onClick={onClose} className="!py-1 !px-3 text-xs">Close</Btn>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center p-6 relative" onClick={(e) => e.stopPropagation()}>
        {ids.length > 1 && <button onClick={() => setI((x) => (x - 1 + ids.length) % ids.length)} className="absolute left-3 text-3xl text-white/40 hover:text-white p-2">‹</button>}
        <div className="max-h-full max-w-4xl w-full cursor-pointer" onClick={() => onOpen(p.id)}>
          <img src={p.img} className="w-full max-h-[72vh] object-contain rounded-lg" />
        </div>
        {ids.length > 1 && <button onClick={() => setI((x) => (x + 1) % ids.length)} className="absolute right-3 text-3xl text-white/40 hover:text-white p-2">›</button>}
      </div>
      {ids.length > 1 && (
        <div className="flex items-center gap-2 px-6 py-3 border-t border-white/10" onClick={(e) => e.stopPropagation()}>
          <div className="flex-1 flex gap-1">
            {ids.map((id, idx) => {
              const q = st.photos.find((x) => x.id === id);
              return <button key={id} onClick={() => setI(idx)} className={`h-12 flex-1 rounded overflow-hidden border ${idx === i ? 'border-amber-300' : 'border-white/10 opacity-60'}`}><img src={q?.img} className="w-full h-full object-cover" /></button>;
            })}
          </div>
          <span className="text-xs tabular-nums text-white/60 whitespace-nowrap">{i + 1} / {ids.length}</span>
        </div>
      )}
      {subj && <div className="px-6 py-2 text-[11px] text-white/50 bg-black/40">{subj.behaviorLabel} · {Math.round(subj.dist)}m · Score {p.score} · {gradeColor(p.grade)} {p.grade}</div>}
    </div>
  );
}

// ------------------------------------------------------------ gear
function GearTab() {
  const st = useStore();
  const lvl = st.level, own = st.save.owned, cam = st.save.cam;
  const item = (kind: 'bodies' | 'lenses' | 'upgrades', it: { id: string; name: string; desc: string; price: number; level: number }, extra?: string) => {
    const owned = own[kind].includes(it.id);
    const equipped = (kind === 'bodies' && cam.body === it.id) || (kind === 'lenses' && cam.lens === it.id);
    const locked = lvl < it.level;
    return (
      <Panel key={it.id} className={`p-4 ${equipped ? 'border-amber-300/70' : ''} ${locked && !owned ? 'opacity-50' : ''}`}>
        <div className="flex justify-between gap-2"><div className="font-semibold">{it.name}</div>{equipped && <span className="text-[10px] text-amber-300 border border-amber-300/50 rounded px-1.5 py-0.5 h-fit">EQUIPPED</span>}</div>
        <div className="text-xs text-white/60 mt-1 min-h-[32px]">{it.desc}</div>
        {extra && <div className="text-[11px] text-sky-200/80 mt-1">{extra}</div>}
        <div className="mt-3 flex items-center justify-between">
          {owned ? (kind === 'upgrades' ? <span className="text-emerald-300 text-xs">Installed</span> : <Btn disabled={equipped} onClick={() => { st.equip(kind === 'bodies' ? 'body' : 'lens', it.id); engine?.afterGearChange(); }} className="!py-1 !px-3 text-xs">{equipped ? 'In use' : 'Equip'}</Btn>)
            : locked ? <span className="text-xs text-red-300">Requires level {it.level}</span>
              : <><span className="text-amber-200 text-sm">{money(it.price)} cr</span><Btn kind="primary" disabled={st.save.credits < it.price} onClick={() => st.buy(kind, it.id)} className="!py-1 !px-3 text-xs">Buy</Btn></>}
        </div>
      </Panel>
    );
  };
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-6">
      <div><h2 className="text-2xl font-semibold">Equipment</h2><p className="text-white/55 text-sm">Sell photographs to fund better gear. Level up through photography to unlock professional equipment.</p></div>
      <div><div className="text-xs tracking-widest uppercase text-amber-300 mb-2">Camera bodies</div>
        <div className="grid md:grid-cols-3 gap-3">{BODIES.map((b) => item('bodies', b, `${b.fps} fps · ISO ${b.isoMin}–${b.isoMax} · noise ×${b.noise} · AF ${b.afSpeed}× · stabilisation ${Math.round(b.stab * 100)}%`))}</div></div>
      <div><div className="text-xs tracking-widest uppercase text-amber-300 mb-2">Lenses</div>
        <div className="grid md:grid-cols-3 gap-3">{LENSES.map((l) => item('lenses', l, `${l.fmin}${l.fmax > l.fmin ? '–' + l.fmax : ''}mm · max aperture f/${l.apWide}${l.apTele !== l.apWide ? '–' + l.apTele : ''} · sharpness ${Math.round(l.sharp * 100)}%`))}</div></div>
      <div><div className="text-xs tracking-widest uppercase text-amber-300 mb-2">Field upgrades</div>
        <div className="grid md:grid-cols-3 gap-3">{UPGRADES.map((u) => item('upgrades', u))}</div></div>
    </div>
  );
}

// ------------------------------------------------------------ map
const POI_COL: Record<string, string> = { station: '#f5c76a', camp: '#ff9a4a', lookout: '#6ad0ff', hidden: '#d98aff', landmark: '#9fe08a' };
function MapTab() {
  const st = useStore();
  const ref = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 500); return () => clearInterval(t); }, []);
  useEffect(() => {
    const e = engine, c = ref.current;
    if (!e || !c || !e.mapCanvas) return;
    const S = 700, ctx = c.getContext('2d')!;
    ctx.drawImage(e.mapCanvas, 0, 0, S, S);
    const w2 = (x: number, z: number) => [((x + 1024) / 2048) * S, ((z + 1024) / 2048) * S];
    // grid
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) { ctx.beginPath(); ctx.moveTo((i * S) / 8, 0); ctx.lineTo((i * S) / 8, S); ctx.moveTo(0, (i * S) / 8); ctx.lineTo(S, (i * S) / 8); ctx.stroke(); }
    // sightings
    for (const sp of SPECIES) {
      const g = st.save.guide[sp.id];
      if (!g?.last) continue;
      const [x, y] = w2(g.last.x, g.last.z);
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
    }
    ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    for (const p of e.pois) {
      const known = st.save.pois[p.id];
      if (!known && !p.known) continue;
      const [x, y] = w2(p.x, p.z);
      ctx.fillStyle = POI_COL[p.type]; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = known ? '#fff' : 'rgba(255,255,255,.5)'; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 3;
      const label = known ? p.name : '?';
      ctx.strokeText(label, x, y - 10); ctx.fillText(label, x, y - 10);
    }
    if (st.has('tracker')) for (const a of e.animals) {
      if (a.dead || !st.save.guide[a.sp.id]?.seen) continue;
      if (Math.hypot(a.pos.x - e.pos.x, a.pos.z - e.pos.z) > 220) continue;
      const [x, y] = w2(a.pos.x, a.pos.z); ctx.fillStyle = a.isPred ? '#ff6a5a' : '#ffe27a'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill();
    }
    const [px, py] = w2(e.pos.x, e.pos.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-e.yaw);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 9); ctx.lineTo(0, 5); ctx.lineTo(-7, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#f5c76a'; ctx.font = 'bold 16px sans-serif'; ctx.fillText('N', S / 2, 18);
  }, [st, tick]);
  const e = engine;
  const found = e ? e.pois.filter((p) => st.save.pois[p.id]) : [];
  const hidden = e ? e.pois.filter((p) => p.type === 'hidden') : [];
  return (
    <div className="max-w-7xl mx-auto p-6 grid lg:grid-cols-[720px_1fr] gap-6">
      <div>
        <canvas ref={ref} width={700} height={700} className="rounded-xl border border-white/15 w-full max-w-[700px] bg-black" />
        <Legend />
      </div>
      <div className="space-y-4">
        <Panel className="p-4">
          <div className="text-xs tracking-widest uppercase text-amber-300 mb-2">GPS</div>
          <div className="text-sm tabular-nums">Position: {e ? `${Math.round(e.pos.x)}, ${Math.round(e.pos.z)}` : '—'} · Elevation {e ? Math.round(e.pos.y) : 0} m</div>
          <div className="text-sm text-white/70">Region: {e?.lastBiome}</div>
          <div className="text-xs text-white/50 mt-1">Reserve size: 2.0 × 2.0 km · {found.length}/{e?.pois.length || 0} locations discovered · hidden {hidden.filter((h) => st.save.pois[h.id]).length}/{hidden.length}</div>
        </Panel>
        <Panel className="p-4">
          <div className="text-xs tracking-widest uppercase text-amber-300 mb-2">Discovered locations</div>
          <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
            {found.map((p) => (
              <div key={p.id} className="text-sm flex gap-2"><span className="w-2 h-2 rotate-45 mt-1.5 shrink-0" style={{ background: POI_COL[p.type] }} /><div><div>{p.name}</div><div className="text-[11px] text-white/50">{p.desc}</div></div></div>
            ))}
            {!found.length && <div className="text-white/40 text-sm">Explore to reveal the map.</div>}
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** Legend documenting every symbol drawn on the reserve map. */
function Legend() {
  const items: { swatch: ReactNode; label: string; sub?: string }[] = [
    { swatch: <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ background: POI_COL.station }} />, label: 'Ranger station' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ background: POI_COL.camp }} />, label: 'Camp', sub: 'fast travel' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ background: POI_COL.lookout }} />, label: 'Lookout' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ background: POI_COL.hidden }} />, label: 'Hidden location' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rotate-45" style={{ background: POI_COL.landmark }} />, label: 'Landmark' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rounded-full bg-white" />, label: 'Last sighting' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rounded-full bg-ffe27a" />, label: 'Animal', sub: 'tracker' },
    { swatch: <span className="inline-block w-2.5 h-2.5 rounded-full bg-ff6a5a" />, label: 'Predator', sub: 'tracker' },
    { swatch: <span className="inline-block text-[11px] leading-none text-white">▲</span>, label: 'You', sub: 'facing north' },
    { swatch: <span className="inline-block text-[11px] leading-none text-amber-300 font-bold">N</span>, label: 'Compass' },
  ];
  return (
    <div className="mt-3">
      <div className="text-[11px] tracking-widest uppercase text-amber-300 mb-2">Map legend</div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] text-white/70">
        {items.map((it) => (
          <div key={it.label} className="flex items-center gap-2">
            <span className="shrink-0">{it.swatch}</span>
            <span className="capitalize">{it.label}{it.sub ? <span className="text-white/40"> · {it.sub}</span> : null}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ achievements (Stage 7)
const ACH_TIER_STYLE: Record<string, string> = {
  bronze: 'border-amber-700/60',
  silver: 'border-slate-300/60',
  gold: 'border-amber-400/60',
  legendary: 'border-yellow-300/70',
};
function AchievementsPanel() {
  const st = useStore();
  // Refresh the cached roster whenever the tab is opened so progress is current.
  useEffect(() => { st.refreshAchievements(); }, [st]);
  const list = st.achievementCache.length ? st.achievementCache : st.refreshAchievements();
  const unlocked = list.filter((a) => a.unlocked).length;
  return (
    <Panel className="p-5">
      <div className="flex justify-between items-baseline mb-3">
        <h3 className="text-lg font-semibold">Achievements</h3>
        <span className="text-sm text-white/60">{unlocked} / {list.length} unlocked</span>
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        {list.map((a) => (
          <div key={a.id} className={`flex items-start gap-3 rounded-lg border bg-black/30 p-3 ${ACH_TIER_STYLE[a.tier] ?? ''} ${a.unlocked ? '' : 'opacity-40'}`}>
            <div className="text-xl leading-none">{a.unlocked ? a.icon : '🔒'}</div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{a.name}</span>
                <span className="text-[10px] uppercase tracking-wider text-white/40">{a.tier}</span>
              </div>
              <div className="text-xs text-white/60">{a.desc}</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ collection (Stage 7)
function CollectionPanel() {
  const st = useStore();
  useEffect(() => { st.collectionCache = null; }, [st]);
  const c = st.collection();
  return (
    <Panel className="p-5">
      <div className="flex justify-between items-baseline mb-3">
        <h3 className="text-lg font-semibold">Collection Completion</h3>
        <span className="text-sm text-white/60">{Math.round(c.overall * 100)}% overall</span>
      </div>
      <div className="space-y-3">
        {c.categories.map((cat) => (
          <div key={cat.key}>
            <div className="flex justify-between text-xs text-white/60 mb-1">
              <span>{cat.icon} {cat.label}</span>
              <span className="tabular-nums">{cat.discovered} / {cat.total}</span>
            </div>
            <Bar v={cat.pct} color="bg-emerald-400" h={8} />
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ stats
function StatsTab() {
  const st = useStore();
  const s = st.save.stats, li = levelInfo(st.save.xp);
  const completed = SPECIES.filter((x) => st.save.guide[x.id]?.photographed).length;
  const box = (k: string, v: string) => <Panel className="p-4"><div className="text-[11px] text-white/50 uppercase tracking-wider">{k}</div><div className="text-2xl font-light mt-1 tabular-nums">{v}</div></Panel>;
  const mins = Math.floor(s.seconds / 60);
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <h2 className="text-2xl font-semibold">Photographer's Career</h2>
      <Panel className="p-5">
        <div className="flex justify-between"><div className="text-lg">Level {li.level} {['Hobbyist', 'Hobbyist', 'Enthusiast', 'Enthusiast', 'Field Photographer', 'Field Photographer', 'Nature Pro', 'Nature Pro', 'Master Naturalist', 'Master Naturalist', 'Master Naturalist', 'Legend', 'Legend', 'Legend', 'Wild Frame Laureate'][li.level - 1]}</div><div className="text-sm text-white/60">{li.cur} / {li.next} XP</div></div>
        <div className="mt-2"><Bar v={li.cur / li.next} color="bg-amber-400" h={10} /></div>
      </Panel>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {box('Photos taken', String(s.photos))}{box('Shutter clicks', String(s.shots))}{box('Photos sold', String(s.sold))}{box('Total earned', `${money(s.earned)} cr`)}
        {box('Best score', String(s.best))}{box('Species photographed', `${completed}/${SPECIES.length}`)}{box('Distance walked', `${(s.distance / 1000).toFixed(2)} km`)}{box('Time in the wild', `${Math.floor(mins / 60)}h ${mins % 60}m`)}
        {box('Hunts witnessed', String(s.kills))}{box('Animals startled', String(s.scares))}{box('Injuries', String(s.injuries))}{box('Missions complete', `${Object.values(st.save.missions).filter((m) => m.done).length}/${MISSIONS.length}`)}
      </div>
      <AchievementsPanel />
      <CollectionPanel />
      <Panel className="p-4 flex items-center justify-between"><div><div className="font-semibold">Reset career</div><div className="text-xs text-white/50">Erase progress, photographs and start a new expedition.</div></div>
        <Btn kind="danger" onClick={() => { if (confirm('Erase all progress and photographs?')) { import('../game/state').then((m) => { m.clearDb(); st.photos = []; st.reset(); location.reload(); }); } }}>Reset</Btn></Panel>
    </div>
  );
}

// ------------------------------------------------------------ handbook
function HelpTab() {
  const tips: [string, string][] = [
    ['Exposure triangle', 'Aperture, shutter speed and ISO together decide brightness. The exposure meter on the right of the viewfinder shows how far you are from a correct exposure (±0.5 EV is good). Use exposure compensation for bright or dark subjects.'],
    ['Focus & depth of field', 'Autofocus locks on to animals near the centre of your frame. Wide apertures (small f-numbers) and long lenses create a shallow depth of field — beautiful backgrounds, but a tiny sharp zone. Watch the DOF bar above the settings.'],
    ['Motion & shutter speed', 'Running animals need 1/1000s or faster. Panning with a moving animal keeps it sharp while the background streaks. At slow shutter speeds camera shake and subject motion blur your shot.'],
    ['ISO & noise', 'Raise ISO when light is low, but noise grows. Better camera bodies keep high ISO usable. Underexposed shots brightened by ISO are noisier still.'],
    ['Stabilisation & steadiness', 'Long lenses amplify shake. Crouch, enable IS, hold Shift to hold your breath, buy a monopod, and avoid moving while shooting.'],
    ['Animal behaviour', 'Animals notice you by sight, sound and smell. Approach from downwind (check the wind arrow), crouch, and walk slowly. Predators hunt at dusk and dawn; herds drink at midday; hippos graze at night.'],
    ['Value & scoring', 'Photos are scored on sharpness, exposure, composition, lighting, noise and visibility. Value multiplies by rarity and behaviour — a hunting lion is worth far more than a standing one. Rare colour morphs are worth a fortune.'],
    ['Danger', 'Bears, lions, hippos, elephants and bison will warn and charge if you get too close. Back away calmly when they raise their heads.'],
  ];
  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <h2 className="text-2xl font-semibold">Field Handbook</h2>
      <Panel className="p-5"><Controls /></Panel>
      <div className="grid md:grid-cols-2 gap-3">{tips.map(([t, d]) => <Panel key={t} className="p-4"><div className="font-semibold text-amber-200">{t}</div><div className="text-sm text-white/70 mt-1">{d}</div></Panel>)}</div>
    </div>
  );
}
