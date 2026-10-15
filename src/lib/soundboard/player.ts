import type { Track } from "./catalog";

export type Playback = { track: Track | null; playing: boolean; pending: boolean; error: "playback" | null };
export const EMPTY_PLAYBACK: Playback = { track: null, playing: false, pending: false, error: null };

/** Owns only the active source URL; no audio is constructed during server rendering. */
export class AudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;
  private file: File | null = null;
  private attempt = 0;
  private state = EMPTY_PLAYBACK;
  private volume = 0.5;
  private loop = false;
  private listeners: AbortController | null = null;

  constructor(private notify: (state: Playback) => void) {}

  private update(patch: Partial<Playback>) {
    this.state = { ...this.state, ...patch };
    this.notify(this.state);
  }

  private createAudio() {
    const audio = new Audio();
    audio.preload = "none";
    audio.volume = this.volume;
    audio.loop = this.loop;
    this.listeners = new AbortController();
    const options = { signal: this.listeners.signal };
    audio.addEventListener("playing", () => {
      if (this.url && audio.src === this.url && !audio.paused) this.update({ playing: true, pending: false, error: null });
    }, options);
    audio.addEventListener("pause", () => {
      if (audio.paused) this.update({ playing: false });
    }, options);
    audio.addEventListener("ended", () => {
      if (audio.ended && !audio.loop) this.update({ playing: false, pending: false });
    }, options);
    audio.addEventListener("error", () => {
      if (this.url && audio.error && (!audio.currentSrc || audio.currentSrc === this.url)) {
        this.attempt++;
        this.update({ playing: false, pending: false, error: "playback" });
      }
    }, options);
    return audio;
  }

  async play(track: Track, file: File) {
    const attempt = ++this.attempt;
    try {
      const audio = this.audio ??= this.createAudio();
      if (!this.url || this.file !== file || this.state.track?.track_id !== track.track_id) {
        this.releaseSource();
        this.file = file;
        this.url = URL.createObjectURL(file);
        audio.src = this.url;
      }
      this.update({ track, playing: false, pending: true, error: null });
      await audio.play();
      if (attempt === this.attempt) this.update({ playing: !audio.paused, pending: false });
    } catch {
      if (attempt === this.attempt) this.update({ track, playing: false, pending: false, error: "playback" });
    }
  }

  resume() {
    if (this.state.track && this.file) void this.play(this.state.track, this.file);
  }

  pause() {
    this.attempt++;
    this.audio?.pause();
    this.update({ playing: false, pending: false });
  }

  stop() {
    this.pause();
    if (this.audio) this.audio.currentTime = 0;
  }

  setPreferences(volume: number, loop: boolean) {
    this.volume = volume;
    this.loop = loop;
    if (this.audio) {
      this.audio.volume = volume;
      this.audio.loop = loop;
    }
  }

  private releaseSource() {
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.file = null;
  }

  clear() {
    this.attempt++;
    this.releaseSource();
    this.update(EMPTY_PLAYBACK);
  }

  dispose() {
    this.listeners?.abort();
    this.listeners = null;
    this.clear();
    this.audio = null;
  }
}
