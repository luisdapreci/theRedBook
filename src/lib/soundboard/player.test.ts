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
  play = vi.fn(async () => { this.paused = false; this.currentSrc = this.src; this.dispatchEvent(new Event("playing")); });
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
