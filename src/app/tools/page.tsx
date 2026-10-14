import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { Toolbox } from "@/components/tools/toolbox";
import { getCoreContent, getTables } from "@/content";
import { getCurrentUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tools"))("title") };
}

export default async function ToolsPage() {
  const [t] = await Promise.all([getTranslations("tools"), getCurrentUser()]);
  const content = getCoreContent();
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="mb-4 font-display text-2xl">{t("title")}</h1>
        <Toolbox
          cultures={content.cultures}
          features={content.distinctiveFeatures.filter((f) => f.id !== "strider")}
          tables={getTables()}
        />
      </main>
    </>
  );
}
