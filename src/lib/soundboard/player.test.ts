// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioPlayer, type Playback } from "./player";
import type { Track } from "./catalog";

class FakeAudio extends EventTarget {
  src = "";
  currentSrc = "";
  currentTime = 0;
  volume = 1;
  loop = false;
  preload = "";
  paused = true;
  ended = false;
  error: object | null = null;
  play = vi.fn(async () => { this.paused = false; this.ended = false; this.currentSrc = this.src; this.dispatchEvent(new Event("playing")); });
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event("pause")); });
  load = vi.fn(() => { this.currentSrc = ""; this.error = null; });
  removeAttribute() { this.src = ""; }
}
const track = (id: number): Track => ({ track_id: id, track_name: `Track ${id}`, path: `Track${id}.mp3`, tags: [], film_name: null, film_number: null, disc_number: null, track_number: null });
let audio: FakeAudio;
let player: AudioPlayer;
let state: Playback;
const file = new File(["audio"], "test.mp3");

beforeEach(() => {
  audio = new FakeAudio();
  vi.stubGlobal("Audio", vi.fn(function () { return audio; }));
  let id = 0;
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => `blob:test-${++id}`), revokeObjectURL: vi.fn() });
  player = new AudioPlayer((next) => { state = next; });
});

function finish() {
  audio.paused = true;
  audio.ended = true;
  audio.dispatchEvent(new Event("pause"));
  audio.dispatchEvent(new Event("ended"));
}

describe("playback queue", () => {
  it("starts when idle, advances in order, and starts again after the queue finishes", async () => {
    player.enqueue(track(1), file);
    player.enqueue(track(2), file);
    player.enqueue(track(3), file);
    await Promise.resolve();
    expect(state.track?.track_id).toBe(1);
    expect(state.queue.map((entry) => entry.track.track_id)).toEqual([2, 3]);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(3);
    expect(state.queue).toEqual([]);
    finish();
    expect(state.playing).toBe(false);
    player.enqueue(track(4), file);
    await Promise.resolve();
    expect(state.track?.track_id).toBe(4);
    expect(state.playing).toBe(true);
    expect(Audio).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
  });
  it("holds on loop but allows Next and rewinds consecutive duplicate tracks", async () => {
    player.setPreferences(0.5, true);
    player.enqueue(track(1), file);
    player.enqueue(track(1), file);
    player.enqueue(track(2), file);
    await Promise.resolve();
    audio.currentTime = 15;
    finish();
    expect(state.queue).toHaveLength(2);
    player.next();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(1);
    expect(audio.currentTime).toBe(0);
    expect(state.queue).toHaveLength(1);
    player.setPreferences(0.5, false);
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
  });
  it("removes only the selected duplicate and clears without interrupting playback", async () => {
    await player.play(track(1), file);
    player.enqueue(track(2), file);
    player.enqueue(track(2), file);
    const [first, second] = state.queue;
    player.removeQueued(first.id);
    expect(state.queue).toEqual([second]);
    player.clearQueue();
    expect(state.queue).toEqual([]);
    expect(state.playing).toBe(true);
    expect(audio.play).toHaveBeenCalledTimes(1);
    player.next();
    expect(state.playing).toBe(true);
  });
  it.each(["pause", "stop"] as const)("does not advance or restart when %s holds the queue", async (action) => {
    await player.play(track(1), file);
    player.enqueue(track(2), file);
    player[action]();
    player.enqueue(track(3), file);
    finish();
    expect(state.track?.track_id).toBe(1);
    expect(state.queue).toHaveLength(2);
    expect(state.playing).toBe(false);
    player.resume();
    await Promise.resolve();
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
  });
  it("plays an immediate selection without losing the queue", async () => {
    player.enqueue(track(1), file);
    player.enqueue(track(2), file);
    await player.play(track(3), file);
    expect(state.queue.map((entry) => entry.track.track_id)).toEqual([2]);
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
  });
  it("surfaces queued playback rejection without silently skipping remaining entries", async () => {
    await player.play(track(1), file);
    player.enqueue(track(2), file);
    player.enqueue(track(3), file);
    audio.play.mockRejectedValueOnce(new Error("blocked"));
    finish();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
    expect(state.error).toBe("playback");
    expect(state.queue.map((entry) => entry.track.track_id)).toEqual([3]);
    finish();
    expect(state.queue).toHaveLength(1);
    player.next();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(3);
    expect(state.error).toBeNull();
  });
  it("ignores the old pending play rejection after advancing", async () => {
    let reject!: (error: Error) => void;
    audio.play.mockImplementationOnce(() => new Promise<void>((_resolve, no) => { reject = no; }));
    player.enqueue(track(1), file);
    player.enqueue(track(2), file);
    player.next();
    await Promise.resolve();
    reject(new Error("interrupted"));
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
    expect(state.playing).toBe(true);
    expect(state.error).toBeNull();
  });
  it("updates queued file references and keeps the queue usable after replacing the current file", async () => {
    await player.play(track(1), file);
    player.enqueue(track(2), file);
    player.enqueue(track(1), file);
    const replacement = new File(["new"], "new.mp3");
    player.replaceFile(track(2), replacement);
    expect(state.playing).toBe(true);
    player.replaceFile(track(1), replacement);
    expect(state.track).toBeNull();
    expect(state.queue.map((entry) => entry.file)).toEqual([replacement, replacement]);
    player.resume();
    await Promise.resolve();
    expect(state.track?.track_id).toBe(2);
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(replacement);
  });
  it.each(["clear", "dispose"] as const)("%s drops queued files and prevents late events restarting playback", async (action) => {
    await player.play(track(1), file);
    player.enqueue(track(2), file);
    player[action]();
    finish();
    expect(state.track).toBeNull();
    expect(state.queue).toEqual([]);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});
afterEach(() => { player.dispose(); vi.unstubAllGlobals(); });

describe("single audio controller", () => {
  it("plays, pauses without rewinding, resumes and stops at zero", async () => {
    expect(Audio).not.toHaveBeenCalled();
    await player.play(track(1), file);
    expect(state.playing).toBe(true);
    expect(audio.volume).toBe(0.5);
    audio.currentTime = 12;
    player.pause();
    expect(state.playing).toBe(false);
    expect(audio.currentTime).toBe(12);
    player.resume();
    await Promise.resolve();
    expect(state.playing).toBe(true);
    player.stop();
    expect(audio.currentTime).toBe(0);
    expect(state.track?.track_id).toBe(1);
    expect(Audio).toHaveBeenCalledTimes(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });
  it("sets loop/volume, handles ended, and releases replaced and cleared URLs", async () => {
    player.setPreferences(0.2, true);
    await player.play(track(1), file);
    expect(audio.loop).toBe(true);
    expect(audio.volume).toBe(0.2);
    player.setPreferences(0.7, false);
    audio.ended = true;
    audio.dispatchEvent(new Event("ended"));
    expect(state.playing).toBe(false);
    await player.play(track(2), new File(["b"], "b.mp3"));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-1");
    player.clear();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-2");
    expect(audio.src).toBe("");
    expect(state.track).toBeNull();
  });
  it("reports rejected playback and media decoding failures", async () => {
    audio.play.mockRejectedValueOnce(new Error("blocked"));
    await player.play(track(1), file);
    expect(state.error).toBe("playback");
    expect(state.playing).toBe(false);
    await player.play(track(1), file);
    expect(state.error).toBeNull();
    audio.error = { code: 4 };
    audio.dispatchEvent(new Event("error"));
    expect(state.error).toBe("playback");
  });
  it("reports object URL creation failures and allows retrying the same file", async () => {
    vi.mocked(URL.createObjectURL).mockImplementationOnce(() => { throw new Error("URL unavailable"); });
    await player.play(track(1), file);
    expect(state.error).toBe("playback");
    await player.play(track(1), file);
    expect(state.playing).toBe(true);
    expect(state.error).toBeNull();
  });
  it("ignores late play rejection after switching tracks", async () => {
    let reject!: (error: Error) => void;
    audio.play.mockImplementationOnce(() => new Promise<void>((_resolve, no) => { reject = no; }));
    const first = player.play(track(1), file);
    await player.play(track(2), new File(["b"], "b.mp3"));
    reject(new Error("old source interrupted"));
    await first;
    expect(state.track?.track_id).toBe(2);
    expect(state.playing).toBe(true);
    expect(state.error).toBeNull();
  });
  it("ignores a pending play completion after stop", async () => {
    let resolve!: () => void;
    audio.play.mockImplementationOnce(() => new Promise<void>((yes) => { resolve = yes; }));
    const pending = player.play(track(1), file);
    player.stop();
    resolve();
    await pending;
    expect(state.pending).toBe(false);
    expect(state.playing).toBe(false);
  });
  it("removes listeners on disposal and supports a fresh Strict Mode lifetime", async () => {
    await player.play(track(1), file);
    player.dispose();
    audio.error = {};
    audio.dispatchEvent(new Event("error"));
    expect(state.error).toBeNull();
    await player.play(track(1), file);
    expect(state.playing).toBe(true);
    expect(Audio).toHaveBeenCalledTimes(2);
  });
});
