import { HudState } from '../game/state';
import { fmtShutter } from '../game/util';

const fmtDist = (d: number) => (!isFinite(d) ? '∞' : d >= 1000 ? `${(d / 1000).toFixed(1)}km` : d >= 100 ? `${Math.round(d)}m` : `${d.toFixed(1)}m`);
const logPos = (d: number) => Math.max(0, Math.min(1, Math.log10(Math.max(d, 1)) / Math.log10(2500)));

export function Viewfinder({ h }: { h: HudState }) {
  const c = h.cam;
  const on = h.raised > 0.85;
  const op = Math.min(1, (h.raised - 0.3) / 0.6);
  const ev = Math.max(-3, Math.min(3, c.evErr));
  const evState = Math.abs(c.evErr) < 0.5 ? 'EXPOSURE OK' : c.evErr > 0 ? 'OVEREXPOSED' : 'UNDEREXPOSED';
  const evCol = Math.abs(c.evErr) < 0.5 ? 'text-emerald-300' : Math.abs(c.evErr) < 1.3 ? 'text-amber-300' : 'text-red-400';
  const afx = 50 + h.af.x * 50, afy = 50 - h.af.y * 50;
  const bw = Math.max(5, Math.min(90, h.af.w * 100)), bh = Math.max(6, Math.min(90, h.af.h * 100));
  const hist = Array.from({ length: 32 }, (_, i) => {
    const x = i / 31, mean = 0.5 + c.evErr * 0.12, v = Math.exp(-Math.pow((x - mean) / 0.2, 2)) * 0.8 + Math.exp(-Math.pow((x - mean + 0.25) / 0.1, 2)) * 0.35;
    return v;
  });
  return (
    <div className="absolute inset-0" style={{ opacity: op }}>
      {/* mask frame */}
      <div className="absolute inset-0" style={{ boxShadow: 'inset 0 0 0 9999px rgba(0,0,0,0)', background: 'radial-gradient(ellipse at center, transparent 62%, rgba(0,0,0,.45) 100%)' }} />
      {on && (
        <>
          {/* thirds grid */}
          <div className="absolute inset-[6%] opacity-25">
            <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white" /><div className="absolute left-2/3 top-0 bottom-0 w-px bg-white" />
            <div className="absolute top-1/3 left-0 right-0 h-px bg-white" /><div className="absolute top-2/3 left-0 right-0 h-px bg-white" />
          </div>
          {/* corner brackets */}
          {['top-[6%] left-[6%] border-t-2 border-l-2', 'top-[6%] right-[6%] border-t-2 border-r-2', 'bottom-[6%] left-[6%] border-b-2 border-l-2', 'bottom-[6%] right-[6%] border-b-2 border-r-2'].map((cl) => (
            <div key={cl} className={`absolute w-10 h-10 border-white/80 ${cl}`} />
          ))}
          {/* centre mark */}
          <div className="absolute left-1/2 top-1/2 w-4 h-4 -translate-x-1/2 -translate-y-1/2 opacity-60">
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white" /><div className="absolute top-1/2 left-0 right-0 h-px bg-white" />
          </div>
          {/* AF box */}
          {c.af && (
            <div className="absolute transition-[left,top,width,height] duration-100 ease-linear" style={{ left: `${afx}%`, top: `${afy}%`, width: `${bw}%`, height: `${bh}%`, transform: 'translate(-50%,-50%)' }}>
              <div className={`absolute inset-0 border-2 ${h.af.locked ? 'border-emerald-400' : 'border-amber-400 animate-pulse'} ${h.af.has ? 'rounded-sm' : 'rounded-full scale-[0.3]'}`} style={{ boxShadow: '0 0 8px rgba(0,0,0,.6)' }} />
              {h.af.has && (
                <div className={`absolute -top-5 left-0 text-[11px] whitespace-nowrap ${h.af.locked ? 'text-emerald-300' : 'text-amber-300'}`}>{h.af.name} · {fmtDist(h.af.dist)}</div>
              )}
            </div>
          )}
          {/* top bar */}
          <div className="absolute top-[7.5%] left-1/2 -translate-x-1/2 flex items-center gap-4 text-[11px] text-white/85 bg-black/35 rounded px-4 py-1 tabular-nums">
            <span>{c.body}</span><span className="text-white/40">|</span><span>{c.lens}</span><span className="text-white/40">|</span><span className="text-amber-300">{c.focal}mm</span>
            <span className="text-white/40">|</span><span>FOV {c.fov.toFixed(1)}°</span>
          </div>
          {/* left status */}
          <div className="absolute left-[8%] top-[18%] text-[11px] space-y-1 text-white/85">
            <div className={c.af ? 'text-emerald-300' : 'text-amber-300'}>{c.af ? 'AF-C SUBJECT TRACK' : 'MF  MANUAL FOCUS'}</div>
            <div>{c.drive === 'burst' ? <span className="text-red-300">▮▮▮ BURST</span> : '▮ SINGLE'}</div>
            <div className={c.stab ? 'text-sky-300' : 'text-white/40'}>{c.stab ? 'IS ON' : 'IS OFF'}</div>
            <div className="text-white/60">{c.wb}</div>
          </div>
          {/* right: exposure meter + tone preview */}
          <div className="absolute right-[8%] top-[18%] w-40 text-[11px]">
            <div className="text-[9px] uppercase tracking-wider text-white/45 mb-1">Exposure preview</div>
            <div className="flex items-end h-12 gap-[1px] bg-black/30 p-1 rounded">
              {hist.map((v, i) => <div key={i} className="flex-1 bg-white/70" style={{ height: `${v * 100}%` }} />)}
            </div>
            <div className="text-[9px] text-white/40 mt-0.5">Tones shift with exposure</div>
            <div className="mt-2 relative h-5 bg-black/35 rounded">
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/60" />
              {[-3, -2, -1, 1, 2, 3].map((t) => <div key={t} className="absolute bottom-0 w-px h-1.5 bg-white/40" style={{ left: `${50 + (t / 3) * 50}%` }} />)}
              <div className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 bg-amber-300 rounded transition-all" style={{ left: `${50 + (ev / 3) * 50}%` }} />
            </div>
            <div className={`text-center mt-1 font-semibold ${evCol}`}>{evState} {c.evErr > 0 ? '+' : ''}{c.evErr.toFixed(1)} EV</div>
          </div>
          {/* focus scale */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-[15%] w-[320px] text-[10px] text-white/70">
            <div className="relative h-3 bg-black/40 rounded">
              <div className="absolute inset-y-0 bg-emerald-400/40" style={{ left: `${logPos(c.dofNear) * 100}%`, width: `${Math.max(0.5, (logPos(isFinite(c.dofFar) ? c.dofFar : 2500) - logPos(c.dofNear)) * 100)}%` }} />
              <div className="absolute top-[-3px] bottom-[-3px] w-0.5 bg-amber-300" style={{ left: `${logPos(c.focus) * 100}%` }} />
            </div>
            <div className="flex justify-between mt-0.5"><span>1m</span><span>10m</span><span>100m</span><span>∞</span></div>
            <div className="text-center text-white/85">Focus {fmtDist(c.focus)} · depth of field {fmtDist(c.dofNear)} – {fmtDist(c.dofFar)}</div>
          </div>
          {/* bottom exposure bar */}
          <div className="absolute left-1/2 -translate-x-1/2 bottom-[7.5%] flex items-center gap-6 bg-black/50 backdrop-blur-sm rounded-lg px-6 py-2 tabular-nums">
            <Stat l="SHUTTER" v={fmtShutter(c.shutter)} k="Q/E" />
            <Stat l="APERTURE" v={`f/${c.aperture}`} k="R/T" />
            <Stat l="ISO" v={String(c.iso)} k="1/2" />
            <Stat l="EV COMP" v={`${c.ev > 0 ? '+' : ''}${c.ev.toFixed(1)}`} k="3/4" />
            <Stat l="FRAMES" v={String(c.shots)} k="" />
          </div>
          <div className="absolute left-1/2 -translate-x-1/2 bottom-[2%] text-[10px] text-white/45 whitespace-nowrap">
            Wheel zoom · [ ] focus · G AF/MF · B drive · N stabiliser · 5 WB · V lens · hold Shift to steady your breath · LMB shoot
          </div>
          {/* breath */}
          <div className="absolute right-[8%] bottom-[8%] w-28 text-[10px] text-white/70">STEADY BREATH<div className="mt-1 h-1.5 rounded bg-white/15 overflow-hidden"><div className="h-full bg-sky-300" style={{ width: `${h.breath}%` }} /></div></div>
        </>
      )}
      {/* shutter blackout */}
      <div className="absolute inset-0 bg-black" style={{ opacity: Math.min(0.92, h.flash * 1.1) }} />
    </div>
  );
}
const Stat = ({ l, v, k }: { l: string; v: string; k: string }) => (
  <div className="text-center">
    <div className="text-[9px] tracking-widest text-white/50">{l}</div>
    <div className="text-lg font-semibold text-white">{v}</div>
    {k && <div className="text-[9px] text-amber-300/70">{k}</div>}
  </div>
);
