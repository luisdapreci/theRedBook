import { normalizePath, type Track } from "./catalog";

export type Matches = Record<number, File>;
export type MatchReport = { matched: number; duplicate: number; unmatched: number; unsupported: number; ambiguous: number };

export function isAudioFile(file: File) {
  return file.type.startsWith("audio/") || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i.test(file.name);
}

export function matchFiles(tracks: Track[], files: File[], previous: Matches) {
  const matches = { ...previous };
  const report: MatchReport = { matched: 0, duplicate: 0, unmatched: 0, unsupported: 0, ambiguous: 0 };
  const candidates = files.map((file) => {
    const relative = normalizePath(file.webkitRelativePath || file.name);
    const byPath = relative.includes("/") ? tracks.filter((track) => {
      const path = normalizePath(track.path);
      return path === relative || path.endsWith(`/${relative}`) || relative.endsWith(`/${path}`);
    }) : [];
    const possible = byPath.length ? byPath : tracks.filter((track) =>
      normalizePath(track.path).split("/").at(-1) === normalizePath(file.name),
    );
    return { file, possible };
  });
  for (const { file, possible } of candidates) {
    if (!isAudioFile(file)) { report.unsupported++; continue; }
    if (!possible.length) { report.unmatched++; continue; }
    if (possible.length !== 1) { report.ambiguous++; continue; }
    const id = possible[0].track_id;
    if (previous[id]) { report.duplicate++; continue; }
    if (candidates.filter((candidate) => isAudioFile(candidate.file) && candidate.possible.length === 1 && candidate.possible[0].track_id === id).length > 1) {
      report.ambiguous++;
      continue;
    }
    matches[id] = file;
    report.matched++;
  }
  return { matches, report };
}
