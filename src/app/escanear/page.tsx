import type { Metadata, Viewport } from "next";
import { StaffScannerPage } from "@/features/qr-checkin/components/StaffScannerPage";

export const metadata: Metadata = {
  title: "Escáner de boletos — AjedrezCtrl",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  themeColor: "#1F4A24",
};

export default function StaffScannerRoute() {
  return <StaffScannerPage />;
}
