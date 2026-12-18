import { useEffect, useRef } from 'react';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
        </defs>
        <rect width="32" height="32" rx="9" className="fill-surface-2" />
        <g fill="url(#lg)">
          <rect x="7" y="13" width="3" height="6" rx="1.5" />
          <rect x="12" y="9" width="3" height="14" rx="1.5" />
          <rect x="17" y="6" width="3" height="20" rx="1.5" />
          <rect x="22" y="11" width="3" height="10" rx="1.5" />
        </g>
      </svg>
      <span>
        Interview<span className="text-faint">Practice</span>
      </span>
    </span>
  );
}

/**
 * Static interviewer image (spec: a static image, no animated avatar).
 * An abstract, friendly-but-neutral illustrated portrait.
 */
export function InterviewerPortrait({ speaking, className = '' }: { speaking?: boolean; className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded-3xl border bg-gradient-to-b from-surface-2 to-transparent transition-[border-color,box-shadow] duration-300 ${
        speaking ? 'border-accent/60 shadow-[0_0_0_4px_var(--accent-soft)]' : 'border-line'
      } ${className}`}
    >
      <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="Interviewer">
        <defs>
          <linearGradient id="bgp" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="1" stopColor="var(--accent-2)" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="suit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2c3044" />
            <stop offset="1" stopColor="#1b1e2c" />
          </linearGradient>
        </defs>
        <rect width="200" height="200" fill="url(#bgp)" />
        <circle cx="160" cy="40" r="46" fill="var(--accent-2)" opacity="0.08" />
        {/* shoulders / jacket */}
        <path d="M30 200c4-38 30-58 70-58s66 20 70 58z" fill="url(#suit)" />
        <path d="M84 146l16 22 16-22" fill="#e9ebf2" />
        <path d="M97 160h6l3 40h-12z" fill="var(--accent)" opacity="0.9" />
        {/* neck + head */}
        <rect x="88" y="112" width="24" height="26" rx="10" fill="#c99a7c" />
        <ellipse cx="100" cy="92" rx="31" ry="35" fill="#d8a888" />
        {/* hair */}
        <path d="M68 88c-2-26 14-42 34-42 20 0 34 14 32 38-6-12-16-18-30-19-14-1-26 6-36 23z" fill="#2a2320" />
        {/* features */}
        <ellipse cx="89" cy="94" rx="3" ry="3.4" fill="#2a2320" />
        <ellipse cx="111" cy="94" rx="3" ry="3.4" fill="#2a2320" />
        <path d="M84 84q5-3 10 0M106 84q5-3 10 0" stroke="#2a2320" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d="M92 110q8 4 16 0" stroke="#8a5a45" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/**
 * Audio bars showing who is talking. `level` is read every frame (0..1);
 * when `synthetic` is true the bars animate on their own (the interviewer's
 * voice comes from speech synthesis, which can't be metered).
 */
export function Waves({
  getLevel,
  active,
  synthetic,
  tone = 'accent',
  bars = 18,
  className = '',
}: {
  getLevel?: () => number;
  active: boolean;
  synthetic?: boolean;
  tone?: 'accent' | 'teal';
  bars?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const levelRef = useRef(getLevel);
  levelRef.current = getLevel;
  useEffect(() => {
    let raf = 0;
    const els = Array.from(ref.current?.children ?? []) as HTMLElement[];
    const phases = els.map((_, i) => i * 0.7);
    const tick = (t: number) => {
      const lvl = active ? (synthetic ? 0.55 + 0.35 * Math.sin(t / 180) : (levelRef.current?.() ?? 0)) : 0;
      els.forEach((el, i) => {
        const shape = 0.35 + 0.65 * Math.abs(Math.sin(t / (synthetic ? 140 : 220) + phases[i]));
        const center = 1 - Math.abs(i - (els.length - 1) / 2) / els.length;
        const h = active ? Math.max(0.12, lvl * shape * (0.55 + center)) : 0.12;
        el.style.transform = `scaleY(${Math.min(1, h)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, synthetic]);
  const color = tone === 'accent' ? 'bg-accent' : 'bg-accent-2';
  return (
    <div ref={ref} className={`flex h-8 items-center gap-[3px] ${className}`} aria-hidden>
      {Array.from({ length: bars }).map((_, i) => (
        <span
          key={i}
          className={`h-full w-[3px] origin-center rounded-full transition-colors ${active ? color : 'bg-line-strong'}`}
          style={{ transform: 'scaleY(0.12)' }}
        />
      ))}
    </div>
  );
}
