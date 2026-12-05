import type { Metadata, Viewport } from "next";
import { Geist_Mono, Permanent_Marker, Space_Grotesk, Syne } from "next/font/google";
import "./globals.css";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
// Imported here so a missing or invalid env variable stops the app at startup (fail fast).
import "@/lib/env";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Look A ("Street Glass"): Syne for the SYNCORA wordmark, Space Grotesk for text,
// Permanent Marker for the small graffiti touches. Self-hosted by next/font at build time.
const syne = Syne({ variable: "--font-syne", subsets: ["latin"], weight: ["800"] });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"] });
const marker = Permanent_Marker({
  variable: "--font-permanent-marker",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "SYNCORA",
  description: "Shared deadlines for groups. Never miss an important date, together.",
  // 7.1 Installable app: manifest, home-screen icon and full-screen mode on iPhone.
  manifest: "/manifest.webmanifest",
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "SYNCORA", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#131317",
  // Lets the phone tab bar sit above the home indicator (env(safe-area-inset-bottom)).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      suppressHydrationWarning
      lang="en"
      className={`${geistMono.variable} ${syne.variable} ${spaceGrotesk.variable} ${marker.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
