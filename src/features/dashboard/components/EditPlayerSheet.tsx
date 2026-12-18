"use client";

import { Save } from "lucide-react";
import { useState, type SubmitEvent } from "react";
import { formValue } from "@/core/lib/form";
import type { Registration, TournamentCategory } from "@/core/types/supabase";
import { Btn, Sheet, formatMoney, inputClass, labelClass } from "@/features/dashboard/components/ui";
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

export type UpdatePlayerFn = (
  id: number,
  updates: Partial<Registration>
) => Promise<{ data: Registration | null; error?: string }>;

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
      moneyNote = `Ya pagó ${formatMoney(paid)} y esta categoría cuesta ${formatMoney(price)}. Ajusta la diferencia con el jugador; el pago registrado no cambia.`;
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
        <div className="space-y-2.5">
          {error && (
            <p role="alert" className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-[15px] font-medium text-[#B91C1C]">
              {error}
            </p>
          )}
          <Btn type="submit" form="edit-player" variant="primary" size="lg" full loading={saving} icon={<Save className="h-5 w-5" />}>
            Guardar cambios
          </Btn>
        </div>
      }
    >
      <form id="edit-player" onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        <div>
          <label htmlFor="edit-name" className={labelClass}>Nombre completo</label>
          <input id="edit-name" name="edit-name" maxLength={120} autoComplete="off" autoCapitalize="words" defaultValue={player.full_name} className={inputClass} />
        </div>

        <div>
          <label htmlFor="edit-category" className={labelClass}>Categoría</label>
          <select
            id="edit-category"
            value={categoryId}
            onChange={(e) => setCategoryId(Number(e.target.value))}
            className={`${inputClass} cursor-pointer`}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {formatMoney(Number(c.price_mxn ?? 0))}
              </option>
            ))}
          </select>
          {wrongAge && (
            <p role="status" className="mt-1.5 text-[13px] font-semibold text-[#92400E]">
              Tendrá {age} años el día del torneo y no corresponde a esta categoría. Puedes guardarlo como excepción.
            </p>
          )}
          {womenOnly && (
            <p role="status" className="mt-1.5 text-[13px] font-semibold text-[#92400E]">
              La categoría es femenil y la CURP indica H. Puedes guardarlo como excepción.
            </p>
          )}
          {moneyNote && <p role="status" className="mt-1.5 text-[13px] text-[#5C6B5F]">{moneyNote}</p>}
        </div>

        <div>
          <label htmlFor="edit-curp" className={labelClass}>
            CURP
            {check.ok && age !== null && <span className="font-normal text-[#5C6B5F]"> · {age} años el día del torneo</span>}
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
            className={`${inputClass} font-mono uppercase`}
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
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label htmlFor="edit-city" className={labelClass}>Ciudad</label>
            <input id="edit-city" name="edit-city" maxLength={80} autoComplete="off" autoCapitalize="words" defaultValue={player.city ?? ""} className={inputClass} />
          </div>
          <div>
            <label htmlFor="edit-club" className={labelClass}>Club</label>
            <input id="edit-club" name="edit-club" maxLength={80} autoComplete="off" autoCapitalize="words" defaultValue={player.club ?? ""} className={inputClass} />
          </div>
        </div>

        <p className="rounded-xl bg-[#F3F8EF] px-4 py-3 text-[13px] leading-relaxed text-[#5C6B5F]">
          El correo ({player.email}) no se puede cambiar: es la cuenta con la que el jugador abre su boleto.
        </p>
      </form>
    </Sheet>
  );
}
