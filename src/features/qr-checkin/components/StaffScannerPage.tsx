"use client";

import { useSyncExternalStore } from "react";
import { StaffScannerView } from "./StaffScannerView";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
const readToken = () => window.location.hash.replace(/^#/, "").trim();

/** El token del enlace de staff va después del `#`, así nunca llega a un servidor. */
export function StaffScannerPage() {
  const token = useSyncExternalStore(subscribe, readToken, () => null);
  if (token === null) return <div className="min-h-dvh bg-[#1F4A24]" />;
  return <StaffScannerView key={token} token={token} />;
}
