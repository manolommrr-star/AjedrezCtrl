"use client";

import { ChevronDown, Minus, Plus, Save, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { slugifyTournamentName } from "@/features/tournaments/services/tournaments-store";
import type { AgeFilterPreset, SellerTournamentCategory, Tournament } from "@/core/types/supabase";
import { ActionBar, Btn, Card, SectionTitle, inputClass, labelClass } from "@/features/dashboard/components/ui";

export interface TournamentFormPayload {
  name: string;
  datetime: string;
  registrationDeadline: string;
  modality: "Presencial" | "Online" | "Híbrido";
  venue: string;
  system: "Suizo" | "Arena" | "Round Robin" | "Eliminación";
  rounds: number;
  timeControl: string;
  prize: number;
  organizer: string;
  startDate: string;
  endDate: string;
  rules: string;
  categories: Array<SellerTournamentCategory & { dbId?: number }>;
}

interface CreateTournamentCardProps {
  nameInputRef?: RefObject<HTMLInputElement | null>;
  initialTournament?: Tournament | null;
  isSubmitting?: boolean;
  disabledAuth?: boolean;
  /** Prefills "Organizador" on new tournaments. */
  defaultOrganizer?: string;
  onPublish: (payload: TournamentFormPayload) => Promise<void> | void;
  onCancelEdit?: () => void;
}

const AGE_FILTER_OPTIONS: { value: string; label: string; minAge?: number; maxAge?: number }[] = [
  { value: "Libre", label: "Libre (todas las edades)" },
  { value: "Sub-20", label: "Sub-20", maxAge: 20 },
  { value: "Sub-18", label: "Sub-18", maxAge: 18 },
  { value: "Sub-16", label: "Sub-16", maxAge: 16 },
  { value: "Sub-14", label: "Sub-14", maxAge: 14 },
  { value: "Sub-12", label: "Sub-12", maxAge: 12 },
  { value: "Sub-10", label: "Sub-10", maxAge: 10 },
  { value: "Sub-8", label: "Sub-8", maxAge: 8 },
  { value: "Veterano", label: "Veterano (+50)", minAge: 50 },
  { value: "Femenil", label: "Femenil" },
  { value: "Mixta", label: "Mixta" },
];

const TIME_CONTROLS = ["3+2 Blitz", "5+3 Blitz", "10+5 Rápido", "15+10 Rápido", "30+15 Clásico", "90+30 Estándar"];
const MODALITIES: TournamentFormPayload["modality"][] = ["Presencial", "Online", "Híbrido"];
const QUICK_CATEGORIES = ["Libre", "Sub-18", "Sub-16", "Sub-14", "Sub-12", "Sub-10"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function toLocalInput(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** Next Saturday at 10:00 (at least 7 days ahead) — a sensible default for a new event. */
function defaultStart(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 7 + ((6 - d.getDay() + 7) % 7));
  d.setHours(10, 0, 0, 0);
  return d;
}

function toDatetimeLocalValue(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)) return iso.slice(0, 16);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? fallback : toLocalInput(d);
}

/** "YYYY-MM-DDTHH:mm" in the organizer's local time → absolute ISO (timestamptz-safe). */
function localInputToIso(value: string): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString();
}

function normalizeAgeFilterForDb(value: string): AgeFilterPreset {
  if (value === "Senior +50") return "Veterano" as AgeFilterPreset;
  return value as AgeFilterPreset;
}

function newCategory(preset: string): SellerTournamentCategory & { dbId?: number } {
  const opt = AGE_FILTER_OPTIONS.find((o) => o.value === preset);
  return {
    id: `cat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    name: preset,
    description: "",
    ageFilter: normalizeAgeFilterForDb(preset),
    minAge: opt?.minAge,
    maxAge: opt?.maxAge,
    priceMxn: preset === "Libre" ? 450 : 300,
    spotsTotal: preset === "Libre" ? 40 : 24,
    spotsTaken: 0,
  };
}

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className={labelClass}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[12px] text-[#5C6B5F]">{hint}</p>}
    </div>
  );
}

/**
 * Formulario de crear / editar torneo, mobile-first: una columna, campos de 48px,
 * chips para opciones frecuentes y botón de guardar fijo abajo.
 */
export function CreateTournamentCard({
  nameInputRef,
  initialTournament,
  isSubmitting = false,
  disabledAuth = false,
  defaultOrganizer = "",
  onPublish,
  onCancelEdit,
}: CreateTournamentCardProps) {
  const isEditMode = Boolean(initialTournament);

  const [start] = useState(defaultStart);
  const [name, setName] = useState(initialTournament?.name ?? "");
  const [datetime, setDatetime] = useState(() => toDatetimeLocalValue(initialTournament?.date, toLocalInput(start)));
  const [registrationDeadline, setRegistrationDeadline] = useState(() =>
    toDatetimeLocalValue(initialTournament?.registration_close_at, "")
  );
  const [modality, setModality] = useState<TournamentFormPayload["modality"]>(initialTournament?.modality ?? "Presencial");
  const [venue, setVenue] = useState(initialTournament?.venue ?? "");
  const [system, setSystem] = useState<TournamentFormPayload["system"]>(initialTournament?.system ?? "Suizo");
  const [rounds, setRounds] = useState(initialTournament?.rounds ?? 5);
  const [timeControl, setTimeControl] = useState(initialTournament?.time_control ?? "10+5 Rápido");
  const [prize, setPrize] = useState(String(initialTournament?.prize_mxn ?? 0));
  const [organizer, setOrganizer] = useState(initialTournament?.organizer ?? defaultOrganizer);
  const [endDate, setEndDate] = useState(initialTournament?.end_date ?? "");
  const [rules, setRules] = useState(initialTournament?.rules ?? "");
  const [moreOpen, setMoreOpen] = useState(Boolean(initialTournament?.end_date || initialTournament?.registration_close_at));
  const [formError, setFormError] = useState<string | null>(null);
  const [categories, setCategories] = useState<Array<SellerTournamentCategory & { dbId?: number }>>(() => {
    if (initialTournament?.categories && initialTournament.categories.length > 0) {
      return initialTournament.categories.map((c) => ({
        id: `db-${c.id}`,
        dbId: c.id,
        name: c.name,
        description: c.description ?? "",
        ageFilter: c.age_filter as AgeFilterPreset,
        minAge: c.min_age ?? undefined,
        maxAge: c.max_age ?? undefined,
        priceMxn: c.price_mxn,
        spotsTotal: c.spots_total,
        spotsTaken: c.spots_taken,
      }));
    }
    return [newCategory("Libre")];
  });

  const customTimeControl = !TIME_CONTROLS.includes(timeControl);

  const previewSlug = useMemo(() => {
    if (initialTournament?.slug) return initialTournament.slug;
    return slugifyTournamentName(name) || "nombre-del-torneo";
  }, [initialTournament?.slug, name]);

  const updateCategory = (id: string, patch: Partial<SellerTournamentCategory>) =>
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const handleAgePresetChange = (id: string, preset: string) => {
    const opt = AGE_FILTER_OPTIONS.find((o) => o.value === preset);
    updateCategory(id, { ageFilter: normalizeAgeFilterForDb(preset), minAge: opt?.minAge, maxAge: opt?.maxAge });
  };

  const removeCategory = (id: string) => {
    if (categories.length <= 1) return;
    setCategories((prev) => prev.filter((c) => c.id !== id));
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError("Escribe el nombre del torneo.");
      return;
    }
    if (!venue.trim() && modality !== "Online") {
      setFormError("Escribe el lugar donde se juega.");
      return;
    }
    const startDate = datetime.slice(0, 10);
    if (endDate && endDate < startDate) {
      setFormError("La fecha de fin no puede ser antes del inicio.");
      return;
    }
    if (categories.some((c) => c.spotsTaken > c.spotsTotal)) {
      setFormError("Una categoría tiene menos lugares que boletos ya vendidos.");
      return;
    }
    setFormError(null);

    await onPublish({
      name: name.trim(),
      datetime: localInputToIso(datetime),
      registrationDeadline: localInputToIso(registrationDeadline),
      modality,
      venue: venue.trim() || "Por definir",
      system,
      rounds: Math.max(1, rounds),
      timeControl: timeControl.trim() || "10+5 Rápido",
      prize: Math.max(0, Number(prize || 0)),
      organizer: organizer.trim(),
      startDate,
      endDate,
      rules: rules.trim(),
      categories: categories.map((c) => ({
        ...c,
        ageFilter: normalizeAgeFilterForDb(c.ageFilter),
        name: c.name.trim() || "General",
      })),
    });
  }

  const chip = (active: boolean) =>
    `min-h-11 cursor-pointer rounded-xl px-3 text-sm font-bold transition ${
      active ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white text-[#2F3D32] active:bg-[#F3F8EF]"
    }`;

  return (
    <form id="tournament-form" onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
      <div className="px-1">
        <p className="truncate text-[13px] text-[#5C6B5F]">
          Página de compra: <span className="font-mono">/torneos/{previewSlug}</span>
        </p>
      </div>

      {/* ------------------------------ Lo básico ------------------------------ */}
      <div>
        <SectionTitle>Lo básico</SectionTitle>
        <Card className="space-y-4">
          <Field label="Nombre del torneo" htmlFor="t-name">
            <input
              ref={nameInputRef}
              id="t-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Abierto de Primavera 2027"
              autoCapitalize="words"
              className={inputClass}
            />
          </Field>
          <Field label="Fecha y hora de inicio" htmlFor="t-datetime">
            <input
              id="t-datetime"
              type="datetime-local"
              value={datetime}
              onChange={(e) => setDatetime(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div>
            <p className={labelClass}>Modalidad</p>
            <div className="grid grid-cols-3 gap-2">
              {MODALITIES.map((m) => (
                <button key={m} type="button" aria-pressed={modality === m} onClick={() => setModality(m)} className={chip(modality === m)}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Field label={modality === "Online" ? "Plataforma o enlace" : "Lugar"} htmlFor="t-venue">
            <input
              id="t-venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder={modality === "Online" ? "Ej. Lichess" : "Ej. Casa de la Cultura, Puebla"}
              className={inputClass}
            />
          </Field>
          <Field label="Organiza" htmlFor="t-organizer">
            <input
              id="t-organizer"
              value={organizer}
              onChange={(e) => setOrganizer(e.target.value)}
              placeholder="Tu nombre o el de tu club"
              className={inputClass}
            />
          </Field>
        </Card>
      </div>

      {/* ------------------------------- Formato ------------------------------- */}
      <div>
        <SectionTitle>Formato</SectionTitle>
        <Card className="space-y-4">
          <div>
            <p className={labelClass}>Ritmo de juego</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {TIME_CONTROLS.map((t) => (
                <button key={t} type="button" aria-pressed={timeControl === t} onClick={() => setTimeControl(t)} className={chip(timeControl === t)}>
                  {t}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={customTimeControl}
                onClick={() => !customTimeControl && setTimeControl("")}
                className={`${chip(customTimeControl)} col-span-2 sm:col-span-3`}
              >
                Otro ritmo
              </button>
            </div>
            {customTimeControl && (
              <input
                aria-label="Ritmo personalizado"
                value={timeControl}
                onChange={(e) => setTimeControl(e.target.value)}
                placeholder="Ej. 60+30 Clásico"
                autoFocus
                className={`${inputClass} mt-2`}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className={labelClass}>Rondas</p>
              <div className="flex h-12 items-center rounded-xl border border-[#DCE8D4] bg-white">
                <button
                  type="button"
                  aria-label="Una ronda menos"
                  onClick={() => setRounds((r) => Math.max(1, r - 1))}
                  className="grid h-12 w-12 cursor-pointer place-items-center rounded-l-xl active:bg-[#F3F8EF]"
                >
                  <Minus className="h-5 w-5" />
                </button>
                <output className="flex-1 text-center text-lg font-bold" aria-live="polite">
                  {rounds}
                </output>
                <button
                  type="button"
                  aria-label="Una ronda más"
                  onClick={() => setRounds((r) => Math.min(20, r + 1))}
                  className="grid h-12 w-12 cursor-pointer place-items-center rounded-r-xl active:bg-[#F3F8EF]"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            </div>
            <Field label="Sistema" htmlFor="t-system">
              <select
                id="t-system"
                value={system}
                onChange={(e) => setSystem(e.target.value as TournamentFormPayload["system"])}
                className={inputClass}
              >
                <option value="Suizo">Suizo</option>
                <option value="Round Robin">Round Robin</option>
                <option value="Arena">Arena</option>
                <option value="Eliminación">Eliminación</option>
              </select>
            </Field>
          </div>

          <Field label="Bolsa de premios (MXN)" htmlFor="t-prize">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-base font-semibold text-[#5C6B5F]">$</span>
              <input
                id="t-prize"
                inputMode="numeric"
                value={prize}
                onChange={(e) => setPrize(e.target.value.replace(/\D/g, ""))}
                className={`${inputClass} pl-8`}
              />
            </div>
          </Field>
        </Card>
      </div>

      {/* ------------------------------ Categorías ------------------------------ */}
      <div>
        <SectionTitle>Categorías y boletos</SectionTitle>
        <div className="space-y-3">
          {categories.map((cat, i) => (
            <Card key={cat.id} className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#E6F2DE] text-sm font-bold text-[#2A6B2E]">
                  {i + 1}
                </span>
                <input
                  value={cat.name}
                  onChange={(e) => updateCategory(cat.id, { name: e.target.value })}
                  aria-label="Nombre de la categoría"
                  placeholder="Nombre de la categoría"
                  className={`${inputClass} font-semibold`}
                />
                <button
                  type="button"
                  onClick={() => removeCategory(cat.id)}
                  disabled={categories.length <= 1 || cat.spotsTaken > 0}
                  aria-label={`Quitar ${cat.name}`}
                  title={cat.spotsTaken > 0 ? "Tiene boletos vendidos" : "Quitar categoría"}
                  className="grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-xl text-[#B91C1C] active:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:text-[#C9DABD]"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
              <Field label="Edad" htmlFor={`age-${cat.id}`}>
                <select
                  id={`age-${cat.id}`}
                  value={cat.ageFilter}
                  onChange={(e) => handleAgePresetChange(cat.id, e.target.value)}
                  className={inputClass}
                >
                  {AGE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Precio (MXN)" htmlFor={`price-${cat.id}`}>
                  <div className="relative">
                    <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-semibold text-[#5C6B5F]">$</span>
                    <input
                      id={`price-${cat.id}`}
                      inputMode="numeric"
                      value={String(cat.priceMxn)}
                      onChange={(e) => updateCategory(cat.id, { priceMxn: Number(e.target.value.replace(/\D/g, "") || 0) })}
                      className={`${inputClass} pl-8`}
                    />
                  </div>
                </Field>
                <Field
                  label="Lugares"
                  htmlFor={`spots-${cat.id}`}
                  hint={cat.spotsTaken > 0 ? `${cat.spotsTaken} ya vendidos` : undefined}
                >
                  <input
                    id={`spots-${cat.id}`}
                    inputMode="numeric"
                    value={String(cat.spotsTotal)}
                    onChange={(e) => updateCategory(cat.id, { spotsTotal: Number(e.target.value.replace(/\D/g, "") || 0) })}
                    onBlur={() => updateCategory(cat.id, { spotsTotal: Math.max(1, cat.spotsTotal) })}
                    className={inputClass}
                  />
                </Field>
              </div>
            </Card>
          ))}
          <div>
            <p className="mb-2 px-1 text-[13px] font-semibold text-[#5C6B5F]">Agregar categoría</p>
            <div className="flex flex-wrap gap-2">
              {QUICK_CATEGORIES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCategories((prev) => [...prev, newCategory(preset)])}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-dashed border-[#81B64C] bg-white px-4 text-sm font-bold text-[#2A6B2E] active:bg-[#E6F2DE]"
                >
                  <Plus className="h-4 w-4" />
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------- Más opciones ------------------------------- */}
      <div>
        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          aria-expanded={moreOpen}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl border border-[#DCE8D4] bg-white px-4 text-[15px] font-bold"
        >
          Reglas y más opciones
          <ChevronDown className={`h-5 w-5 transition ${moreOpen ? "rotate-180" : ""}`} />
        </button>
        {moreOpen && (
          <Card className="mt-3 space-y-4">
            <Field label="Reglas y desempates" htmlFor="t-rules" hint="Se muestran en la página de compra.">
              <textarea
                id="t-rules"
                rows={4}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="Desempates, tolerancia, requisitos…"
                className={`${inputClass} h-auto py-3`}
              />
            </Field>
            <Field label="Cierre de venta (opcional)" htmlFor="t-deadline" hint="Si lo dejas vacío, se vende hasta llenar cupo.">
              <input
                id="t-deadline"
                type="datetime-local"
                value={registrationDeadline}
                onChange={(e) => setRegistrationDeadline(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Último día (si dura varios días)" htmlFor="t-enddate">
              <input
                id="t-enddate"
                type="date"
                value={endDate}
                min={datetime.slice(0, 10)}
                onChange={(e) => setEndDate(e.target.value)}
                className={inputClass}
              />
            </Field>
          </Card>
        )}
        {!moreOpen && rules && <p className="mt-2 px-1 text-[13px] text-[#5C6B5F]">Reglas capturadas ✓</p>}
      </div>

      {formError && (
        <p role="alert" className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-[15px] font-semibold text-[#B91C1C]">
          {formError}
        </p>
      )}
      {disabledAuth && (
        <p className="rounded-xl bg-[#FEF3C7] px-4 py-3 text-[15px] text-[#92400E]">Inicia sesión para guardar tu torneo.</p>
      )}

      <ActionBar aboveTabs={false}>
        {onCancelEdit && (
          <Btn size="lg" className="flex-1" onClick={onCancelEdit} disabled={isSubmitting}>
            Cancelar
          </Btn>
        )}
        <Btn
          type="submit"
          form="tournament-form"
          variant="primary"
          size="lg"
          className="flex-[2]"
          loading={isSubmitting}
          disabled={disabledAuth}
          icon={<Save className="h-5 w-5" />}
        >
          {isEditMode ? "Guardar cambios" : "Guardar borrador"}
        </Btn>
      </ActionBar>
    </form>
  );
}
