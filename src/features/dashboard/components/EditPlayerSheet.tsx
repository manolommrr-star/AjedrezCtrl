"use client";

import { Save } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { formValue } from "@/core/lib/form";
import type { Registration, TournamentCategory } from "@/core/types/supabase";
import type { Result } from "@/features/tournaments/services/tournaments-store";
import { Btn, Notice, Select, Sheet, formatMoney, labelClass } from "@/features/dashboard/components/ui";
import { fieldClass } from "@/shared/components/ui/brand";
import {
  CURP_LENGTH,
  checkCurp,
  curpFitsCategory,
  formatPhone,
  isValidPhone,
  normalizeCurp,
  phoneDigits,
} from "@/features/registrations/lib/player-id";
import { ageFitsCategory, calculateAge } from "@/features/registrations/lib/table-utils";

export type UpdatePlayerFn = (id: number, updates: Partial<Registration>) => Promise<Result<Registration>>;

/** Corrige los datos de un jugador o lo cambia de categoría. */
export function EditPlayerSheet({
  player,
  categories,
  eventDate,
  onUpdate,
  onClose,
}: {
  player: Registration;
  categories: TournamentCategory[];
  eventDate: string;
  onUpdate: UpdatePlayerFn;
  onClose: () => void;
}) {
  const [categoryId, setCategoryId] = useState(player.category_id);
  const [curp, setCurp] = useState(player.curp ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const category = categories.find((c) => c.id === categoryId);
  const check = checkCurp(curp);
  const age = calculateAge(check.ok ? check.birthDate : player.date_of_birth, new Date(eventDate));
  const wrongAge = category && age !== null && !ageFitsCategory(age, category);
  const womenOnly = category && check.ok && !curpFitsCategory(check.curp, category);
  const moved = categoryId !== player.category_id;

  let moneyNote = "";
  if (moved && category) {
    const price = Number(category.price_mxn ?? 0);
    const paid = Number(player.payment_amount ?? 0);
    if (player.payment_status === "Pagado" && price !== paid) {
      moneyNote = `Ya pagó ${formatMoney(paid)} y esta categoría cuesta ${formatMoney(price)}. Arregla la diferencia con el jugador: el pago registrado no cambia.`;
    } else if (player.payment_status === "Pendiente" && price !== paid) {
      moneyNote = price > 0 ? `Se le cobrará ${formatMoney(price)} en la entrada.` : "Esta categoría es gratis: quedará exento.";
    } else if (player.payment_status === "Exento" && paid === 0 && price > 0) {
      moneyNote = `Se le cobrará ${formatMoney(price)} en la entrada.`;
    }
  }

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = formValue(form, "edit-name").trim().replace(/\s+/g, " ");
    const phone = phoneDigits(formValue(form, "edit-phone"));
    const city = formValue(form, "edit-city").trim();
    const club = formValue(form, "edit-club").trim();

    if (!name) return setError("Escribe el nombre del jugador.");
    // Los registros antiguos sin CURP o celular se pueden guardar así.
    if ((curp || player.curp) && !check.ok) {
      return setError(
        check.reason === "incomplete"
          ? "La CURP debe tener 18 caracteres."
          : "La CURP no es válida. Revísala letra por letra."
      );
    }
    if ((phone || player.phone) && !isValidPhone(phone)) return setError("Escribe un celular de 10 dígitos.");

    const next: Partial<Registration> = {
      full_name: name,
      curp: check.ok ? check.curp : null,
      phone: phone || null,
      city: city || null,
      club: club || null,
      category_id: categoryId,
    };
    if (check.ok) next.date_of_birth = check.birthDate;
    // Solo lo que cambió, para no pisar una corrección hecha en otro equipo.
    const changes = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => (v ?? null) !== (player[k as keyof Registration] ?? null))
    ) as Partial<Registration>;
    if (Object.keys(changes).length === 0) return onClose();

    setError("");
    setSaving(true);
    const { error: err } = await onUpdate(player.id, changes);
    setSaving(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Editar datos"
      footer={
        <div className="space-y-3">
          {error && <Notice tone="alert">{error}</Notice>}
          <Btn type="submit" form="edit-player" variant="primary" size="lg" full loading={saving} icon={<Save className="h-5 w-5" />}>
            Guardar cambios
          </Btn>
        </div>
      }
    >
      <form id="edit-player" onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3">
        <div>
          <label htmlFor="edit-name" className={labelClass}>Nombre completo</label>
          <input id="edit-name" name="edit-name" maxLength={120} autoComplete="off" autoCapitalize="words" defaultValue={player.full_name} className={fieldClass} />
        </div>

        <div>
          <label htmlFor="edit-category" className={labelClass}>Categoría</label>
          <Select id="edit-category" value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}, {formatMoney(Number(c.price_mxn ?? 0))}
              </option>
            ))}
          </Select>
          {wrongAge && (
            <Notice tone="wait" className="mt-2">
              Tendrá {age} años ese día y no entra en esta categoría. Puedes guardarlo como excepción.
            </Notice>
          )}
          {womenOnly && (
            <Notice tone="wait" className="mt-2">
              Categoría femenil y la CURP indica H. Puedes guardarlo como excepción.
            </Notice>
          )}
          {moneyNote && <p role="status" className="mt-2 px-1 text-[13px] leading-snug text-[#4A5A4D]">{moneyNote}</p>}
        </div>

        <div>
          <label htmlFor="edit-curp" className={labelClass}>
            CURP
            {check.ok && age !== null && <span className="font-medium text-[#2A6B2E]">, {age} años el día del torneo</span>}
          </label>
          <input
            id="edit-curp"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={CURP_LENGTH}
            value={curp}
            onChange={(e) => setCurp(normalizeCurp(e.target.value))}
            className={`${fieldClass} font-mono uppercase`}
          />
        </div>

        <div>
          <label htmlFor="edit-phone" className={labelClass}>Celular</label>
          <input
            id="edit-phone"
            name="edit-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            defaultValue={player.phone ? formatPhone(player.phone) : ""}
            className={fieldClass}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="edit-city" className={labelClass}>Ciudad</label>
            <input id="edit-city" name="edit-city" maxLength={80} autoComplete="off" autoCapitalize="words" defaultValue={player.city ?? ""} className={fieldClass} />
          </div>
          <div>
            <label htmlFor="edit-club" className={labelClass}>Club</label>
            <input id="edit-club" name="edit-club" maxLength={80} autoComplete="off" autoCapitalize="words" defaultValue={player.club ?? ""} className={fieldClass} />
          </div>
        </div>

        <p className="rounded-[20px] bg-[#F3F8EF] px-4 py-3 text-[13px] leading-snug [overflow-wrap:anywhere] text-[#4A5A4D]">
          El correo ({player.email}) es pieza fija: con él abre su boleto.
        </p>
      </form>
    </Sheet>
  );
}
