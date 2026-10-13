import { useTranslations } from "next-intl";
import { EYE, GANDALF, SUCCESS_ICON, type FeatFace } from "@/rules/dice";

type Props = { className?: string };

// Twelve-sided Feat die face: a pentagon with a doubled rubric border.
const PENTAGON = "24,3.5 44.9,18.7 36.9,43.3 11.1,43.3 3.1,18.7";
const PENTAGON_INNER = "24,7.5 41.1,19.9 34.6,40.1 13.4,40.1 6.9,19.9";

export function FeatDie({ face, kept = true, className = "h-12 w-12" }: Props & { face: FeatFace; kept?: boolean }) {
  const t = useTranslations("dice");
  const label = face === EYE ? t("eye") : face === GANDALF ? t("gandalf") : String(face);
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={label} className={`${className} shrink-0 ${kept ? "" : "opacity-40"}`}>
      <title>{label}</title>
      <polygon points={PENTAGON} className="fill-parchment-light stroke-rubric" strokeWidth="1.8" strokeLinejoin="round" />
      <polygon points={PENTAGON_INNER} className="fill-none stroke-rubric" strokeWidth="0.7" strokeLinejoin="round" />
      {face === EYE ? (
        <EyeGlyph />
      ) : face === GANDALF ? (
        <GandalfRune />
      ) : (
        <text x="24" y="27" textAnchor="middle" dominantBaseline="central" className="fill-ink font-display" fontSize="16" fontWeight="700">
          {face}
        </text>
      )}
    </svg>
  );
}

/** 1-3 are printed in outline and 4-6 solid, with the Elvish Success icon beside the 6 (p. 18). */
export function SuccessDie({ face, dimmed = false, className = "h-12 w-12" }: Props & { face: number; dimmed?: boolean }) {
  const icon = face === SUCCESS_ICON;
  return (
    <svg viewBox="0 0 48 48" role="img" aria-label={String(face)} className={`${className} shrink-0 ${dimmed ? "opacity-40" : ""}`}>
      <rect x="4" y="4" width="40" height="40" rx="4" className={`${icon ? "fill-gold/25" : "fill-parchment-light"} stroke-ink`} strokeWidth="1.8" />
      <rect x="7.5" y="7.5" width="33" height="33" rx="2" className="fill-none stroke-ink/50" strokeWidth="0.7" />
      <text
        x={icon ? 19 : 24}
        y="25.5"
        textAnchor="middle"
        dominantBaseline="central"
        className={`font-display ${face <= 3 ? "fill-none stroke-ink" : "fill-ink"}`}
        fontSize="22"
        fontWeight="700"
        strokeWidth="1"
      >
        {face}
      </text>
      {icon && <SuccessIcon />}
      {dimmed && <path d="M9 39 L39 9" className="stroke-blood" strokeWidth="2" strokeLinecap="round" />}
    </svg>
  );
}

function EyeGlyph() {
  return (
    <g transform="translate(12 14)" className="stroke-rubric" strokeLinecap="round" fill="none">
      <path d="M1.5 12 C6 5.5 18 5.5 22.5 12 C18 18.5 6 18.5 1.5 12 Z" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.8" className="fill-rubric" stroke="none" />
      <ellipse cx="12" cy="12" rx="0.9" ry="3" className="fill-parchment-light" stroke="none" />
      <path d="M12 2.5 V5.5 M6.5 4 L8 6.8 M17.5 4 L16 6.8" strokeWidth="1.2" />
    </g>
  );
}

function GandalfRune() {
  return (
    <g transform="translate(13 12)" className="stroke-rubric" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 2 V22" strokeWidth="2.4" />
      <path d="M9 3 C13 2.5 16 4 15 7 L9 12.5" strokeWidth="2" />
      <path d="M6.5 22 H11.5" strokeWidth="1.4" />
    </g>
  );
}

function SuccessIcon() {
  return (
    <g transform="translate(28.5 17)" className="stroke-rubric" fill="none" strokeWidth="1.6" strokeLinecap="round">
      <path d="M1 3.5 C1 1.8 2 1.2 3.5 1.2 H11" />
      <path d="M7 1.2 C3.5 4.5 3 9 5 11.5 C6.5 13.3 9.5 13 11 11" />
    </g>
  );
}
