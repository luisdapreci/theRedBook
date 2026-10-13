// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { MapViewer } from "./map-viewer";

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 600 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 400 });
});
afterEach(cleanup);

const view = () =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <MapViewer name="Eriador" width={6000} height={4000} previewUrl="https://x/preview" fullUrl="https://x/full" />
    </NextIntlClientProvider>,
  );
const scaleOf = (img: HTMLElement) => Number(/scale\(([\d.]+)\)/.exec(img.style.transform)![1]);

describe("MapViewer", () => {
  it("fits the map, zooms in with the button and loads the full image only when zoomed", () => {
    const { container } = view();
    const imgs = () => [...container.querySelectorAll("img")];
    expect(imgs().map((i) => i.getAttribute("src"))).toEqual(["https://x/preview"]);
    expect(scaleOf(imgs()[0])).toBeCloseTo(0.1);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(scaleOf(imgs()[0])).toBeCloseTo(0.15625);
    expect(imgs().map((i) => i.getAttribute("src"))).toEqual(["https://x/preview", "https://x/full"]);
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(scaleOf(imgs()[0])).toBeCloseTo(0.1);
  });

  it("pans with the arrow keys and fits again with 0", () => {
    const { container } = view();
    const box = screen.getByRole("img", { name: "Map of Eriador" });
    const before = container.querySelector("img")!.style.transform;
    fireEvent.keyDown(box, { key: "ArrowLeft" });
    expect(container.querySelector("img")!.style.transform).not.toBe(before);
    fireEvent.keyDown(box, { key: "0" });
    expect(container.querySelector("img")!.style.transform).toBe(before);
  });
});
