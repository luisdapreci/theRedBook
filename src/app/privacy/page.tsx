import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal.privacy");
  return { title: t("title"), description: t("intro") };
}

export default async function PrivacyPage() {
  const t = await getTranslations("legal.privacy.sections");
  const sections = (["collection", "use", "sharing", "storage", "audio", "retention", "rights", "changes"] as const)
    .map((id) => ({ id, title: t(`${id}.title`), body: t(`${id}.body`) }));
  return <LegalPage document="privacy" sections={sections} />;
}
