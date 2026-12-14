/** Caliper / two-ruler mark: one ruler measured, one ruler cut. */
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden style={{ filter: "drop-shadow(0 0 6px rgba(92,225,255,0.35)) drop-shadow(0 0 8px rgba(255,90,31,0.25))" }}>
      <g transform="rotate(-14 16 16)">
        <rect x="4.5" y="8.5" width="23" height="6.5" rx="1.6" stroke="#5CE1FF" strokeWidth="1.5" />
        <path d="M8.5 8.5v2.8M12 8.5v1.7M15.5 8.5v2.8M19 8.5v1.7M22.5 8.5v2.8" stroke="#5CE1FF" strokeWidth="1.2" strokeLinecap="round" />
      </g>
      <g transform="rotate(8 16 16)">
        <rect x="4.5" y="17" width="23" height="6.5" rx="1.6" fill="#FF5A1F" />
        <path d="M10.5 23.5v-2.6M14 23.5v-1.6M17.5 23.5v-2.6M21 23.5v-1.6" stroke="#07080A" strokeWidth="1.2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-none">
        <div className="text-[13px] font-semibold uppercase tracking-[0.28em]">Measure Twice</div>
        <div className="mt-[4px] font-mono text-[9px] uppercase tracking-[0.22em] text-faint">
          Simulate twice<span className="text-dream"> · </span>Act once
        </div>
      </div>
    </div>
  );
}
