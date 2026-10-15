import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("install manifest", () => {
  it("uses the full requested name for installation and Android launcher labels", () => {
    const app = manifest();
    expect(app.name).toBe("The One Ring Red Book Companion");
    expect(app.short_name).toBe("The One Ring Red Book Companion");
  });

  it("launches the main menu in standalone mode with correctly sized PNG icons", () => {
    const app = manifest();
    expect(app.start_url).toBe("/");
    expect(app.display).toBe("standalone");
    for (const size of [192, 512]) {
      const src = `/icons/icon-${size}.png`;
      expect(app.icons).toContainEqual({ src, sizes: `${size}x${size}`, type: "image/png", purpose: "any" });
      const bytes = readFileSync(new URL(`../../public${src}`, import.meta.url));
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
    }
  });
});
