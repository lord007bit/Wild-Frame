import { useCallback, useEffect, useRef, useState } from 'react';
import { Engine, UIName, engine } from './game/engine';
import { store, initStore, clearDb, useStore } from './game/state';
import { PhotoRecord } from './game/photo';
import { Title, Loading } from './ui/Title';
import { Hud, Toasts, PhotoCard } from './ui/Hud';
import { Journal } from './ui/Journal';
import { PauseMenu, CampMenu, DeadOverlay } from './ui/Menus';

type Shot = { rec: PhotoRecord; info: { newSp: string[]; newBeh: string[]; xp: number }; burst: number; key: number };

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engRef = useRef<Engine | null>(null);
  const [phase, setPhase] = useState<'title' | 'loading' | 'ready' | 'play'>('title');
  const [prog, setProg] = useState({ p: 0, msg: 'Starting' });
  const [ui, setUI] = useState<UIName>('none');
  const [tab, setTab] = useState('missions');
  const [shot, setShot] = useState<Shot | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const [hasSave, setHasSave] = useState(store.hasSave);
  const st = useStore();

  useEffect(() => { initStore(); setHasSave(store.hasSave); }, []);
  // Apply the reduced-motion class on load and whenever the user toggles it.
  useEffect(() => {
    const apply = () => document.documentElement.classList.toggle('reduce-motion', store.save.opts.reduceMotion);
    apply();
    return store.subscribe(apply);
  }, []);
  useEffect(() => () => { engRef.current?.dispose(); }, []);
  // Flush the save whenever the page is hidden, unloaded or closed so progress
  // is not lost to a tab being killed or the browser shutting down.
  useEffect(() => {
    const flush = () => { try { store.persist(true); } catch { /* ignore */ } };
    const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const begin = useCallback(async (fresh: boolean) => {
    if (fresh) { store.reset(); await clearDb(); store.photos = []; }
    setPhase('loading');
    await new Promise((r) => setTimeout(r, 50));
    const e = new Engine(canvasRef.current!, {
      onProgress: (p, msg) => setProg({ p, msg }),
      onUI: (u, t) => { setUI(u); if (t) setTab(t); },
      onPhoto: (rec, info, burst) => setShot({ rec, info, burst, key: Date.now() }),
    });
    engRef.current = e;
    try {
      await e.init();
      setPhase('ready');
    } catch (err) {
      console.error(err);
      setProg({ p: 0, msg: 'Failed to start: ' + (err as Error).message });
    }
  }, []);

  const go = () => { engRef.current?.start(); setPhase('play'); };
  const closeJournal = () => { engRef.current?.setUI('none'); };
  const playing = phase === 'play';

  return (
    <div className="fixed inset-0 bg-black overflow-hidden">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" aria-label="Wildlife reserve 3D view" role="img" />
      {phase === 'title' && <Title onStart={begin} hasSave={hasSave} />}
      {(phase === 'loading' || phase === 'ready') && <Loading p={prog.p} msg={prog.msg} ready={phase === 'ready'} onGo={go} />}
      {playing && (
        <>
          {ui !== 'journal' && <Hud />}
          {ui !== 'journal' && <Toasts />}
          {ui === 'none' && <PhotoCard shot={shot} onClose={() => setShot(null)} onOpen={() => { setOpenPhoto(shot?.rec.id || null); setTab('gallery'); engRef.current?.setUI('journal', 'gallery'); }} />}
          {ui === 'pause' && <PauseMenu onJournal={() => engRef.current?.setUI('journal', 'missions')} />}
          {ui === 'journal' && <Journal tab={tab} setTab={setTab} onClose={closeJournal} openPhotoId={openPhoto} />}
          {ui === 'camp' && <CampMenu pois={engine?.pois || []} camp={engine?.nearCamp || null} />}
          {ui === 'dead' && <DeadOverlay />}
          {ui === 'journal' && <Toasts />}
        </>
      )}
      <span className="hidden">{st.version}</span>
    </div>
  );
}
