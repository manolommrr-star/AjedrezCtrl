import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import type { Registration, Tournament } from "@/core/types/supabase";

export interface SwissManagerXmlOptions {
  federation?: string;
}

export type SwissManagerValidation =
  | { ok: true }
  | { ok: false; missing: string[] };

export function validateForSwissManager(tournament: Tournament | null): SwissManagerValidation {
  const missing: string[] = [];
  if (!tournament?.organizer?.trim()) missing.push("organizador del torneo");
  if (!tournament?.venue?.trim()) missing.push("sede del torneo");
  if (!tournament?.date) missing.push("fecha de inicio");
  return missing.length > 0 ? { ok: false, missing } : { ok: true };
}

function escapeXml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sortRegistrations(registrations: Registration[]): Registration[] {
  return [...registrations].sort((a, b) => a.full_name.localeCompare(b.full_name, "es"));
}

function splitName(fullName: string): { firstname: string; lastname: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstname: "Anónimo", lastname: "Anónimo" };
  if (parts.length === 1) return { firstname: parts[0], lastname: parts[0] };
  return { firstname: parts.slice(0, -1).join(" "), lastname: parts[parts.length - 1] };
}

function fmtBirthday(iso?: string | null): string {
  if (!iso) return "";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[1]}${match[2]}${match[3]}` : "";
}

export function generateSwissManagerXml(
  tournament: Tournament | null,
  registrations: Registration[],
  options: SwissManagerXmlOptions = {}
): string {
  const federation = options.federation ?? "MEX";
  const sorted = sortRegistrations(registrations.filter(isActiveRegistration));

  const playerLines = sorted.map((r, index) => {
    const { firstname, lastname } = splitName(r.full_name || "Anónimo");
    const group =
      r.category?.name ??
      tournament?.categories?.find((c) => c.id === r.category_id)?.name ??
      "General";
    const attrs = [
      `PlayerUniqueId="${index + 1}"`,
      `Lastname="${escapeXml(lastname)}"`,
      `Firstname="${escapeXml(firstname)}"`,
      `Federation="${escapeXml(federation)}"`,
      ...(fmtBirthday(r.date_of_birth) ? [`Birthday="${fmtBirthday(r.date_of_birth)}"`] : []),
      `FIDEId=""`,
      `Group="${escapeXml(group)}"`,
      ...(r.club ? [`Club="${escapeXml(r.club)}"`] : []),
    ];
    return `  <Player ${attrs.join(" ")}/>`;
  });

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    ...(playerLines.length > 0
      ? [`<Players>`, ...playerLines, `</Players>`]
      : [`<Players/>`]),
  ];

  const xml = lines.join("\n");
  if (!xml.includes("<Players")) {
    throw new Error("El XML generado no contiene el nodo <Players>");
  }
  return xml;
}
