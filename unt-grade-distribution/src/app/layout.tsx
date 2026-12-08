import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Navbar from "@/components/Navbar";
import { SavedCoursesProvider } from "@/context/SavedCoursesContext";
import FallingLeaves from "@/components/FallingLeaves";
import Starfield from "@/components/Starfield";
import KofiWidget from "@/components/KofiWidget";
import { HOME_DESCRIPTION, HOME_TITLE, SITE_NAME, SITE_URL } from "@/lib/seo";
import { SYSTEM_THEME_SCRIPT } from "@/lib/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  openGraph: { siteName: SITE_NAME, type: "website" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />
      </head>
      <body
        className="font-sans antialiased bg-ui-page text-ui-text"
      >
        <FallingLeaves />
        <Starfield />
        <SavedCoursesProvider>
          <Navbar />
          <main className="relative z-20 pb-[72px] sm:pb-0">{children}</main>
        </SavedCoursesProvider>
        <KofiWidget />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
