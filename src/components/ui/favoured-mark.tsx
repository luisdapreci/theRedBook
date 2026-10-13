/** The character sheet's Favoured Skill box: filled when favoured. Drawn in currentColor so it works on selected chips. */
export function FavouredMark({ on, className = "" }: { on: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={`inline-block h-[0.8em] w-[0.8em] shrink-0 align-[-0.05em] ${className}`}>
      <rect x="1" y="1" width="10" height="10" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
