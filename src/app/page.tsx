import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { getCurrentUser } from "@/lib/auth";

const MODULES = [
  "characters",
  "dice",
  "compendium",
  "combat",
  "journeys",
  "fellowship",
  "soundboard",
] as const;

export default async function HomePage() {
  const [user, t] = await Promise.all([getCurrentUser(), getTranslations("home")]);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4">
        <h1 className="mb-4 font-display text-2xl">{t("welcome", { name: user.displayName })}</h1>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {MODULES.map((key) => (
            <li
              key={key}
              className="rounded-lg border border-gold/50 bg-parchment-light p-4 shadow-sm"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-lg text-blood">{t(`modules.${key}.title`)}</h2>
                <span className="text-xs uppercase tracking-wide text-ink/50">{t("comingSoon")}</span>
              </div>
              <p className="mt-1 text-sm text-ink/80">{t(`modules.${key}.description`)}</p>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
