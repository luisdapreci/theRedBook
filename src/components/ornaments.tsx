// Ornaments traced from the Core Rulebook page art; the SVGs live in public/ornaments.

export function HeaderBand() {
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-4xl px-4">
      <div className="aspect-[1298/118] w-full bg-[url(/ornaments/header-band.svg)] bg-contain bg-center bg-no-repeat" />
    </div>
  );
}

export function ThornRule({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`aspect-[1182/98] w-full bg-[url(/ornaments/thorn-rule.svg)] bg-contain bg-center bg-no-repeat ${className}`}
    />
  );
}

const SPRIG = "aspect-[57/58] h-full shrink-0 bg-[url(/ornaments/corner-sprig.svg)] bg-contain bg-no-repeat";

/** Double rule capped by the book's sprig at both ends; the middle lines match the sprig's (viewBox height 58). */
export function SprigRule({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex h-7 w-full sm:h-9 ${className}`}>
      <div className={SPRIG} />
      <svg viewBox="0 0 100 58" preserveAspectRatio="none" className="-mx-1 h-full min-w-0 flex-1 fill-rubric">
        <rect y="38.5" width="100" height="1.3" />
        <rect y="44.2" width="100" height="1.1" />
      </svg>
      <div className={`${SPRIG} -scale-x-100`} />
    </div>
  );
}
