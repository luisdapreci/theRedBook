import { describe, expect, it } from "vitest";
import { matchFiles } from "./local-library";
import type { Track } from "./catalog";

const track = (id: number, path: string): Track => ({
  track_id: id, path, track_name: `Track ${id}`, film_name: null,
  film_number: null, disc_number: null, track_number: null, tags: [],
});
function file(name: string, relativePath = "") {
  const value = new File(["audio"], name, { type: "audio/mpeg", lastModified: 1 });
  Object.defineProperty(value, "webkitRelativePath", { value: relativePath });
  return value;
}

describe("local audio matching", () => {
  it("matches folder suffixes regardless of selected parent and Windows separators", () => {
    const selected = file("Song.mp3", "Music\\Album\\Disc 1\\Song.mp3");
    expect(matchFiles([track(1, "Album/Disc 1/Song.mp3")], [selected], {}).matches[1]).toBe(selected);
  });
  it("allows selecting a subfolder and filenames with an empty MIME type", () => {
    const selected = new File(["audio"], "Song.mp3");
    expect(matchFiles([track(1, "Album/Song.mp3")], [selected], {}).matches[1]).toBe(selected);
  });
  it("does not guess between catalog entries sharing a filename", () => {
    const result = matchFiles([track(1, "A/Song.mp3"), track(2, "B/Song.mp3")], [file("Song.mp3")], {});
    expect(result.matches).toEqual({});
    expect(result.report.ambiguous).toBe(1);
  });
  it("does not pick arbitrarily between duplicate supplied candidates", () => {
    const result = matchFiles([track(1, "A/Song.mp3")], [file("Song.mp3", "X/Song.mp3"), file("Song.mp3", "Y/Song.mp3")], {});
    expect(result.matches).toEqual({});
    expect(result.report.ambiguous).toBe(2);
  });
  it("preserves prior matches and reports duplicates, unmatched and unsupported inputs", () => {
    const prior = file("Song.mp3");
    const result = matchFiles([track(1, "A/Song.mp3")], [prior, file("Unknown.mp3"), new File(["x"], "notes.txt")], { 1: prior });
    expect(result.matches[1]).toBe(prior);
    expect(result.report).toEqual({ matched: 0, duplicate: 1, unmatched: 1, unsupported: 1, ambiguous: 0 });
  });
  it("prefers an exact relative path over a filename collision", () => {
    const selected = file("Song.mp3", "A/Song.mp3");
    const result = matchFiles([track(1, "A/Song.mp3"), track(2, "B/Song.mp3")], [selected], {});
    expect(result.matches).toEqual({ 1: selected });
  });
});
