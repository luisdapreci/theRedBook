// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import Loading from "./loading";

afterEach(cleanup);

describe("route loading feedback", () => {
  it.each([["en", en, "Loading page..."], ["es", es, "Cargando página..."]] as const)(
    "announces loading in %s without interactive placeholder controls",
    (locale, messages, label) => {
      const { container } = render(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Loading />
        </NextIntlClientProvider>,
      );
      expect(screen.getByRole("status").textContent).toBe(label);
      expect(screen.queryAllByRole("button")).toHaveLength(0);
      expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
      expect(container.querySelector(".motion-safe\\:animate-pulse")).not.toBeNull();
    },
  );
});
