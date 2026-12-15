import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AjedrezCtrl — Panel del Vendedor",
  description:
    "Plataforma de gestión de ventas, torneos de ajedrez y control de asistencia.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#F3F8EF] text-[#1C2B1F] font-sans">
        {children}
      </body>
    </html>
  );
}
