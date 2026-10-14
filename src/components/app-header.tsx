import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "./locale-switcher";
import { HeaderBand } from "./ornaments";
import { OneRingLogo } from "./one-ring-logo";

export async function AppHeader({ band = true }: { band?: boolean }) {
  const t = await getTranslations();
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-gold/40 bg-parchment/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[100rem] items-center justify-between gap-3 px-4 py-3 lg:px-8">
          <Link href="/" aria-label={t("app.name")} className="flex flex-col items-center gap-0.5 text-rubric">
            <OneRingLogo className="h-6 w-auto" />
            {/* Negative margin cancels the trailing letter-spacing so the text centres optically. */}
            <span className="-mr-[0.18em] font-display text-[0.7rem] uppercase leading-none tracking-[0.18em] text-blood">{t("app.subtitle")}</span>
          </Link>
          <div className="flex items-center gap-3">
            <LocaleSwitcher />
            <form action="/auth/signout" method="post">
              <button type="submit" className="text-sm underline underline-offset-2 hover:text-blood">
                {t("nav.signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>
      {band && <HeaderBand />}
    </>
  );
}
