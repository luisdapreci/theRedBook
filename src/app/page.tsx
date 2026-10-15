import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { InstallAppButton } from "@/components/install-app";
import { getCurrentUser } from "@/lib/auth";
import { getContentRole } from "@/lib/content-access";

const MODULES = [
  { key: "campaigns", href: "/campaigns" },
  { key: "characters", href: "/characters" },
  { key: "dice", href: "/dice" },
  { key: "tools", href: "/tools" },
  { key: "combat", href: "/campaigns" },
  { key: "journeys", href: "/campaigns" },
  { key: "fellowship", href: "/campaigns" },
  { key: "compendium", href: "/compendium" },
  { key: "guides", href: "/guides" },
  { key: "maps", href: "/maps" },
  { key: "soundboard", href: "/soundboard" },
] as const satisfies readonly { key: string; href?: string }[];

export default async function HomePage() {
  const [user, t, role] = await Promise.all([getCurrentUser(), getTranslations("home"), getContentRole()]);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="mb-4 font-display text-2xl">{t("welcome", { name: user.displayName })}</h1>
        <InstallAppButton />
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-4">
          {MODULES.filter((m) => m.key !== "soundboard" || role === "loremaster").map((m) => {
            const card = (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg text-blood">{t(`modules.${m.key}.title`)}</h2>
                  {!("href" in m) && (
                    <span className="text-xs uppercase tracking-wide text-ink/50">{t("comingSoon")}</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-ink/80">{t(`modules.${m.key}.description`)}</p>
              </>
            );
            const cls = "block h-full rounded-lg border border-gold/50 bg-parchment-light p-4 shadow-sm lg:p-5";
            return (
              <li key={m.key}>
                {"href" in m ? (
                  <Link href={m.href} className={`${cls} transition hover:border-blood hover:shadow-md`}>
                    {card}
                  </Link>
                ) : (
                  <div className={`${cls} opacity-70`}>{card}</div>
                )}
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
