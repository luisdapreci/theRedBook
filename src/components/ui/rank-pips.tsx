/** Skill and proficiency ranks as the sheet's row of diamonds. */
export function RankPips({ value, max = 6 }: { value: number; max?: number }) {
  return (
    <span role="img" aria-label={String(value)} className="inline-flex gap-0.5">
      {Array.from({ length: Math.max(max, value) }, (_, i) => (
        <svg key={i} viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="6"
            height="6"
            transform="rotate(45 5 5)"
            className={i < value ? "fill-rubric stroke-rubric" : "fill-none stroke-rubric/35"}
            strokeWidth="1"
          />
        </svg>
      ))}
    </span>
  );
}
