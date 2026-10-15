// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { getCoreContent } from "@/content";
import { getPregens, instantiatePregen } from "@/content/pregens";
import { CharacterExportError } from "@/lib/character-export/templates";
import type { CharacterExportData } from "@/lib/character-export/data";
import { ExportCharacterButton } from "./export-character-button";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";

const generate = vi.hoisted(() => vi.fn());
vi.mock("@/lib/character-export/pdf", () => ({ generateCharacterPdf: generate }));
const content = getCoreContent();
const hero = () => instantiatePregen(getPregens()[0].id)!;
const createUrl = vi.fn(() => "blob:test-export");
const revokeUrl = vi.fn();
let anchorClick: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED", "true");
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl }));
  anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  generate.mockReset().mockResolvedValue(new Uint8Array([1, 2, 3]));
  createUrl.mockClear();
  revokeUrl.mockClear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function setup(locale: "en" | "es" = "en", character = hero(), busy = false) {
  return render(<NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es}>
    <ExportCharacterButton character={character} content={content} busy={busy} />
  </NextIntlClientProvider>);
}

describe("PDF download action", () => {
  it.each(["en", "es"] as const)("downloads a current snapshot and supports repeat exports (%s)", async (locale) => {
    const character = hero();
    character.state.endurance = 7;
    setup(locale, character);
    const button = screen.getByRole("button", { name: locale === "en" ? "Export PDF" : "Exportar PDF" });
    fireEvent.click(button);
    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
    expect(generate.mock.calls[0][0].text["Current Endurance"].value).toBe("7");
    expect(generate.mock.calls[0][0].continuation).toBe((locale === "en" ? en : es).characterExport.continuation);
    expect(document.querySelector("a[download]")).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(revokeUrl).toHaveBeenCalledWith("blob:test-export"), { timeout: 2000 });
  });

  it("does not change a captured snapshot or start duplicate generation", async () => {
    let finish!: (bytes: Uint8Array<ArrayBuffer>) => void;
    generate.mockImplementationOnce(() => new Promise<Uint8Array<ArrayBuffer>>((resolve) => { finish = resolve; }));
    const character = hero();
    character.state.hope = 3;
    const view = setup("en", character);
    const button = screen.getByRole("button", { name: "Export PDF" });
    fireEvent.click(button);
    await waitFor(() => expect(generate).toHaveBeenCalledOnce());
    const captured: CharacterExportData = generate.mock.calls[0][0];
    character.state.hope = 9;
    view.rerender(<NextIntlClientProvider locale="en" messages={en}>
      <ExportCharacterButton character={character} content={content} busy={false} />
    </NextIntlClientProvider>);
    fireEvent.click(button);
    expect(generate).toHaveBeenCalledOnce();
    expect(captured.text["Current Hope"].value).toBe("3");
    finish(new Uint8Array([1]));
    await waitFor(() => expect(anchorClick).toHaveBeenCalledOnce());
  });

  it("shows explicit errors, downloads nothing on failure, and retries", async () => {
    generate.mockRejectedValueOnce(new CharacterExportError("access"));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await screen.findByText(en.characterExport.errors.access);
    expect(createUrl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry PDF export" }));
    await waitFor(() => expect(anchorClick).toHaveBeenCalledOnce());
  });

  it("blocks export while a character operation runs or provisioning is disabled", () => {
    setup("en", hero(), true);
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(generate).not.toHaveBeenCalled();
    cleanup();
    vi.stubEnv("NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED", "false");
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(generate).not.toHaveBeenCalled();
    expect(screen.getByText(en.characterExport.unavailable)).toBeTruthy();
  });
});
