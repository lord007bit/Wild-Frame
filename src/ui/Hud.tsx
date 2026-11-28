import { useEffect, useRef, ReactElement } from 'react';
import { useHud, useStore, MISSIONS } from '../game/state';
import { engine } from '../game/engine';
import { PhotoRecord } from '../game/photo';
import { Bar, clockStr, gradeBg, money } from './common';
import { Viewfinder } from './Viewfinder';

const POI_COL: Record<string, string> = { station: '#f5c76a', camp: '#ff9a4a', lookout: '#6ad0ff', hidden: '#d98aff', landmark: '#9fe08a' };

function Compass({ heading, pois }: { heading: number; pois: { id: string; name: string; type: string; bearing: number; dist: number }[] }) {
  const items: ReactElement[] = [];
  for (let d = 0; d < 360; d += 15) {
    const rel = ((d - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 70) continue;
    const label = d % 90 === 0 ? ['N', 'E', 'S', 'W'][d / 90] : d % 30 === 0 ? String(d) : '';
    items.push(
      <div key={d} className="absolute top-0 flex flex-col items-center" style={{ left: `${50 + (rel / 70) * 50}%`, transform: 'translateX(-50%)', opacity: 1 - Math.abs(rel) / 85 }}>
        <div className={`w-px ${d % 90 === 0 ? 'h-3 bg-amber-300' : d % 30 === 0 ? 'h-2 bg-white/80' : 'h-1.5 bg-white/40'}`} />
        <div className={`text-[10px] mt-0.5 ${d % 90 === 0 ? 'text-amber-300 font-bold text-xs' : 'text-white/70'}`}>{label}</div>
      </div>
    );
  }
  const marks = pois.filter((p) => p.dist < 900).map((p) => {
    const rel = ((p.bearing - heading + 540) % 360) - 180;
    if (Math.abs(rel) > 70) return null;
    return (
      <div key={p.id} className="absolute top-5 flex flex-col items-center" style={{ left: `${50 + (rel / 70) * 50}%`, transform: 'translateX(-50%)' }}>
        <div className="w-2.5 h-2.5 rotate-45 border border-black/50" style={{ background: POI_COL[p.type] }} />
        <div className="text-[9px] text-white/80 whitespace-nowrap mt-1 drop-shadow">{p.name} · {Math.round(p.dist)}m</div>
      </div>
    );
  });
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[min(640px,60vw)] h-14 pointer-events-none">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-0 h-0 border-x-4 border-x-transparent border-t-[6px] border-t-amber-300 -translate-y-1" />
      <div className="relative w-full h-full" style={{ maskImage: 'linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 15%, #000 85%, transparent)' }}>{items}{marks}</div>
      <div className="absolute -bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-white/80 tabular-nums">{Math.round(heading)}°</div>
    </div>
  );
}

function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useStore();
  useEffect(() => {
    let raf = 0, last = 0;
    const R = 88;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 90) return;
      last = t;
      const e = engine, c = ref.current;
      if (!e || !c || !e.mapCanvas) return;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, R * 2, R * 2);
      const s = (R * 2) / 520;
      const px = e.pos.x, pz = e.pos.z;
      ctx.save();
      ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#0b1410'; ctx.fillRect(0, 0, R * 2, R * 2);
      ctx.translate(R, R); ctx.rotate(e.yaw);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(e.mapCanvas, -(px + 1024) * s, -(pz + 1024) * s, 2048 * s, 2048 * s);
      for (const p of e.pois) {
        if (!(st.save.pois[p.id] || p.known)) continue;
        const x = (p.x - px) * s, y = (p.z - pz) * s;
        if (Math.hypot(x, y) > R) continue;
        ctx.fillStyle = POI_COL[p.type]; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      if (st.has('tracker')) {
        for (const a of e.animals) {
          if (a.dead || !st.save.guide[a.sp.id]?.seen) continue;
          const dx = a.pos.x - px, dz = a.pos.z - pz;
          if (Math.hypot(dx, dz) > 220) continue;
          ctx.fillStyle = a.isPred ? '#ff6a5a' : '#ffe27a';
          ctx.beginPath(); ctx.arc(dx * s, dz * s, 2.5, 0, 6.3); ctx.fill();
        }
      }
      ctx.restore();
      // player + north
      ctx.save(); ctx.translate(R, R);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
      const nx = Math.sin(e.yaw) * (R - 11), ny = -Math.cos(e.yaw) * (R - 11);
      ctx.fillStyle = '#f5c76a'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny);
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [st]);
  return <canvas ref={ref} width={176} height={176} className="rounded-full border-2 border-white/30 shadow-xl bg-black/40" />;
}

export function Toasts() {
  const st = useStore();
  const col = { info: 'border-sky-400/50', good: 'border-emerald-400/60', rare: 'border-fuchsia-400/70', warn: 'border-red-400/70' };
  return (
    <div className="fixed right-4 top-52 z-30 flex flex-col gap-2 w-72 pointer-events-none">
      {st.toasts.map((t) => (
        <div key={t.id} className={`rounded-lg border ${col[t.kind]} bg-black/65 backdrop-blur px-3 py-2 animate-[fadein_.3s_ease]`}>
          <div className="text-sm font-semibold text-white">{t.title}</div>
          {t.text && <div className="text-xs text-white/70 mt-0.5">{t.text}</div>}
        </div>
      ))}
    </div>
  );
}

export function PhotoCard({ shot, onClose, onOpen }: { shot: { rec: PhotoRecord; info: { newSp: string[]; newBeh: string[]; xp: number }; burst: number; key: number } | null; onClose: () => void; onOpen: () => void }) {
  useEffect(() => {
    if (!shot) return;
    const t = setTimeout(onClose, 9000);
    return () => clearTimeout(t);
  }, [shot, onClose]);
  if (!shot) return null;
  const { rec, info, burst } = shot;
  const subj = rec.primary >= 0 ? rec.subjects[rec.primary] : null;
  return (
    <div className="fixed left-5 bottom-24 z-30 w-[380px] rounded-xl border border-white/15 bg-black/70 backdrop-blur-md overflow-hidden shadow-2xl animate-[slidein_.35s_ease]" onClick={onOpen}>
      <div className="relative">
        <img src={rec.img} className="w-full h-[200px] object-cover" />
        <div className={`absolute top-2 right-2 w-12 h-12 rounded-lg ${gradeBg(rec.grade)} text-white text-3xl font-black flex items-center justify-center shadow-lg`}>{rec.grade}</div>
        {burst > 1 && <div className="absolute top-2 left-2 text-[11px] px-2 py-0.5 rounded bg-black/60 text-white">Burst ×{burst} · best frame kept</div>}
        <div className="absolute bottom-0 inset-x-0 p-2 bg-gradient-to-t from-black/90 to-transparent">
          <div className="text-white font-semibold text-sm">{rec.label}{subj ? ` — ${subj.behaviorLabel}` : ''}</div>
        </div>
      </div>
      <div className="p-3 text-xs text-white/80 space-y-1.5">
        <div className="flex justify-between"><span>Score <b className="text-white text-sm">{rec.score}</b>/100</span><span>Value <b className="text-amber-300 text-sm">{money(rec.value)} cr</b></span><span>+{info.xp} XP</span></div>
        {info.newSp.length > 0 && <div className="text-emerald-300">★ New species photographed: {info.newSp.join(', ')}</div>}
        {info.newBeh.length > 0 && <div className="text-sky-300">◆ New behaviour documented: {info.newBeh.join(', ')}</div>}
        <ul className="list-disc ml-4 text-white/65 space-y-0.5">{rec.notes.slice(0, 3).map((n, i) => <li key={i}>{n}</li>)}</ul>
        <div className="text-white/40 text-[10px]">Click to open in gallery · saved automatically · sell or submit it from the Journal (Tab)</div>
      </div>
    </div>
  );
}

export function Hud() {
  const h = useHud();
  const st = useStore();
  if (!h) return null;
  const lvl = st.level;
  const active = MISSIONS.filter((m) => !st.save.missions[m.id]?.done && m.minLevel <= lvl)[0];
  const raised = h.raised > 0.85;
  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none text-white" style={{ fontFamily: 'ui-sans-serif, system-ui' }}>
      {!raised && <Compass heading={h.heading} pois={h.poiList} />}
      {!raised && (
        <>
          <div className="absolute top-4 left-4 text-xs space-y-1">
            <div className="rounded-lg bg-black/40 backdrop-blur px-3 py-2 border border-white/10">
              <div className="text-xl font-light tabular-nums tracking-wider">{clockStr(h.hour)} <span className="text-xs text-white/50">Day {h.day}</span></div>
              <div className="text-white/70">{h.weather} · {h.temp}°C</div>
              <div className="text-amber-200/90">{h.biome}</div>
              <div className="text-white/40">Elev {Math.round(h.alt)}m · wind {h.windSpeed.toFixed(0)} m/s</div>
            </div>
            {active && (
              <div className="rounded-lg bg-black/40 backdrop-blur px-3 py-2 border border-white/10 max-w-[260px]">
                <div className="text-[10px] tracking-widest text-amber-300 uppercase">Current assignment</div>
                <div className="text-sm font-semibold">{active.title}</div>
                <div className="text-white/60 leading-snug">{active.brief}</div>
              </div>
            )}
          </div>
          <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
            <Minimap />
            <div className="flex items-center gap-2 text-[11px] bg-black/40 rounded-full px-3 py-1 border border-white/10">
              <span>👁</span><div className="w-20"><Bar v={1 - h.stealth} color={h.stealth > 0.5 ? 'bg-emerald-400' : h.stealth > 0.25 ? 'bg-amber-400' : 'bg-red-500'} /></div>
              <span className="text-white/60">stealth</span>
              <span className={`font-bold ${h.alerts > 0 ? 'text-red-400' : h.stealthLabel === 'HIDDEN' ? 'text-emerald-300' : 'text-amber-300'}`}>{h.stealthLabel}</span>
              {h.alerts > 0 && <span className="text-red-300">·{h.alerts} aware</span>}
              <span className="text-white/50 ml-1" style={{ display: 'inline-block', transform: `rotate(${h.windDir - h.heading}deg)` }}>↑</span><span className="text-white/60">wind</span>
            </div>
            <div className="text-[11px] text-amber-200 bg-black/40 rounded-full px-3 py-1 border border-white/10">{money(st.save.credits)} cr · Lv {lvl}</div>
            {h.fps > 0 && (
              <div className="flex items-center gap-2 text-[11px] bg-black/40 rounded-full px-3 py-1 border border-white/10">
                <span className={`font-bold ${h.perfTier === 'HI' ? 'text-emerald-300' : h.perfTier === 'MED' ? 'text-amber-300' : 'text-red-400'}`}>{Math.round(h.fps)} fps</span>
                <span className="text-white/50">·</span>
                <span className="text-white/60">{Math.round(h.perfScale * 100)}% res</span>
              </div>
            )}
          </div>
          <div className="absolute left-5 bottom-5 w-52 space-y-1.5">
            {h.health < 99 && <div><div className="text-[10px] text-white/60">HEALTH</div><Bar v={h.health / 100} color="bg-red-500" /></div>}
            {h.stamina < 99 && <div><div className="text-[10px] text-white/60">STAMINA</div><Bar v={h.stamina / 100} color="bg-amber-400" /></div>}
            <div className="text-[10px] text-white/45">{h.crouch ? 'CROUCHING · ' : ''}{h.sprint ? 'SPRINTING · ' : ''}Hold RMB / F: raise camera · Tab: journal</div>
          </div>
          <div className="absolute left-1/2 top-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70 shadow" />
          {h.prompt && <div className="absolute left-1/2 bottom-28 -translate-x-1/2 px-4 py-2 rounded-lg bg-black/60 border border-amber-300/50 text-amber-200 text-sm">{h.prompt}</div>}
          {h.nearPoi && <div className="absolute left-1/2 top-24 -translate-x-1/2 text-xs text-white/60 tracking-widest uppercase">{h.nearPoi}</div>}
        </>
      )}
      {h.raised > 0.3 && <Viewfinder h={h} />}
      {h.hurt > 0.01 && <div className="absolute inset-0" style={{ boxShadow: `inset 0 0 160px rgba(200,0,0,${h.hurt * 0.7})` }} />}
    </div>
  );
}
