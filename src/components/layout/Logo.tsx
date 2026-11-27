export function LogoMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="6.5" fill="var(--c-fg)" />
      <path d="M6.2 19.2V11.4a5.8 5.8 0 0 1 11.6 0v7.8q-1.45-1.6-2.9 0q-1.45-1.6-2.9 0q-1.45-1.6-2.9 0q-1.45-1.6-2.9 0z" fill="var(--c-bg)" />
      <ellipse cx="10.05" cy="11.9" rx="1.1" ry="1.45" fill="var(--c-accent)" />
      <ellipse cx="13.95" cy="11.9" rx="1.1" ry="1.45" fill="var(--c-accent)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="text-[15px] font-bold tracking-[-0.02em] text-fg">
      phantom<span className="text-accent">.</span>
    </span>
  );
}
