import type { Metadata } from "next";
import { BrandMark, display } from "@/shared/components/ui/brand";

// TEXTO PROVISIONAL: sustituir por el aviso definitivo (revisado por un
// abogado) y quitar entonces el letrero de borrador y el `noindex`.
export const metadata: Metadata = {
  title: "Aviso de privacidad — AjedrezCtrl",
  robots: { index: false, follow: false },
};

const SECTIONS: { title: string; body: string }[] = [
  {
    title: "Responsable de tus datos",
    body: "[Nombre o razón social del responsable], con domicilio en [domicilio completo], es responsable del tratamiento de tus datos personales.",
  },
  {
    title: "Datos que recabamos",
    body: "Nombre del jugador, CURP (de la que se obtiene la fecha de nacimiento), celular, correo y, si los escribes, ciudad y club.",
  },
  {
    title: "Para qué los usamos",
    body: "Generar tu boleto, validar la categoría por edad, registrar pagos y asistencia, y contactarte sobre el torneo. [Confirmar o completar finalidades.]",
  },
  {
    title: "Con quién se comparten",
    body: "El organizador del torneo en el que te inscribes puede consultarlos. [Indicar proveedores y cualquier otra transferencia.]",
  },
  {
    title: "Menores de edad",
    body: "[Describir cómo se obtiene el consentimiento de madre, padre o tutor.]",
  },
  {
    title: "Conservación",
    body: "[Indicar cuánto tiempo se guardan los datos y cómo se eliminan.]",
  },
  {
    title: "Tus derechos",
    body: "Para acceder, corregir, cancelar u oponerte al uso de tus datos escribe a [correo de contacto]. [Describir el procedimiento y los plazos.]",
  },
  {
    title: "Cambios a este aviso",
    body: "[Indicar cómo se comunicarán los cambios.] Última actualización: [fecha].",
  },
];

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-[#F3F8EF] text-[#1C2B1F]">
      <header className="rounded-b-[40px] bg-[#1F4A24] text-white">
        <div className="mx-auto max-w-2xl px-5 pt-[max(env(safe-area-inset-top),16px)] pb-7">
          <BrandMark />
          <h1 className={`${display} mt-6 text-[34px] leading-[1.05] font-extrabold`}>Aviso de privacidad</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-5 py-6">
        <p role="note" className="rounded-[20px] bg-[#FEF3C7] px-4 py-3 text-[15px] font-semibold text-[#92400E]">
          Texto provisional. Este aviso todavía no es definitivo.
        </p>
        {SECTIONS.map((s) => (
          <section key={s.title} className="rounded-[26px] bg-white p-5 shadow-[0_1px_0_#cddfc1]">
            <h2 className={`${display} text-lg font-bold`}>{s.title}</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-[#2F3D32]">{s.body}</p>
          </section>
        ))}
      </main>
    </div>
  );
}
