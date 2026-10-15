"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useSoundboard } from "./soundboard-provider";

export function MiniPlayer() {
  const { playback, preferences, storageWarning, pause, resume, stop, next, removeQueued, clearQueue, setLoop, setVolume } = useSoundboard();
  const t = useTranslations("soundboard");
  const ref = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(0);
  const visible = Boolean(playback.track || playback.queue.length);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setHeight(element.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);
  if (!visible) return null;
  return <>
    <div aria-hidden="true" className="shrink-0" style={{ height }} />
    <section ref={ref} aria-label={t("player")} className="fixed inset-x-0 bottom-0 z-30 border-t border-gold bg-parchment-light px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-lg">
      <div className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-5 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <Link href="/soundboard" className="text-sm text-blood underline">{t("title")}</Link>
          <p className="break-words font-display text-sm">{playback.track?.track_name ?? t("noCurrentTrack")}</p>
          <p role="status" className="text-xs text-ink/70">{t(playback.pending ? "loading" : playback.playing ? "playing" : "paused")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={playback.playing || playback.pending ? pause : resume} className="rounded bg-blood px-4 py-2 text-parchment">
            {t(playback.playing || playback.pending ? "pause" : "play")}
          </button>
          <button type="button" onClick={stop} className="rounded border border-ink/30 px-3 py-2">{t("stop")}</button>
          <button type="button" onClick={next} disabled={!playback.queue.length} className="rounded border border-ink/30 px-3 py-2 disabled:opacity-40">{t("next")}</button>
          <button type="button" aria-pressed={preferences.loop} onClick={() => setLoop(!preferences.loop)} className="rounded border border-ink/30 px-3 py-2 aria-pressed:bg-gold/30">{t("loop")}</button>
          <label className="flex items-center gap-2 text-sm">{t("volume")}
            <input type="range" min="0" max="1" step="0.01" value={preferences.volume} onChange={(event) => setVolume(Number(event.target.value))} className="w-24 accent-blood" />
            <output className="w-9">{Math.round(preferences.volume * 100)}%</output>
          </label>
        </div>
        <details className="w-full text-sm">
          <summary className="cursor-pointer text-blood">{t("queueCount", { count: playback.queue.length })}</summary>
          {playback.queue.length ? <>
            <button type="button" onClick={clearQueue} className="my-2 text-blood underline">{t("clearQueue")}</button>
            <ol aria-label={t("queue")} className="max-h-40 space-y-2 overflow-y-auto overscroll-contain">
              {playback.queue.map((entry, index) => <li key={entry.id} className="flex items-center justify-between gap-3">
                <span className="min-w-0 break-words">{index + 1}. {entry.track.track_name}</span>
                <button type="button" onClick={() => removeQueued(entry.id)} aria-label={t("removeQueuedTrack", { name: entry.track.track_name, position: index + 1 })} className="shrink-0 rounded border border-ink/30 px-3 py-2">{t("remove")}</button>
              </li>)}
            </ol>
          </> : <p className="mt-2 text-ink/70">{t("queueEmpty")}</p>}
          {preferences.loop && playback.queue.length > 0 && <p className="mt-2 text-ink/70">{t("queueLoopHint")}</p>}
        </details>
        {playback.error && <p role="alert" className="w-full text-sm text-blood">{t("errors.playback")}</p>}
        {storageWarning && <p role="alert" className="w-full text-sm text-blood">{t("errors.storage")}</p>}
      </div>
    </section>
  </>;
}
