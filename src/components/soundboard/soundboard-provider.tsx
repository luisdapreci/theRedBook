"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Catalog, Track } from "@/lib/soundboard/catalog";
import { isAudioFile, matchFiles, type Matches, type MatchReport } from "@/lib/soundboard/local-library";
import { AudioPlayer, EMPTY_PLAYBACK } from "@/lib/soundboard/player";
import { MiniPlayer } from "./mini-player";

const STORAGE_KEY = "red-book-soundboard-preferences";
const DEFAULT_PREFERENCES = { volume: 0.5, loop: false };
type Preferences = typeof DEFAULT_PREFERENCES;
type Library = { userId: string; catalog: Catalog; matches: Matches; report: MatchReport | null };
type LibraryError = "unsupported" | "missing" | null;

function useSoundboardState() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [playback, setPlayback] = useState(EMPTY_PLAYBACK);
  const [player] = useState(() => new AudioPlayer(setPlayback));
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [storageWarning, setStorageWarning] = useState(false);
  const [error, setError] = useState<LibraryError>(null);
  const owner = useRef<string | null>(null);
  const pathname = usePathname();

  const reset = useCallback(() => {
    owner.current = null;
    player.clear();
    setLibrary(null);
    setError(null);
  }, [player]);

  const register = useCallback((userId: string, catalog: Catalog) => {
    if (owner.current && owner.current !== userId) player.clear();
    owner.current = userId;
    setLibrary((previous) => previous?.userId === userId ? previous : { userId, catalog, matches: {}, report: null });
  }, [player]);

  useEffect(() => {
    function restorePreferences() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const value: unknown = JSON.parse(raw);
        if (!value || typeof value !== "object" || !("volume" in value) || !("loop" in value) ||
          typeof value.volume !== "number" || !Number.isFinite(value.volume) || value.volume < 0 || value.volume > 1 || typeof value.loop !== "boolean") {
          throw new Error("Invalid soundboard preferences");
        }
        const next = { volume: value.volume, loop: value.loop };
        setPreferences(next);
        player.setPreferences(next.volume, next.loop);
      } catch {
        setStorageWarning(true);
      }
    }
    restorePreferences();
    return () => player.dispose();
  }, [player]);

  useEffect(() => {
    // Invalidating an external audio session also publishes its stopped React snapshot.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (pathname === "/login" || pathname.startsWith("/auth/")) reset();
  }, [pathname, reset]);

  const userId = library?.userId;
  useEffect(() => {
    if (!userId) return;
    const { data: { subscription } } = createClient().auth.onAuthStateChange((_event, session) => {
      if (!session || session.user.id !== userId || session.user.app_metadata.account_role !== "loremaster") reset();
    });
    const onSubmit = (event: SubmitEvent) => {
      if (event.target instanceof HTMLFormElement && new URL(event.target.action).pathname === "/auth/signout") reset();
    };
    document.addEventListener("submit", onSubmit, true);
    return () => {
      subscription.unsubscribe();
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [userId, reset]);

  function updatePreferences(next: Preferences) {
    setPreferences(next);
    player.setPreferences(next.volume, next.loop);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageWarning(false);
    } catch {
      setStorageWarning(true);
    }
  }

  function addFiles(files: File[]) {
    setError(null);
    setLibrary((current) => {
      if (!current) return current;
      const { matches, report } = matchFiles(current.catalog.tracks, files, current.matches);
      return { ...current, matches, report };
    });
  }

  function assign(track: Track, file: File) {
    if (!isAudioFile(file)) { setError("unsupported"); return; }
    player.replaceFile(track, file);
    setError(null);
    setLibrary((current) => current ? { ...current, matches: { ...current.matches, [track.track_id]: file } } : current);
  }

  function clearLibrary() {
    player.clear();
    setError(null);
    setLibrary((current) => current ? { ...current, matches: {}, report: null } : current);
  }

  function play(track: Track) {
    const file = library?.matches[track.track_id];
    if (!file) { setError("missing"); return; }
    setError(null);
    void player.play(track, file);
  }

  function enqueue(track: Track) {
    const file = library?.matches[track.track_id];
    if (!file) { setError("missing"); return; }
    setError(null);
    player.enqueue(track, file);
  }

  return { library, register, playback, preferences, storageWarning, error, addFiles, assign, clearLibrary, play, enqueue,
    next: () => player.next(), removeQueued: (id: number) => player.removeQueued(id), clearQueue: () => player.clearQueue(),
    pause: () => player.pause(), resume: () => player.resume(), stop: () => player.stop(),
    setVolume: (volume: number) => updatePreferences({ ...preferences, volume }),
    setLoop: (loop: boolean) => updatePreferences({ ...preferences, loop }),
  };
}

const SoundboardContext = createContext<ReturnType<typeof useSoundboardState> | null>(null);

export function SoundboardProvider({ children }: { children: React.ReactNode }) {
  const soundboard = useSoundboardState();
  return <SoundboardContext.Provider value={soundboard}>
    {children}
    <MiniPlayer />
  </SoundboardContext.Provider>;
}

export function useSoundboard() {
  const value = useContext(SoundboardContext);
  if (!value) throw new Error("SoundboardProvider is required");
  return value;
}
