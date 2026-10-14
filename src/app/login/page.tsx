import { getTranslations } from "next-intl/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { OneRingLogo } from "@/components/one-ring-logo";
import { GoogleSignInForm, LoginForm } from "./login-form";
import { HashSessionHandler } from "./hash-session-handler";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : null);
  const linkError = params.error === "link";
  const googleError = params.error === "google";
  const t = await getTranslations();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <h1>
          <span className="sr-only">{t("app.name")}</span>
          <span aria-hidden="true" className="mx-auto block aspect-square w-32 bg-[url(/ornaments/ring.svg)] bg-contain bg-no-repeat" />
        </h1>
      </header>
      <section className="rounded-lg border border-gold/50 bg-parchment-light p-6 shadow-md">
        <h2 className="flex flex-col items-center gap-1 text-rubric">
          <span className="sr-only">{t("login.title")}</span>
          <OneRingLogo className="h-9 w-auto" />
          <span aria-hidden="true" className="-mr-[0.18em] font-display text-sm uppercase leading-none tracking-[0.18em] text-blood">
            {t("app.subtitle")}
          </span>
        </h2>
        <p className="mb-4 mt-4 text-sm text-ink/80">{t("login.description")}</p>
        {linkError && (
          <p role="alert" className="mb-3 text-sm text-blood">
            {t("login.linkError")}
          </p>
        )}
        <HashSessionHandler next={next} />
        {googleError && (
          <p role="alert" className="mb-3 text-sm text-blood">{t("login.googleError")}</p>
        )}
        <GoogleSignInForm next={next} />
        <div className="my-4 flex items-center gap-3 text-sm text-ink/60">
          <span className="h-px flex-1 bg-gold/40" />
          <span>{t("login.or")}</span>
          <span className="h-px flex-1 bg-gold/40" />
        </div>
        <LoginForm next={next} />
      </section>
      <LocaleSwitcher />
    </main>
  );
}
