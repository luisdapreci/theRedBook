import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "./locale-switcher";
import { HeaderBand } from "./ornaments";
import { OneRingLogo } from "./one-ring-logo";

export async function AppHeader({ band = true }: { band?: boolean }) {
  const t = await getTranslations();
  return (
    <>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gold/40 bg-parchment/95 px-4 py-3 backdrop-blur">
        <Link href="/" aria-label={t("app.name")} className="flex flex-col items-start gap-0.5 text-rubric">
          <OneRingLogo className="h-6 w-auto" />
          <span className="font-display text-[0.7rem] uppercase leading-none tracking-[0.18em] text-blood">{t("app.subtitle")}</span>
        </Link>
        <div className="flex items-center gap-3">
          <LocaleSwitcher />
          <form action="/auth/signout" method="post">
            <button type="submit" className="text-sm underline underline-offset-2 hover:text-blood">
              {t("nav.signOut")}
            </button>
          </form>
        </div>
      </header>
      {band && <HeaderBand />}
    </>
  );
}
