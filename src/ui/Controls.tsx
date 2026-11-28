const MOVE: [string, string][] = [
  ['W A S D', 'Move'], ['Shift', 'Sprint (hold)'], ['C', 'Crouch (quiet, steady)'], ['Z', 'Toggle slow walk (very quiet)'], ['Space', 'Jump'],
  ['Mouse', 'Look'], ['E', 'Use camp / interact'], ['Tab', 'Journal (missions, guide, gallery, gear)'], ['M / J', 'Map / Field guide'],
];
const CAM: [string, string][] = [
  ['Right Mouse / F', 'Raise camera to your eye'], ['Left Mouse', 'Take photo (hold for burst)'], ['Mouse Wheel', 'Zoom (focal length)'], ['Q / E', 'Shutter speed slower / faster'],
  ['R / T', 'Aperture wider / narrower'], ['1 / 2', 'ISO lower / higher'], ['3 / 4', 'Exposure compensation − / +'], ['5', 'Cycle white balance'], ['G', 'Autofocus / manual focus'],
  ['[ / ]', 'Manual focus nearer / farther'], ['B', 'Drive: single / burst'], ['N', 'Image stabilisation on / off'], ['V', 'Swap lens'], ['Shift (raised)', 'Hold your breath – steadier shots'],
];
export default function Controls({ compact = false }: { compact?: boolean }) {
  const col = (title: string, rows: [string, string][]) => (
    <div>
      <div className="text-amber-300 text-xs tracking-widest uppercase mb-2">{title}</div>
      <div className="space-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className={`flex items-center gap-3 ${compact ? 'text-xs' : 'text-sm'}`}>
            <kbd className="min-w-[88px] text-center px-2 py-0.5 rounded bg-white/10 border border-white/15 text-[11px] text-white/90 whitespace-nowrap">{k}</kbd>
            <span className="text-white/75">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
  return <div className="grid md:grid-cols-2 gap-6">{col('Exploration', MOVE)}{col('Photography', CAM)}</div>;
}
