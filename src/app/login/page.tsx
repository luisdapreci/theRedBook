import { getTranslations } from "next-intl/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { LoginForm } from "./login-form";
import { HashSessionHandler } from "./hash-session-handler";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const linkError = params.error === "link";
  const t = await getTranslations();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <h1 className="font-display text-3xl text-blood">{t("app.name")}</h1>
        <p className="mt-1 text-sm italic text-ink/70">{t("app.tagline")}</p>
      </header>
      <section className="rounded-lg border border-gold/50 bg-parchment-light p-6 shadow-md">
        <h2 className="font-display text-xl">{t("login.title")}</h2>
        <p className="mb-4 mt-1 text-sm text-ink/80">{t("login.description")}</p>
        {linkError && (
          <p role="alert" className="mb-3 text-sm text-blood">
            {t("login.linkError")}
          </p>
        )}
        <HashSessionHandler next={next} />
        <LoginForm next={next} />
      </section>
      <LocaleSwitcher />
    </main>
  );
}
