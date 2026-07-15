import type { Metadata } from "next";
import { Caveat, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-caveat",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "Synonymträning — Ordförståelse för Högskoleprovet",
  description:
    "Öva synonymer i högskoleprovets ORD-format: fem svarsalternativ, provläge med tidspress, dagens utmaning och flashkort.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="sv">
      <body className={`${caveat.variable} ${jetbrains.variable} font-mono bg-[#EDE7D9]`}>
        {children}
      </body>
    </html>
  );
}
