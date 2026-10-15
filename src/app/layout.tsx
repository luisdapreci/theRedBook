import type { Metadata, Viewport } from "next";
import { Cinzel, EB_Garamond } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { SoundboardProvider } from "@/components/soundboard/soundboard-provider";
import { AppFooter } from "@/components/app-footer";
import { InstallAppProvider } from "@/components/install-app";
import "./globals.css";

const display = Cinzel({ variable: "--font-cinzel", subsets: ["latin"] });
const body = EB_Garamond({ variable: "--font-garamond", subsets: ["latin", "latin-ext"] });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  const locale = await getLocale();
  const metadataBase = new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://the-red-book-companion.vercel.app",
  );
  if (!["http:", "https:"].includes(metadataBase.protocol)) {
    throw new Error("NEXT_PUBLIC_SITE_URL must be an HTTP or HTTPS URL");
  }
  const image = {
    url: new URL("/share-preview.png", metadataBase).href,
    width: 1200,
    height: 630,
    type: "image/png",
    alt: t("name"),
  };
  return {
    metadataBase,
    title: { default: t("name"), template: `%s · ${t("name")}` },
    description: t("metaDescription"),
    openGraph: {
      type: "website",
      url: new URL("/", metadataBase).href,
      siteName: t("name"),
      title: t("name"),
      description: t("socialDescription"),
      locale: locale === "es" ? "es_ES" : "en_US",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: t("name"),
      description: t("socialDescription"),
      images: [image],
    },
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: "Red Book", statusBarStyle: "black-translucent" },
    icons: {
      icon: [
        { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
        { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      ],
      apple: "/icons/icon-192.png",
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#7a1712",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider>
          <InstallAppProvider>
            <SoundboardProvider>{children}<AppFooter /></SoundboardProvider>
          </InstallAppProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
