import { EYE, GANDALF, SUCCESS_ICON, type FeatFace } from "@/rules/dice";

type Props = { kept?: boolean; dimmed?: boolean };

const base =
  "inline-flex h-11 w-11 items-center justify-center rounded-md border-2 font-display text-lg font-bold shadow-sm";

export function FeatDie({
  face,
  kept = true,
  labels,
}: Props & { face: FeatFace; labels: { eye: string; gandalf: string } }) {
  const tone = kept ? "border-blood bg-parchment-light text-ink" : "border-ink/20 bg-parchment text-ink/40";
  const label = face === EYE ? labels.eye : face === GANDALF ? labels.gandalf : undefined;
  return (
    <span className={`${base} ${tone}`} title={label}>
      {face === EYE ? (
        <>
          <EyeGlyph />
          <span className="sr-only">{label}</span>
        </>
      ) : face === GANDALF ? (
        <span aria-label={label}>ᚷ</span>
      ) : (
        face
      )}
    </span>
  );
}

export function SuccessDie({ face, dimmed = false }: Props & { face: number }) {
  const outlined = face <= 3;
  const tone = dimmed
    ? "border-ink/20 text-ink/30 line-through"
    : face === SUCCESS_ICON
      ? "border-gold bg-gold/20 text-ink ring-2 ring-gold"
      : outlined
        ? "border-ink/50 bg-transparent text-ink/70"
        : "border-ink bg-ink text-parchment";
  return <span className={`${base} ${tone}`}>{face}</span>;
}

function EyeGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
      <path d="M2 12c4-6 16-6 20 0-4 6-16 6-20 0z" fill="#d35400" />
      <ellipse cx="12" cy="12" rx="1.4" ry="4.5" fill="#1a0a00" />
    </svg>
  );
}
