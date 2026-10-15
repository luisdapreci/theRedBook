// @vitest-environment jsdom
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { getSoundboardCatalog } from "@/content/soundboard";
import { SoundboardProvider } from "./soundboard-provider";
import { Soundboard } from "./soundboard";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";

const state = vi.hoisted(() => ({
  pathname: "/soundboard",
  authChange: null as ((event: AuthChangeEvent, session: Session | null) => void) | null,
  unsubscribe: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { onAuthStateChange: (callback: typeof state.authChange) => {
    state.authChange = callback;
    return { data: { subscription: { unsubscribe: state.unsubscribe } } };
  } } }),
}));
const source = getSoundboardCatalog();
const catalog = { ...source, tracks: source.tracks.filter((track) => [10102, 10103].includes(track.track_id)) };
const file = new File(["audio"], "1.02 The Shire.mp3", { type: "audio/mpeg" });
let audio: HTMLAudioElement;
let paused: boolean;
function App({ page = "soundboard", locale = "en", userId = "loremaster" }: { page?: string; locale?: "en" | "es"; userId?: string }) {
  return <StrictMode><NextIntlClientProvider locale={locale} messages={locale === "es" ? es : en}>
    <SoundboardProvider>
      {page === "soundboard" ? <Soundboard userId={userId} catalog={catalog} /> : <h1>Dice</h1>}
    </SoundboardProvider>
  </NextIntlClientProvider></StrictMode>;
}
beforeEach(() => {
  state.pathname = "/soundboard";
  state.authChange = null;
  state.unsubscribe.mockReset();
  localStorage.clear();
  paused = true;
  audio = document.createElement("audio");
  Object.defineProperty(audio, "paused", { get: () => paused });
  vi.spyOn(audio, "play").mockImplementation(async () => { paused = false; audio.dispatchEvent(new Event("playing")); });
  vi.spyOn(audio, "pause").mockImplementation(() => { paused = true; audio.dispatchEvent(new Event("pause")); });
  vi.spyOn(audio, "load").mockImplementation(() => {});
  vi.stubGlobal("Audio", vi.fn(function () { return audio; }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function selectFile() { fireEvent.change(screen.getByLabelText("Add audio files"), { target: { files: [file] } }); }
async function start() {
  selectFile();
  fireEvent.click(screen.getByRole("button", { name: "Play The Shire" }));
  await screen.findByText("Playing");
}

describe("soundboard UI and persistent provider", () => {
  it("matches local files, searches, filters, clears and supports manual reassignment", async () => {
    render(<App />);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Play The Shire" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add The Shire to queue" }).disabled).toBe(true);
    selectFile();
    expect(screen.getByText("1 of 2 tracks have local files.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search track names"), { target: { value: "bag" } });
    expect(screen.queryByRole("button", { name: "Play The Shire" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.change(screen.getByLabelText("Local audio for Bag End"), { target: { files: [new File(["x"], "renamed.wav")] } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Play Bag End" }).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Clear local library" }));
    expect(screen.getByText("0 of 2 tracks have local files.")).toBeTruthy();
  });
  it("keeps one player and file mappings across navigation and locale changes", async () => {
    const view = render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    state.pathname = "/dice";
    view.rerender(<App page="dice" />);
    expect(screen.getByText("Playing")).toBeTruthy();
    expect(screen.getByText("Up next (1)")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Dice" })).toBeTruthy();
    view.rerender(<App page="dice" locale="es" />);
    expect(screen.getByText("Reproduciendo")).toBeTruthy();
    expect(screen.getByText("A continuación (1)")).toBeTruthy();
    state.pathname = "/soundboard";
    view.rerender(<App />);
    expect(screen.getByText("1 of 2 tracks have local files.")).toBeTruthy();
    expect(Audio).toHaveBeenCalledTimes(1);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });
  it("persists only volume and loop, requires file reselection after remount, and never autoplays", async () => {
    const view = render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.25" } });
    fireEvent.click(screen.getByRole("button", { name: "Loop" }));
    expect(JSON.parse(localStorage.getItem("red-book-soundboard-preferences")!)).toEqual({ volume: 0.25, loop: true });
    expect(localStorage.length).toBe(1);
    view.unmount();
    render(<App />);
    expect(screen.getByText("0 of 2 tracks have local files.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
    expect(audio.play).toHaveBeenCalledTimes(1);
  });
  it("clears on sign-out and login navigation", async () => {
    const view = render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    act(() => state.authChange?.("SIGNED_OUT", null));
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    view.unmount();
    const next = render(<App />);
    await start();
    state.pathname = "/login";
    next.rerender(<App page="login" />);
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
    expect(state.unsubscribe).toHaveBeenCalled();
  });
  it("clears audio and mappings when a different account initializes the soundboard", async () => {
    const view = render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    view.rerender(<App userId="different-loremaster" />);
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
    expect(screen.getByText("0 of 2 tracks have local files.")).toBeTruthy();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });
  it("stops playback immediately when the sign-out form is submitted", async () => {
    render(<App />);
    await start();
    const form = document.createElement("form");
    form.action = "/auth/signout";
    document.body.append(form);
    fireEvent.submit(form);
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
    expect(paused).toBe(true);
    form.remove();
  });
  it("reports invalid preferences and storage failures without breaking in-memory controls", async () => {
    localStorage.setItem("red-book-soundboard-preferences", '{"volume":4,"loop":true}');
    render(<App />);
    expect(screen.getByRole("alert").textContent).toContain("could not be restored or saved");
    await start();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("denied"); });
    fireEvent.change(screen.getByLabelText("Volume"), { target: { value: "0.3" } });
    expect(audio.volume).toBe(0.3);
    expect(screen.getByRole("alert").textContent).toContain("Controls still work");
  });
  it("shows playback failures in the mini-player and clears resources", async () => {
    render(<App />);
    audio.play = vi.fn().mockRejectedValue(new Error("bad file"));
    selectFile();
    fireEvent.click(screen.getByRole("button", { name: "Play The Shire" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("could not be played"));
    fireEvent.click(screen.getByRole("button", { name: "Clear local library" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });
  it("starts queued playback, advances on ended, and offers localized queue controls", async () => {
    const view = render(<App />);
    selectFile();
    fireEvent.change(screen.getByLabelText("Local audio for Bag End"), { target: { files: [new File(["x"], "bag.wav")] } });
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    await screen.findByText("Playing");
    fireEvent.click(screen.getByRole("button", { name: "Add Bag End to queue" }));
    expect(screen.getByText("Up next (1)")).toBeTruthy();
    Object.defineProperty(audio, "ended", { configurable: true, value: true });
    act(() => { paused = true; audio.dispatchEvent(new Event("ended")); });
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Soundboard player" })).getByText("Bag End")).toBeTruthy());
    expect(screen.getByText("Up next (0)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    view.rerender(<App locale="es" />);
    fireEvent.click(screen.getByText("A continuación (1)"));
    expect(screen.getByRole("button", { name: "Quitar The Shire de la posición 1 de la cola" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    await waitFor(() => expect(screen.getByText("A continuación (0)")).toBeTruthy());
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Siguiente" }).disabled).toBe(true);
  });
  it("removes individual duplicates, clears the queue, and keeps playback running", async () => {
    render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    fireEvent.click(screen.getByText("Up next (2)"));
    fireEvent.click(screen.getByRole("button", { name: "Remove The Shire at position 1 from queue" }));
    expect(screen.getByText("Up next (1)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove The Shire at position 1 from queue" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear queue" }));
    expect(screen.getByText("No tracks queued.")).toBeTruthy();
    expect(screen.getByText("Playing")).toBeTruthy();
    expect(audio.play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear local library" }));
    expect(screen.queryByRole("region", { name: "Soundboard player" })).toBeNull();
  });
  it("keeps queue controls visible after replacing the active track", async () => {
    render(<App />);
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Add The Shire to queue" }));
    fireEvent.change(screen.getByLabelText("Local audio for The Shire"), { target: { files: [new File(["new"], "new.wav")] } });
    expect(screen.getByText("No track playing")).toBeTruthy();
    expect(screen.getByText("Up next (1)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Playing");
    expect(URL.createObjectURL).toHaveBeenLastCalledWith(expect.objectContaining({ name: "new.wav" }));
  });
});
