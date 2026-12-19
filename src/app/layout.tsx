import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, languages, localeOrDefault } from "@/lib/i18n";
import { LanguageProvider } from "@/components/language/LanguageProvider";
import { Plus_Jakarta_Sans, Playfair_Display, JetBrains_Mono } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans-google",
  display: "swap",
});

const fontSerif = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif-google",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono-google",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Arth | From UPI flows to a lender-ready loan file",
  description: "Discover loan schemes matched to an applicant's needs.",
  icons: {
    icon: [
      { url: "/icon.png", type: "image/png" },
      { url: "/favicon.ico" }
    ],
    shortcut: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = localeOrDefault((await cookies()).get(LANGUAGE_COOKIE)?.value);
  return (
    <html lang={locale} className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans text-[#191917] antialiased"><LanguageProvider locale={locale}>
        <div className="relative z-50 border-b border-[#1E3A2B]/15 bg-[#FAF6EE] px-5 py-2 text-right text-sm"><Link href="/language" className="font-semibold text-[#1E3A2B] underline">Language / ಭಾಷೆ / भाषा · {languages[locale]}</Link></div>
        {children}
        <div className="pointer-events-none fixed right-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 flex items-center gap-2 rounded-full bg-[#087c50] py-2 pr-4 pl-3 text-xs font-semibold text-white shadow-lg ring-1 ring-white/40 select-none sm:right-6 sm:bottom-6 sm:py-3 sm:text-sm print:hidden">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 shrink-0" fill="currentColor">
            <path fillRule="evenodd" d="M12 1a10.9 10.9 0 0 0-9.5 16.25L1 23l5.9-1.53A10.9 10.9 0 1 0 12 1Zm0 1.9a9 9 0 1 1-4.55 16.77l-.33-.19-3.46.9.9-3.36-.22-.36A9 9 0 0 1 12 2.9Z" />
            <path d="M8.4 6.85c.35 0 .55.08.7.45l1.06 2.5c.13.3.07.52-.12.77l-.8.98c-.15.18-.16.34-.04.56a8.5 8.5 0 0 0 3.98 3.42c.26.1.42.07.58-.13l1.07-1.3c.2-.26.4-.28.68-.17l2.33 1.12c.27.13.4.22.38.5-.06 1.7-1.5 2.73-3.12 2.57-3.69-.4-8.76-5.04-8.76-8.33 0-1.25.81-2.94 2.06-2.94Z" />
          </svg>
          Contact on WhatsApp
        </div>
      </LanguageProvider></body>
    </html>
  );
}

