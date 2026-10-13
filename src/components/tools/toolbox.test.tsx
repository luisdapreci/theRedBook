import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent, getTables } from "@/content";
import { Toolbox } from "./toolbox";

const content = getCoreContent();

describe.each(["en", "es"] as const)("Toolbox (%s)", (locale) => {
  it("renders every tool without missing messages", () => {
    const errors: string[] = [];
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={{ en, es }[locale]} timeZone="UTC" onError={(e) => errors.push(e.message)}>
        <Toolbox cultures={content.cultures} features={content.distinctiveFeatures} tables={getTables()} />
      </NextIntlClientProvider>,
    );
    expect(errors).toEqual([]);
    expect(html).toContain("Travelling in the Chetwood");
    expect(html).toContain(locale === "en" ? "Roll odds" : "Probabilidades de una tirada");
  });
});
