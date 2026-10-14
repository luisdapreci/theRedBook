// Ornaments traced from the Core Rulebook and character-sheet art; the SVGs live in public/ornaments.
import type { ReactNode } from "react";
import { kinOf } from "@/rules/constants";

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

const BANNER_KINS = ["dwarves", "elves", "hobbits"];
const BAND = "min-w-6 flex-1 bg-[length:auto_100%] bg-no-repeat";

/** Top banner of the official character sheet for the hero's kin, with the name in its central frame. */
export function SheetBanner({ cultureId, children }: { cultureId: string; children: ReactNode }) {
  const kin = BANNER_KINS.includes(kinOf(cultureId)) ? kinOf(cultureId) : "men";
  return (
    <div className="flex w-full">
      {/* Bands are cropped from their outer ends so the frame's side sprigs always show. */}
      <div aria-hidden="true" className={`${BAND} bg-right`} style={{ backgroundImage: `url(/ornaments/banner-${kin}-left.svg)` }} />
      <div className="relative aspect-[1098/254] w-[min(28rem,calc(100%-3rem))] shrink-0 bg-[url(/ornaments/banner-frame.svg)] bg-contain bg-no-repeat">
        <div className="absolute inset-x-[5%] top-[39%] bottom-[12%] flex items-center justify-center">{children}</div>
      </div>
      <div aria-hidden="true" className={`${BAND} bg-left`} style={{ backgroundImage: `url(/ornaments/banner-${kin}-right.svg)` }} />
    </div>
  );
}
