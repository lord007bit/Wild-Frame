import { useRef, useState } from 'react';
import { engine } from '../game/engine';
import { store, useStore } from '../game/state';
import { Btn, Panel } from './common';
import Controls from './Controls';
import { POI } from '../game/pois';

export function PauseMenu({ onJournal }: { onJournal: () => void }) {
  const st = useStore();
  const o = st.save.opts;
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const onExport = () => {
    store.downloadProgress();
    store.toast('good', 'Progress exported', 'Saved a backup file you can restore later.');
  };
  const onImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = store.importProgress(String(reader.result || ''));
      if (res.ok) { setNote(null); store.toast('good', 'Progress restored', 'Your backup has been loaded.'); }
      else setNote(`Could not restore: ${res.reason}. Your current progress is untouched.`);
    };
    reader.onerror = () => setNote('Could not read the selected file.');
    reader.readAsText(file);
  };
  return (
    <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex items-center justify-center p-6 text-white overflow-y-auto">
      <div className="max-w-3xl w-full">
        <div className="text-center mb-6">
          <div className="text-3xl font-black tracking-[0.2em]" style={{ fontFamily: 'Georgia, serif' }}>PAUSED</div>
          <div className="text-white/50 text-sm">The reserve waits for you.</div>
        </div>
        <div className="flex justify-center gap-3 mb-6">
          <Btn kind="primary" className="px-8" onClick={() => engine?.setUI('none')}>Resume</Btn>
          <Btn onClick={onJournal}>Journal</Btn>
          <Btn onClick={() => { store.persist(true); store.toast('good', 'Progress saved'); }}>Save</Btn>
          <Btn onClick={onExport}>Backup</Btn>
          <Btn onClick={() => fileRef.current?.click()}>Restore</Btn>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onImportFile} aria-label="Restore save from file" />
        </div>
        {note && <div className="text-center text-sm text-red-300 mb-4">{note}</div>}
        <Panel className="p-5 mb-4">
          <div className="flex flex-wrap gap-6 text-xs text-white/80 justify-center">
            <label className="flex items-center gap-2">Volume <input type="range" min={0} max={1} step={0.05} value={o.volume} onChange={(e) => { o.volume = +e.target.value; import('../game/audio').then((m) => m.audio.setVolume(o.volume)); st.notify(); st.persist(true); }} aria-label="Volume" /></label>
            <label className="flex items-center gap-2">Sensitivity <input type="range" min={0.3} max={2.5} step={0.1} value={o.sens} onChange={(e) => { o.sens = +e.target.value; st.notify(); st.persist(true); }} aria-label="Look sensitivity" /></label>
            <label className="flex items-center gap-2">Field of view <input type="range" min={60} max={95} step={1} value={o.fov} onChange={(e) => { o.fov = +e.target.value; st.notify(); st.persist(true); }} aria-label="Field of view" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={o.invertY} onChange={(e) => { o.invertY = e.target.checked; st.notify(); }} aria-label="Invert Y axis" /> Invert Y</label>
          </div>
          <div className="text-center text-[11px] text-white/40 mt-3">Graphics quality can be changed from the title screen (reload the page).</div>
        </Panel>
        <Panel className="p-5"><Controls compact /></Panel>
      </div>
    </div>
  );
}

export function CampMenu({ pois, camp }: { pois: POI[]; camp: POI | null }) {
  const st = useStore();
  const camps = pois.filter((p) => (p.type === 'camp' || p.type === 'station') && st.save.pois[p.id] && p.id !== camp?.id);
  return (
    <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 text-white">
      <div className="max-w-2xl w-full rounded-2xl border border-white/15 bg-[#0d1812] p-6">
        <div className="text-xs tracking-widest text-amber-300 uppercase">Camp</div>
        <div className="text-2xl font-semibold mb-1">{camp?.name || 'Camp'}</div>
        <div className="text-sm text-white/60 mb-5">Warm up by the fire, plan your next shoot, or travel between camps you've discovered.</div>
        <div className="text-xs tracking-widest text-white/50 uppercase mb-2">Wait for the right light</div>
        <div className="grid grid-cols-4 gap-2 mb-5">
          {[['Sunrise', 5.8], ['Midday', 12], ['Golden hour', 17.6], ['Midnight', 0.5]].map(([n, h]) => (
            <Btn key={n as string} onClick={() => engine?.waitUntil(h as number)}>{n}</Btn>
          ))}
        </div>
        <div className="text-xs tracking-widest text-white/50 uppercase mb-2">Fast travel</div>
        <div className="space-y-2 mb-5">
          {camps.length === 0 && <div className="text-white/40 text-sm">Discover more camps to unlock fast travel.</div>}
          {camps.map((p) => <Btn key={p.id} className="w-full text-left" onClick={() => engine?.fastTravel(p.id)}>➜ {p.name}</Btn>)}
        </div>
        <div className="flex justify-end"><Btn kind="primary" onClick={() => engine?.setUI('none')}>Leave camp</Btn></div>
      </div>
    </div>
  );
}

export function DeadOverlay() {
  return (
    <div className="fixed inset-0 z-40 bg-black/70 flex flex-col items-center justify-center text-white">
      <div className="text-4xl font-black tracking-widest text-red-400" style={{ fontFamily: 'Georgia, serif' }}>YOU WERE HURT</div>
      <div className="text-white/60 mt-2">Rangers are carrying you back to camp…</div>
    </div>
  );
}
