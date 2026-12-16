import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import type { Registration, Tournament, TournamentRound } from "@/core/types/supabase";

export interface SwissManagerXmlOptions {
  federation?: string;
}

export type SwissManagerValidation =
  | { ok: true }
  | { ok: false; missing: string[] };

export function validateForSwissManager(
  tournament: Tournament | null,
  _registrations: Registration[],
  roundsSavedCount?: number
): SwissManagerValidation {
  const missing: string[] = [];

  if (!tournament?.organizer?.trim()) missing.push("organizador del torneo (organizer)");
  if (!tournament?.venue?.trim()) missing.push("sede del torneo (venue)");
  if (!tournament?.start_date && !tournament?.date)
    missing.push("fecha de inicio (start_date)");
  if (!tournament?.end_date) missing.push("fecha de fin (end_date)");
  if (
    tournament?.start_date &&
    tournament?.end_date &&
    tournament.end_date < tournament.start_date
  ) {
    missing.push("fecha de fin (end_date) anterior a la fecha de inicio (start_date)");
  }
  if ((tournament?.prize_money ?? tournament?.prize_mxn) == null)
    missing.push("premio total (prize_money)");

  if (
    roundsSavedCount !== undefined &&
    tournament &&
    roundsSavedCount !== tournament.rounds
  ) {
    missing.push(
      `rondas guardadas (${roundsSavedCount}) no coinciden con las rondas del torneo (${tournament.rounds})`
    );
  }

  return missing.length > 0 ? { ok: false, missing } : { ok: true };
}

export function escapeXml(value: unknown): string {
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

const RESULT_MAP: Record<string, string> = {
  "1-0": "1-0",
  "0-1": "0-1",
  "1/2-1/2": "1/2",
};

export function generateSwissManagerResultsXml(
  registrations: Registration[],
  rounds: TournamentRound[]
): string {
  const sorted = sortRegistrations(registrations);
  const playerIdByRegistration = new Map(sorted.map((r, index) => [r.id, index + 1]));

  const resultLines: string[] = [];
  for (const round of [...rounds].sort((a, b) => a.number - b.number)) {
    for (const game of round.games ?? []) {
      const res = game.result ? RESULT_MAP[game.result] : undefined;
      const white = game.white_id != null ? playerIdByRegistration.get(game.white_id) : undefined;
      const black = game.black_id != null ? playerIdByRegistration.get(game.black_id) : undefined;
      if (!res || white === undefined || black === undefined) continue;
      resultLines.push(
        `  <Result Round="${round.number}" PlayerWhiteUniqueId="${white}" PlayerBlackUniqueId="${black}" Res="${res}"/>`
      );
    }
  }

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    ...(resultLines.length > 0
      ? [`<Results>`, ...resultLines, `</Results>`]
      : [`<Results/>`]),
  ];

  const xml = lines.join("\n");
  if (!xml.includes("<Results")) {
    throw new Error("El XML generado no contiene el nodo <Results>");
  }
  return xml;
}
