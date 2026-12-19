"use client";

import { ChevronDown, Minus, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { previewSlug } from "@/features/tournaments/services/tournaments-store";
import type { CategoryInput, Tournament, TournamentCategory, TournamentInput } from "@/core/types/supabase";
import { ActionBar, Btn, Card, Chip, Notice, SectionTitle, Select, labelClass } from "@/features/dashboard/components/ui";
import { PIECES, display, fieldClass } from "@/shared/components/ui/brand";
import { Rook } from "@/shared/components/ui/chess-pieces";

interface CreateTournamentCardProps {
  /** Torneo que se edita; sin él, se crea uno nuevo. */
  initialTournament: Tournament | null;
  isSubmitting: boolean;
  /** Llena "Organiza" en los torneos nuevos. */
  defaultOrganizer: string;
  onSave: (data: TournamentInput, categories: CategoryInput[]) => Promise<void>;
  onCancel: () => void;
}

/** Categoría en el formulario: `key` la identifica aunque todavía no se haya guardado. */
type FormCategory = CategoryInput & { key: string; spots_taken: number };
type AgeFilter = TournamentCategory["age_filter"];

const AGE_FILTERS: { value: AgeFilter; label: string; min?: number; max?: number }[] = [
  { value: "Libre", label: "Libre" },
  { value: "Sub-20", label: "Sub-20", max: 20 },
  { value: "Sub-18", label: "Sub-18", max: 18 },
  { value: "Sub-16", label: "Sub-16", max: 16 },
  { value: "Sub-14", label: "Sub-14", max: 14 },
  { value: "Sub-12", label: "Sub-12", max: 12 },
  { value: "Sub-10", label: "Sub-10", max: 10 },
  { value: "Sub-8", label: "Sub-8", max: 8 },
  { value: "Veterano", label: "Veterano (+50)", min: 50 },
  { value: "Femenil", label: "Femenil" },
  { value: "Mixta", label: "Mixta" },
];

const agesOf = (filter: AgeFilter) => {
  const preset = AGE_FILTERS.find((o) => o.value === filter);
  return { age_filter: filter, min_age: preset?.min ?? null, max_age: preset?.max ?? null };
};

const TIME_CONTROLS = ["3+2 Blitz", "5+3 Blitz", "10+5 Rápido", "15+10 Rápido", "30+15 Clásico", "90+30 Estándar"];
const MODALITIES: Tournament["modality"][] = ["Presencial", "Online", "Híbrido"];
const QUICK_CATEGORIES: AgeFilter[] = ["Libre", "Sub-18", "Sub-16", "Sub-14", "Sub-12", "Sub-10"];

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

/** Lo que escribe un `datetime-local` ("AAAA-MM-DDTHH:mm", hora local) como fecha absoluta. */
const toIso = (local: string) => new Date(local).toISOString();

const digits = (value: string) => Number(value.replace(/\D/g, "") || 0);

let newKeys = 0;
function newCategory(filter: AgeFilter): FormCategory {
  return {
    key: `nueva-${++newKeys}`,
    name: filter,
    ...agesOf(filter),
    price_mxn: filter === "Libre" ? 450 : 300,
    spots_total: filter === "Libre" ? 40 : 24,
    spots_taken: 0,
  };
}

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={htmlFor} className={labelClass}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 px-1 text-[13px] text-[#5C6B5F]">{hint}</p>}
    </div>
  );
}

/**
 * Formulario de crear / editar torneo, mobile-first: una columna, campos de 56px,
 * chips para opciones frecuentes y botón de guardar fijo abajo.
 */
export function CreateTournamentCard({ initialTournament, isSubmitting, defaultOrganizer, onSave, onCancel }: CreateTournamentCardProps) {
  const [name, setName] = useState(initialTournament?.name ?? "");
  const [start, setStart] = useState(() => toLocalInput(initialTournament ? new Date(initialTournament.date) : defaultStart()));
  const [close, setClose] = useState(() => (initialTournament ? toLocalInput(new Date(initialTournament.registration_close_at)) : start));
  const [modality, setModality] = useState(initialTournament?.modality ?? "Presencial");
  const [venue, setVenue] = useState(initialTournament?.venue ?? "");
  const [system, setSystem] = useState(initialTournament?.system ?? "Suizo");
  const [rounds, setRounds] = useState(initialTournament?.rounds ?? 5);
  const [timeControl, setTimeControl] = useState(initialTournament?.time_control ?? "10+5 Rápido");
  const [prize, setPrize] = useState(String(initialTournament?.prize_mxn ?? 0));
  const [organizer, setOrganizer] = useState(initialTournament?.organizer ?? defaultOrganizer);
  const [endDate, setEndDate] = useState(initialTournament?.end_date ?? "");
  const [rules, setRules] = useState(initialTournament?.rules ?? "");
  const [moreOpen, setMoreOpen] = useState(Boolean(initialTournament?.end_date));
  const [formError, setFormError] = useState<string | null>(null);
  const [categories, setCategories] = useState<FormCategory[]>(() =>
    initialTournament?.categories?.length
      ? initialTournament.categories.map((c) => ({
          key: String(c.id),
          id: c.id,
          name: c.name,
          age_filter: c.age_filter,
          min_age: c.min_age,
          max_age: c.max_age,
          price_mxn: Number(c.price_mxn),
          spots_total: c.spots_total,
          spots_taken: c.spots_taken,
        }))
      : [newCategory("Libre")]
  );

  const customTimeControl = !TIME_CONTROLS.includes(timeControl);

  // El enlace lo decide la base (sin repetidos) y queda fijo desde la primera publicación.
  const fixedSlug = initialTournament?.published_at ? initialTournament.slug : null;
  const [slug, setSlug] = useState(initialTournament?.slug ?? "");
  const tournamentId = initialTournament?.id;
  useEffect(() => {
    if (fixedSlug || !name.trim()) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      void previewSlug(name, tournamentId).then((s) => alive && s && setSlug(s));
    }, 400);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [name, fixedSlug, tournamentId]);

  const changeStart = (value: string) => {
    // Si el cierre era la hora de inicio, o queda después, se mueve con ella.
    if (close === start || close > value) setClose(value);
    setStart(value);
  };

  const updateCategory = (key: string, patch: Partial<FormCategory>) =>
    setCategories((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));

  const removeCategory = (key: string) => {
    if (categories.length <= 1) return;
    setCategories((prev) => prev.filter((c) => c.key !== key));
  };

  const findError = (): string | null => {
    if (!name.trim()) return "Tu torneo necesita un nombre.";
    if (!start) return "¿Cuándo empieza? Pon la fecha y la hora.";
    if (!close) return "¿Cuándo cierra la venta? Pon la fecha y la hora.";
    if (close > start) return "Jugada ilegal: la venta cierra después de empezar el torneo.";
    if (!venue.trim() && modality !== "Online") return "¿Dónde se juega? Escribe el lugar.";
    if (!timeControl.trim()) return "Escribe el ritmo de juego.";
    if (endDate && endDate < start.slice(0, 10)) return "Jugada ilegal: termina antes de empezar. Revisa las fechas.";
    if (categories.some((c) => !c.name.trim())) return "Una categoría no tiene nombre.";
    if (categories.some((c) => c.spots_total < 1)) return "Cada categoría necesita al menos un lugar.";
    const full = categories.find((c) => c.spots_taken > c.spots_total);
    if (full) return `Jugada ilegal: ${full.name} ya tiene ${full.spots_taken} boletos vendidos.`;
    return null;
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = findError();
    setFormError(problem);
    if (problem) return;
    await onSave(
      {
        name: name.trim(),
        date: toIso(start),
        end_date: endDate || null,
        registration_close_at: toIso(close),
        modality,
        venue: venue.trim() || "Por definir",
        system,
        rounds,
        time_control: timeControl.trim(),
        prize_mxn: digits(prize),
        rules: rules.trim() || null,
        organizer: organizer.trim() || null,
      },
      categories.map((c) => ({
        id: c.id,
        name: c.name.trim(),
        age_filter: c.age_filter,
        min_age: c.min_age,
        max_age: c.max_age,
        price_mxn: c.price_mxn,
        spots_total: c.spots_total,
      }))
    );
  }

  return (
    <form id="tournament-form" onSubmit={(e) => void handleSubmit(e)} noValidate className="mx-auto max-w-2xl space-y-5">
      {/* ------------------------------ Lo básico ------------------------------ */}
      <div>
        <SectionTitle>La apertura</SectionTitle>
        <Card className="space-y-3.5 p-4">
          <Field label="Nombre del torneo" htmlFor="t-name">
            <input
              id="t-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Abierto de Primavera 2027"
              autoCapitalize="words"
              maxLength={120}
              className={fieldClass}
            />
            {slug && (
              <p className="mt-1 px-1 text-xs text-[#5C6B5F]">
                <span className="break-all">Enlace: /torneos/?t={slug}</span>
                {!fixedSlug && <span className="block">Queda fijo al publicar.</span>}
              </p>
            )}
          </Field>
          <Field label="Fecha y hora de inicio" htmlFor="t-datetime">
            <input
              id="t-datetime"
              type="datetime-local"
              value={start}
              onChange={(e) => changeStart(e.target.value)}
              required
              className={fieldClass}
            />
          </Field>
          <Field label="Cierre de venta" htmlFor="t-deadline" hint="A esa hora cae la bandera: nadie más compra.">
            <input
              id="t-deadline"
              type="datetime-local"
              value={close}
              max={start}
              onChange={(e) => setClose(e.target.value)}
              required
              className={fieldClass}
            />
          </Field>
          <div>
            <p className={labelClass}>Modalidad</p>
            <div className="grid grid-cols-3 gap-2">
              {MODALITIES.map((m) => (
                <Chip key={m} active={modality === m} onClick={() => setModality(m)} className="px-1">
                  {m}
                </Chip>
              ))}
            </div>
          </div>
          <Field label={modality === "Online" ? "Plataforma o enlace" : "Lugar"} htmlFor="t-venue">
            <input
              id="t-venue"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              maxLength={200}
              placeholder={modality === "Online" ? "Ej. Lichess" : "Ej. Casa de la Cultura, Puebla"}
              className={fieldClass}
            />
          </Field>
          <Field label="Organiza" htmlFor="t-organizer">
            <input
              id="t-organizer"
              value={organizer}
              onChange={(e) => setOrganizer(e.target.value)}
              maxLength={120}
              placeholder="Tu nombre o el de tu club"
              className={fieldClass}
            />
          </Field>
        </Card>
      </div>

      {/* ------------------------------- Formato ------------------------------- */}
      <div>
        <SectionTitle>El reloj y las rondas</SectionTitle>
        <Card className="space-y-3.5 p-4">
          <div>
            <p className={labelClass}>Ritmo de juego</p>
            <div className="flex flex-wrap gap-2">
              {TIME_CONTROLS.map((t) => (
                <Chip key={t} active={timeControl === t} onClick={() => setTimeControl(t)} className="grow px-3">
                  {t}
                </Chip>
              ))}
              <Chip
                active={customTimeControl}
                onClick={() => !customTimeControl && setTimeControl("")}
                className="grow px-3"
              >
                Otro ritmo
              </Chip>
            </div>
            {customTimeControl && (
              <input
                aria-label="Ritmo personalizado"
                value={timeControl}
                onChange={(e) => setTimeControl(e.target.value)}
                maxLength={60}
                placeholder="Ej. 60+30 Clásico"
                autoFocus
                className={`${fieldClass} mt-2`}
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className={labelClass}>Rondas</p>
              <div className="flex h-12 items-center justify-between rounded-full border-2 border-[#DCE8D4] bg-white px-0.5">
                <button
                  type="button"
                  aria-label="Una ronda menos"
                  onClick={() => setRounds((r) => Math.max(1, r - 1))}
                  className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E6F2DE] text-[#1F4A24] transition active:scale-90"
                >
                  <Minus className="h-5 w-5" />
                </button>
                <output className={`${display} text-xl font-extrabold tabular-nums`} aria-live="polite">
                  {rounds}
                </output>
                <button
                  type="button"
                  aria-label="Una ronda más"
                  onClick={() => setRounds((r) => Math.min(30, r + 1))}
                  className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E6F2DE] text-[#1F4A24] transition active:scale-90"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            </div>
            <Field label="Sistema" htmlFor="t-system">
              <Select id="t-system" value={system} onChange={(e) => setSystem(e.target.value as Tournament["system"])}>
                <option value="Suizo">Suizo</option>
                <option value="Round Robin">Round Robin</option>
                <option value="Arena">Arena</option>
                <option value="Eliminación">Eliminación</option>
              </Select>
            </Field>
          </div>

          <Field label="Bolsa de premios (MXN)" htmlFor="t-prize">
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-base font-semibold text-[#5C6B5F]">$</span>
              <input
                id="t-prize"
                inputMode="numeric"
                value={prize}
                onChange={(e) => setPrize(e.target.value.replace(/\D/g, ""))}
                className={`${fieldClass} pl-8`}
              />
            </div>
          </Field>
        </Card>
      </div>

      {/* ------------------------------ Categorías ------------------------------ */}
      <div>
        <SectionTitle>Categorías y boletos</SectionTitle>
        <div className="space-y-2.5">
          {categories.map((cat) => {
            const Piece = PIECES[cat.age_filter] ?? Rook;
            return (
              <Card key={cat.key} className="rise space-y-3 p-3.5">
                <div className="flex items-center gap-2.5">
                  {/* La misma pieza que verá el comprador en el boleto. */}
                  <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#1F4A24] text-[#A8D97C]">
                    <Piece key={cat.age_filter} className="pop h-[26px] w-[26px]" />
                  </span>
                  <input
                    value={cat.name}
                    onChange={(e) => updateCategory(cat.key, { name: e.target.value })}
                    aria-label="Nombre de la categoría"
                    maxLength={80}
                    placeholder="Nombre de la categoría"
                    className={`${fieldClass} font-bold`}
                  />
                  <button
                    type="button"
                    onClick={() => removeCategory(cat.key)}
                    disabled={categories.length <= 1 || cat.spots_taken > 0}
                    aria-label={`Quitar ${cat.name}`}
                    title={cat.spots_taken > 0 ? "Tiene boletos vendidos" : "Quitar categoría"}
                    className="grid h-11 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-[#B91C1C] transition active:bg-[#FEE2E2] disabled:cursor-not-allowed disabled:text-[#C9DABD]"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 min-[375px]:grid-cols-[1.35fr_1fr_1fr]">
                  <div className="col-span-2 min-[375px]:col-span-1">
                    <Field label="Edad" htmlFor={`age-${cat.key}`}>
                      <Select id={`age-${cat.key}`} value={cat.age_filter} onChange={(e) => updateCategory(cat.key, agesOf(e.target.value as AgeFilter))}>
                        {AGE_FILTERS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Field label="Precio" htmlFor={`price-${cat.key}`}>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-semibold text-[#5C6B5F]">$</span>
                      <input
                        id={`price-${cat.key}`}
                        inputMode="numeric"
                        value={String(cat.price_mxn)}
                        onChange={(e) => updateCategory(cat.key, { price_mxn: digits(e.target.value) })}
                        className={`${fieldClass} pl-8`}
                      />
                    </div>
                  </Field>
                  <Field
                    label="Lugares"
                    htmlFor={`spots-${cat.key}`}
                    hint={cat.spots_taken > 0 ? `${cat.spots_taken} vendidos` : undefined}
                  >
                    <input
                      id={`spots-${cat.key}`}
                      inputMode="numeric"
                      value={String(cat.spots_total)}
                      onChange={(e) => updateCategory(cat.key, { spots_total: digits(e.target.value) })}
                      className={fieldClass}
                    />
                  </Field>
                </div>
              </Card>
            );
          })}
          <div className="pt-1">
            <p className={labelClass}>Agregar categoría</p>
            <div className="flex flex-wrap gap-2">
              {QUICK_CATEGORIES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCategories((prev) => [...prev, newCategory(preset)])}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border-2 border-dashed border-[#A5C293] px-3 text-[13px] font-bold text-[#2A6B2E] transition hover:bg-white active:scale-95"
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
          className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-full border-2 border-[#DCE8D4] bg-white px-4 text-[15px] font-bold text-[#1F4A24] transition hover:border-[#B3D19F]"
        >
          Reglas y más opciones
          <ChevronDown className={`h-5 w-5 transition ${moreOpen ? "rotate-180" : ""}`} />
        </button>
        {moreOpen && (
          <Card className="mt-3 space-y-3.5 p-4">
            <Field label="Reglas y desempates" htmlFor="t-rules" hint="Las verá quien compre.">
              <textarea
                id="t-rules"
                rows={3}
                maxLength={5000}
                value={rules}
                onChange={(e) => setRules(e.target.value)}
                placeholder="Pieza tocada, pieza jugada…"
                className={`${fieldClass} h-auto rounded-[22px] py-3`}
              />
            </Field>
            <Field label="Último día (si dura varios)" htmlFor="t-enddate">
              <input
                id="t-enddate"
                type="date"
                value={endDate}
                min={start.slice(0, 10)}
                onChange={(e) => setEndDate(e.target.value)}
                className={fieldClass}
              />
            </Field>
          </Card>
        )}
        {!moreOpen && rules && <p className="mt-2 px-1 text-[13px] text-[#5C6B5F]">Reglas escritas.</p>}
      </div>

      {formError && <Notice tone="alert">{formError}</Notice>}

      <ActionBar>
        <Btn size="lg" className="flex-1" onClick={onCancel} disabled={isSubmitting}>
          Cancelar
        </Btn>
        <Btn
          type="submit"
          form="tournament-form"
          variant="primary"
          size="lg"
          className="flex-[2]"
          loading={isSubmitting}
          icon={<Save className="h-5 w-5" />}
        >
          {initialTournament ? "Guardar" : "Guardar borrador"}
        </Btn>
      </ActionBar>
    </form>
  );
}
