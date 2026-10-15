import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "./locale-switcher";

const CONTACT_EMAIL = "luisdapreci@gmail.com";
const UPDATED_ON = "2026-10-14";

export async function LegalPage({ document, sections }: {
  document: "terms" | "privacy";
  sections: readonly { id: string; title: string; body: string }[];
}) {
  const t = await getTranslations("legal");
  const app = await getTranslations("app");
  return (
    <>
      <header className="border-b border-gold/40 bg-parchment/95">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link href="/" className="font-display text-blood hover:underline">{app("subtitle")}</Link>
          <LocaleSwitcher />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <article aria-labelledby="legal-title">
          <h1 id="legal-title" className="font-display text-3xl text-blood">{t(`${document}.title`)}</h1>
          <p className="mt-3 text-sm text-ink/70">
            {t("updated")} <time dateTime={UPDATED_ON}>{t("updatedDate")}</time>
          </p>
          <p className="mt-6 text-lg leading-relaxed">{t(`${document}.intro`)}</p>
          <div className="mt-8 space-y-7">
            {sections.map((section) => (
              <section key={section.id} aria-labelledby={`legal-${section.id}`}>
                <h2 id={`legal-${section.id}`} className="font-display text-xl text-blood">
                  {section.title}
                </h2>
                <p className="mt-2 leading-relaxed">{section.body}</p>
              </section>
            ))}
            <section aria-labelledby="legal-contact">
              <h2 id="legal-contact" className="font-display text-xl text-blood">{t("contact.title")}</h2>
              <p className="mt-2 leading-relaxed">
                {t("contact.body")}{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} className="break-words underline underline-offset-4 hover:text-blood">
                  {CONTACT_EMAIL}
                </a>.
              </p>
            </section>
          </div>
        </article>
      </main>
    </>
  );
}
