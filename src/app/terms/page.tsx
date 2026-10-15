import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal.terms");
  return { title: t("title"), description: t("intro") };
}

export default async function TermsPage() {
  const t = await getTranslations("legal.terms.sections");
  const sections = (["scope", "accounts", "conduct", "content", "availability", "liability", "changes"] as const)
    .map((id) => ({ id, title: t(`${id}.title`), body: t(`${id}.body`) }));
  return <LegalPage document="terms" sections={sections} />;
}
