"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

type View = { scale: number; x: number; y: number };
type Props = { name: string; width: number; height: number; previewUrl: string; fullUrl: string };

const MAX_SCALE = 2;
const clampScale = (s: number, min: number) => Math.min(MAX_SCALE, Math.max(min, s));

/** Pan and zoom over one map: drag or arrow keys to pan, wheel, pinch, double-click or +/- to zoom. */
export function MapViewer({ name, width, height, previewUrl, fullUrl }: Props) {
  const t = useTranslations("maps");
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const [fit, setFit] = useState(0.1);
  const [view, setView] = useState<View>({ scale: 0.1, x: 0, y: 0 });

  const fitView = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const s = Math.min(el.clientWidth / width, el.clientHeight / height);
    setFit(s);
    setView({ scale: s, x: (el.clientWidth - width * s) / 2, y: (el.clientHeight - height * s) / 2 });
  }, [width, height]);

  useEffect(() => {
    fitView();
    window.addEventListener("resize", fitView);
    return () => window.removeEventListener("resize", fitView);
  }, [fitView]);

  // The preview is enough until the map is shown larger than its resolution.
  const hiRes = view.scale > fit * 1.2;

  const zoomAt = useCallback(
    (factor: number, cx: number, cy: number) =>
      setView((v) => {
        const scale = clampScale(v.scale * factor, fit);
        const k = scale / v.scale;
        return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
      }),
    [fit],
  );
  const zoomCentre = (factor: number) => {
    const el = box.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    box.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const target = pinch.current.scale * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.dist);
      zoomAt(target / view.scale, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (pointers.current.size === 1) {
      setView((v) => ({ ...v, x: v.x + p.x - prev.x, y: v.y + p.y - prev.y }));
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = 60;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (e.key in moves) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
    } else if (e.key === "+" || e.key === "=") zoomCentre(1.25);
    else if (e.key === "-") zoomCentre(0.8);
    else if (e.key === "0") fitView();
  };

  const btn = "h-10 w-10 rounded-md border border-ink/30 bg-parchment-light text-lg shadow-sm";
  return (
    <div className="relative">
      <div
        ref={box}
        role="img"
        aria-label={t("viewerLabel", { name })}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          const r = box.current!.getBoundingClientRect();
          zoomAt(1.6, e.clientX - r.left, e.clientY - r.top);
        }}
        className="relative h-[75vh] cursor-grab touch-none select-none overflow-hidden rounded-lg border border-gold/50 bg-ink/10 active:cursor-grabbing"
      >
        {[previewUrl, ...(hiRes ? [fullUrl] : [])].map((src) => (
          // eslint-disable-next-line @next/next/no-img-element -- signed, private URLs; next/image would proxy them
          <img
            key={src}
            src={src}
            alt=""
            draggable={false}
            width={width}
            height={height}
            style={{ width, height, maxWidth: "none", transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`, transformOrigin: "0 0" }}
            className="absolute left-0 top-0"
          />
        ))}
      </div>
      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <button type="button" className={btn} onClick={() => zoomCentre(1.25)} aria-label={t("zoomIn")}>
          +
        </button>
        <button type="button" className={btn} onClick={() => zoomCentre(0.8)} aria-label={t("zoomOut")}>
          −
        </button>
        <button type="button" className={`${btn} text-sm`} onClick={fitView} aria-label={t("fit")}>
          ⤢
        </button>
      </div>
    </div>
  );
}
