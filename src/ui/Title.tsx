import { useState } from 'react';
import { useStore } from '../game/state';
import { Btn } from './common';
import Controls from './Controls';

const TIPS = [
  'Stay downwind — animals smell you long before they see you.',
  'Crouch and move slowly. Sprinting and shutter clicks carry far.',
  'Golden hour (just after sunrise, before sunset) makes the best light.',
  'A fast shutter freezes motion; a slow one blurs running animals.',
  'Wide apertures blur backgrounds but make focus unforgiving.',
  'High ISO brightens dark scenes but adds noise. Better bodies cope better.',
  'Predators hunt at dusk and dawn. Patience is rewarded.',
  'Behaviour is worth more than portraits: hunting, fighting, fishing, calling.',
];

export function Title({ onStart, hasSave }: { onStart: (fresh: boolean) => void; hasSave: boolean }) {
  const st = useStore();
  const [help, setHelp] = useState(false);
  const o = st.save.opts;
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto" style={{ background: 'radial-gradient(ellipse at 50% 120%, #2a4a2c 0%, #101c14 55%, #060a08 100%)' }}>
      <div className="absolute inset-0 opacity-30" style={{ backgroundImage: 'radial-gradient(circle at 20% 30%, rgba(255,190,100,.25), transparent 40%), radial-gradient(circle at 80% 20%, rgba(120,180,255,.15), transparent 45%)' }} />
      <div className="relative min-h-full flex flex-col items-center justify-center px-6 py-10 text-center">
        <div className="flex items-center gap-3 text-amber-300/90 tracking-[0.5em] text-xs mb-3">
          <span className="w-12 h-px bg-amber-300/60" /> WILDLIFE PHOTOGRAPHY ADVENTURE <span className="w-12 h-px bg-amber-300/60" />
        </div>
        <h1 className="text-6xl md:text-8xl font-black tracking-[0.12em] text-white" style={{ fontFamily: 'Georgia, serif', textShadow: '0 4px 40px rgba(255,200,120,.35)' }}>
          WILD<span className="text-amber-300">FRAME</span>
        </h1>
        <p className="mt-4 max-w-xl text-white/70 text-sm md:text-base leading-relaxed">
          Walk a vast wildlife reserve — forests, savanna, wetlands and snow-capped peaks. Master your camera, read the wind, and capture the moments that matter.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {hasSave && <Btn kind="primary" className="px-8 py-3 text-base" onClick={() => onStart(false)} ariaLabel="Continue the current expedition">Continue Expedition</Btn>}
          <Btn kind={hasSave ? 'default' : 'primary'} className="px-8 py-3 text-base" onClick={() => onStart(true)} ariaLabel={hasSave ? 'Start a new expedition' : 'Start the expedition'}>{hasSave ? 'New Expedition' : 'Begin Expedition'}</Btn>
          <Btn kind="ghost" onClick={() => setHelp(!help)} ariaLabel="Show or hide the controls help">{help ? 'Hide' : 'Controls'}</Btn>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-6 text-xs text-white/70">
          <label className="flex items-center gap-2">Graphics
            <select value={o.quality} onChange={(e) => { o.quality = +e.target.value; st.notify(); st.persist(true); }} aria-label="Graphics quality" className="bg-black/50 border border-white/20 rounded px-2 py-1">
              <option value={0}>Performance</option><option value={1}>Balanced</option><option value={2}>High Quality</option>
            </select>
          </label>
          <label className="flex items-center gap-2">Volume
            <input type="range" min={0} max={1} step={0.05} value={o.volume} onChange={(e) => { o.volume = +e.target.value; st.notify(); st.persist(true); }} aria-label="Volume" />
          </label>
          <label className="flex items-center gap-2">Look sensitivity
            <input type="range" min={0.3} max={2.5} step={0.1} value={o.sens} onChange={(e) => { o.sens = +e.target.value; st.notify(); st.persist(true); }} aria-label="Look sensitivity" />
          </label>
          <label className="flex items-center gap-2">Reduce motion
            <input type="checkbox" checked={o.reduceMotion} onChange={(e) => { o.reduceMotion = e.target.checked; st.notify(); st.persist(true); document.documentElement.classList.toggle('reduce-motion', o.reduceMotion); }} aria-label="Reduce motion" />
          </label>
        </div>
        {help && <div className="mt-8 p-6 rounded-2xl bg-black/50 border border-white/10 text-left max-w-4xl w-full"><Controls /></div>}
        <div className="mt-10 text-[11px] text-white/40">Best experienced with headphones, fullscreen, and a GPU. Click to capture the mouse.</div>
      </div>
    </div>
  );
}

export function Loading({ p, msg, ready, onGo }: { p: number; msg: string; ready: boolean; onGo: () => void }) {
  const tip = TIPS[Math.floor(p * 7.99) % TIPS.length];
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center" style={{ background: 'radial-gradient(ellipse at 50% 100%, #1d3322 0%, #0a120d 70%)' }}>
      <div className="text-4xl font-black tracking-[0.2em] text-white mb-8" style={{ fontFamily: 'Georgia, serif' }}>WILD<span className="text-amber-300">FRAME</span></div>
      {!ready ? (
        <>
          <div className="w-80 h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-amber-300 transition-all" style={{ width: `${p * 100}%` }} /></div>
          <div className="mt-3 text-sm text-white/70">{msg}…</div>
        </>
      ) : (
        <Btn kind="primary" className="px-10 py-3 text-base" onClick={onGo} ariaLabel="Enter the reserve">Enter the Reserve</Btn>
      )}
      <div className="mt-10 max-w-md text-xs text-white/50 italic">Tip: {tip}</div>
    </div>
  );
}
