/** Edges of a diamond, each overshooting its corners by `k` like the hand-ruled sheet. */
function ruledDiamond(cx: number, cy: number, h: number, k: number) {
  return [
    `M${cx - k} ${cy - h - k}L${cx + h + k} ${cy + k}`,
    `M${cx + h + k} ${cy - k}L${cx - k} ${cy + h + k}`,
    `M${cx + k} ${cy + h + k}L${cx - h - k} ${cy - k}`,
    `M${cx - h - k} ${cy + k}L${cx + k} ${cy - h - k}`,
  ].join("");
}

const diamond = (cx: number, cy: number, h: number) => `${cx},${cy - h} ${cx + h},${cy} ${cx},${cy + h} ${cx - h},${cy}`;

const BIG = { cx: 62, cy: 75, h: 44 };
const UP = { cx: 106, cy: 41, h: 22 };
const DOWN = { cx: 106, cy: 109, h: 22 };

type Props = {
  name: string;
  tn: number;
  rating: number;
  derived: { label: string; value: number | string };
  labels: { tn: string; targetNumber: string; rating: string };
};

/** Attribute block of the character sheet: TN in the large diamond, rating above, derived stat below. */
export function AttributeDiamond({ name, tn, rating, derived, labels }: Props) {
  return (
    <figure className="flex flex-col items-center">
      <figcaption className="font-display text-sm font-bold uppercase tracking-wider text-rubric sm:text-base">{name}</figcaption>
      <div className="relative w-full max-w-44">
        <svg
          viewBox="0 0 150 150"
          role="img"
          aria-label={`${name}: ${labels.targetNumber} ${tn}, ${labels.rating} ${rating}, ${derived.label} ${derived.value}`}
          className="w-full"
        >
          <g className="stroke-rubric" fill="none" strokeLinecap="round">
            <Vine />
            <polygon points={diamond(BIG.cx, BIG.cy, BIG.h)} className="fill-parchment-light" stroke="none" />
            <path d={ruledDiamond(BIG.cx, BIG.cy, BIG.h, 1.8)} strokeWidth="1.6" />
            <polygon points={diamond(BIG.cx, BIG.cy, BIG.h - 6)} strokeWidth="1" />
            {[UP, DOWN].map((d) => (
              <g key={d.cy}>
                <polygon points={diamond(d.cx, d.cy, d.h)} className="fill-parchment-light" stroke="none" />
                <path d={ruledDiamond(d.cx, d.cy, d.h, 1.4)} strokeWidth="1.4" />
              </g>
            ))}
          </g>
          <g className="fill-rubric font-display" textAnchor="middle" dominantBaseline="central" fontWeight="700">
            <text x={BIG.cx} y={BIG.cy + 1} fontSize="32">
              {tn}
            </text>
            <text x={UP.cx} y={UP.cy + 1} fontSize="20">
              {rating}
            </text>
            <text x={DOWN.cx} y={DOWN.cy + 1} fontSize="20">
              {derived.value}
            </text>
          </g>
        </svg>
        {/* HTML labels keep a readable size when the diagram shrinks on phones. */}
        <span aria-hidden="true" className={`${LABEL} left-[18.7%] top-[77%]`}>
          <span className="sm:hidden">{labels.tn}</span>
          <span className="hidden w-min whitespace-normal text-center sm:block">{labels.targetNumber}</span>
        </span>
        <span aria-hidden="true" className={`${LABEL} left-[70.7%] top-[6%]`}>
          {labels.rating}
        </span>
        {/* Phones: pin the long derived label to the right edge so it can't spill into the next column. */}
        <span aria-hidden="true" className={`${LABEL} top-[96%] left-[70.7%] max-sm:right-0 max-sm:left-auto max-sm:translate-x-0`}>
          {derived.label}
        </span>
      </div>
    </figure>
  );
}

// The sheet's labels are bold ink capitals in the body serif.
const LABEL =
  "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-serif text-[10px] font-bold uppercase leading-none tracking-wide text-ink sm:text-xs";

function Vine() {
  return (
    <g strokeWidth="1.2">
      <path d="M16 76 C11 76 9 80 5 79 C1.5 78 1.5 73 4.5 72.5 C7 72 7.5 75 5.5 75.5" />
      <path d="M12 77.5 C10 83 13 88 18 88.5 C20.5 88.7 21 86 19 85.5" />
      <path d="M10 77 C8 71 11 67 15 66 C14.5 71 13 74 10 77 Z" className="fill-rubric" />
      <path d="M39 54 C33 47 38 42 34.5 36.5 C33 34 34.5 31.5 37 32.5" />
      <path d="M35.5 44 C38.5 42.5 40 40 39.5 37 C37 38.5 35.5 41 35.5 44 Z" className="fill-rubric" />
    </g>
  );
}
