import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { IS_TEST_SITE } from "@/core/lib/routes";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AjedrezCtrl — Panel del organizador",
  description:
    "Vende boletos, recibe jugadores y prepara los pareos de tu torneo de ajedrez.",
  ...(IS_TEST_SITE && { robots: { index: false, follow: false } }),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#F3F8EF] text-[#1C2B1F] font-sans">
        {children}
        {IS_TEST_SITE && (
          <p className="pointer-events-none fixed top-1 left-1/2 z-[100] -translate-x-1/2 rounded-full bg-[#FEF3C7] px-3 py-0.5 text-[11px] font-bold whitespace-nowrap text-[#92400E] shadow">
            Sitio de pruebas
          </p>
        )}
      </body>
    </html>
  );
}
