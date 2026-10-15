import type { Track } from "./catalog";

type QueueEntry = { id: number; track: Track; file: File };
export type Playback = { track: Track | null; playing: boolean; pending: boolean; error: "playback" | null; queue: readonly QueueEntry[] };
export const EMPTY_PLAYBACK: Playback = { track: null, playing: false, pending: false, error: null, queue: [] };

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
  private nextId = 0;
  private idle = true;
  private canAdvance = false;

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
      if (this.url && audio.src === this.url && audio.ended && !audio.loop && this.canAdvance) {
        this.attempt++;
        this.canAdvance = false;
        this.idle = true;
        this.update({ playing: false, pending: false });
        this.next();
      }
    }, options);
    audio.addEventListener("error", () => {
      if (this.url && audio.error && (!audio.currentSrc || audio.currentSrc === this.url)) {
        this.attempt++;
        this.canAdvance = false;
        this.update({ playing: false, pending: false, error: "playback" });
      }
    }, options);
    return audio;
  }

  async play(track: Track, file: File) {
    const attempt = ++this.attempt;
    this.idle = false;
    this.canAdvance = true;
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
      if (attempt === this.attempt) {
        this.canAdvance = false;
        this.update({ track, playing: false, pending: false, error: "playback" });
      }
    }
  }

  enqueue(track: Track, file: File) {
    this.update({ queue: [...this.state.queue, { id: ++this.nextId, track, file }] });
    if (this.idle) this.next();
  }

  next() {
    const [entry, ...queue] = this.state.queue;
    if (!entry) return;
    this.stop();
    this.update({ queue });
    void this.play(entry.track, entry.file);
  }

  removeQueued(id: number) {
    this.update({ queue: this.state.queue.filter((entry) => entry.id !== id) });
  }

  clearQueue() {
    this.update({ queue: [] });
  }

  replaceFile(track: Track, file: File) {
    const queue = this.state.queue.map((entry) => entry.track.track_id === track.track_id ? { ...entry, file } : entry);
    if (this.state.track?.track_id === track.track_id) {
      this.clear();
      this.update({ queue });
    } else {
      this.update({ queue });
    }
  }

  resume() {
    if (this.state.track && this.file) void this.play(this.state.track, this.file);
    else this.next();
  }

  pause() {
    this.attempt++;
    this.canAdvance = false;
    this.idle = false;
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
    this.canAdvance = false;
    this.idle = true;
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
