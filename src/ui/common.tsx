import { ReactNode } from 'react';

export const Stars = ({ n, max = 5, size = 12 }: { n: number; max?: number; size?: number }) => (
  <span className="inline-flex gap-[1px]" style={{ fontSize: size }}>
    {Array.from({ length: max }).map((_, i) => (
      <span key={i} className={i < n ? 'text-amber-300' : 'text-white/20'}>★</span>
    ))}
  </span>
);

export const gradeColor = (g: string) =>
  ({ S: 'text-fuchsia-300', A: 'text-emerald-300', B: 'text-sky-300', C: 'text-amber-200', D: 'text-orange-300', F: 'text-red-400' } as Record<string, string>)[g] || 'text-white';
export const gradeBg = (g: string) =>
  ({ S: 'bg-fuchsia-500/80', A: 'bg-emerald-500/80', B: 'bg-sky-500/80', C: 'bg-amber-500/80', D: 'bg-orange-500/80', F: 'bg-red-600/80' } as Record<string, string>)[g] || 'bg-white/20';

export const Bar = ({ v, color = 'bg-emerald-400', h = 6 }: { v: number; color?: string; h?: number }) => (
  <div className="w-full rounded-full bg-white/10 overflow-hidden" style={{ height: h }}>
    <div className={`h-full rounded-full ${color} transition-all`} style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} />
  </div>
);

export const Panel = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-xl border border-white/10 bg-black/45 backdrop-blur-md ${className}`}>{children}</div>
);

export const Btn = ({ children, onClick, kind = 'default', disabled, className = '', ariaLabel }: { children: ReactNode; onClick?: () => void; kind?: 'default' | 'primary' | 'danger' | 'ghost'; disabled?: boolean; className?: string; ariaLabel?: string }) => {
  const k = {
    default: 'bg-white/10 hover:bg-white/20 text-white border-white/15',
    primary: 'bg-amber-400 hover:bg-amber-300 text-black border-amber-200 font-semibold',
    danger: 'bg-red-600/70 hover:bg-red-500 text-white border-red-400/40',
    ghost: 'bg-transparent hover:bg-white/10 text-white/80 border-transparent',
  }[kind];
  return (
    <button disabled={disabled} onClick={onClick} aria-label={ariaLabel} className={`px-4 py-2 rounded-lg border text-sm transition disabled:opacity-40 disabled:cursor-not-allowed ${k} ${className}`}>
      {children}
    </button>
  );
};

export const money = (n: number) => n.toLocaleString('en-US');
export const clockStr = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
