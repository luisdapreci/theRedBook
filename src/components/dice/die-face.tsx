import { useId } from "react";
import { useTranslations } from "next-intl";
import { EYE, GANDALF, SUCCESS_ICON, type FeatFace } from "@/rules/dice";
import { EYE as EYE_ART, RUNE, SUCCESS, THORN } from "./book-glyphs";

/** `compact` swaps the thorn border for a plain rule, which reads better below ~40px. */
type Props = { className?: string; compact?: boolean };

// Twelve-sided Feat die face: a pentagon with a thorn border inside the rubric edge.
const PENTAGON = "24,3.5 44.9,18.7 36.9,43.3 11.1,43.3 3.1,18.7";
const PENTAGON_INNER = [[24, 9.5], [39.2, 20.6], [33.4, 38.4], [14.6, 38.4], [8.8, 20.6]];
const SQUARE_INNER = [[8.5, 8.5], [39.5, 8.5], [39.5, 39.5], [8.5, 39.5]];

export function FeatDie({ face, kept = true, compact = false, className = "h-12 w-12" }: Props & { face: FeatFace; kept?: boolean }) {
  const t = useTranslations("dice");
  const name = face === EYE ? t("eye") : face === GANDALF ? t("gandalf") : String(face);
  const label = kept ? name : `${name}, ${t("discarded")}`;
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={label} className={`${className} shrink-0 ${kept ? "" : "opacity-40"}`}>
      <title>{label}</title>
      <polygon points={PENTAGON} className="fill-parchment-light stroke-rubric" strokeWidth="1.8" strokeLinejoin="round" />
      {compact ? <InnerRule points={PENTAGON_INNER} /> : <ThornFrame points={PENTAGON_INNER} />}
      {face === EYE ? (
        <EyeGlyph />
      ) : face === GANDALF ? (
        <GandalfRune />
      ) : (
        <text x="24" y="27" textAnchor="middle" dominantBaseline="central" className="fill-rubric font-display" fontSize="16" fontWeight="700">
          {face}
        </text>
      )}
    </svg>
  );
}

/** 1-3 are printed in outline and 4-6 solid, with the Elvish Success icon beside the 6 (p. 18). */
export function SuccessDie({ face, dimmed = false, compact = false, className = "h-12 w-12" }: Props & { face: number; dimmed?: boolean }) {
  const t = useTranslations("dice");
  const icon = face === SUCCESS_ICON;
  const label = [String(face), icon && t("successIcon"), dimmed && t("countsZero")].filter(Boolean).join(", ");
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={label} className={`${className} shrink-0`}>
      <title>{label}</title>
      <g className={dimmed ? "opacity-35" : undefined}>
        <rect x="4" y="4" width="40" height="40" rx="4" className="fill-parchment-light stroke-rubric" strokeWidth="1.8" />
        {compact ? <InnerRule points={SQUARE_INNER} /> : <ThornFrame points={SQUARE_INNER} />}
        <text
          x={icon ? 19 : 24}
          y="25.5"
          textAnchor="middle"
          dominantBaseline="central"
          className={`font-display ${face <= 3 ? "fill-none stroke-rubric" : "fill-rubric"}`}
          fontSize="22"
          fontWeight="700"
          strokeWidth="1"
        >
          {face}
        </text>
        {icon && <SuccessIcon />}
      </g>
      {dimmed && <path d="M10 38 L38 10" className="stroke-blood" strokeWidth="3.5" strokeLinecap="round" />}
    </svg>
  );
}

function InnerRule({ points }: { points: number[][] }) {
  return <polygon points={points.join(" ")} className="fill-none stroke-rubric" strokeWidth="1" strokeLinejoin="round" />;
}

function ThornFrame({ points }: { points: number[][] }) {
  const id = useId();
  return (
    <g className="fill-rubric">
      <defs>
        <path id={id} d={THORN} />
      </defs>
      {points.map(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        const len = Math.hypot(x2 - x1, y2 - y1);
        const n = Math.max(1, Math.round(len / 8));
        const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
        // Clockwise edges put the sprouts on the outside.
        return (
          <g key={i} transform={`translate(${x1} ${y1}) rotate(${angle.toFixed(2)})`}>
            {Array.from({ length: n }, (_, k) => (
              <use key={k} href={`#${id}`} transform={`translate(${((k * len) / n).toFixed(2)} 0) scale(${(len / n / 76).toFixed(4)}) translate(0 -56.5)`} />
            ))}
          </g>
        );
      })}
    </g>
  );
}

function EyeGlyph() {
  return <path d={EYE_ART} transform="translate(11 20.45) scale(0.26)" className="fill-rubric" />;
}

function GandalfRune() {
  return <path d={RUNE} transform="translate(16 15) scale(0.22)" className="fill-rubric" />;
}

function SuccessIcon() {
  return <path d={SUCCESS} transform="translate(28.5 14.5) scale(0.115)" className="fill-rubric" />;
}
