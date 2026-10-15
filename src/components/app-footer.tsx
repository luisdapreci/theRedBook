import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function AppFooter() {
  const t = await getTranslations("legal");
  return (
    <footer className="mt-auto border-t border-gold/40 px-4 py-5 text-sm text-ink/80">
      <nav aria-label={t("navigation")} className="flex flex-wrap justify-center gap-x-6 gap-y-2">
        <Link href="/terms" className="underline underline-offset-4 hover:text-blood">{t("terms.title")}</Link>
        <Link href="/privacy" className="underline underline-offset-4 hover:text-blood">{t("privacy.title")}</Link>
      </nav>
    </footer>
  );
}
