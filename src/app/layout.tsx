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
  return {
    title: { default: t("name"), template: `%s · ${t("name")}` },
    description: t("tagline"),
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: "Red Book", statusBarStyle: "black-translucent" },
    icons: { apple: "/icons/icon-192.png" },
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
