"use client";

import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Info,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
  Ticket,
  Trophy,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { formValue } from "@/core/lib/form";
import { ageFitsCategory, isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { formatTicketCode, ticketQrPayload } from "@/features/qr-checkin/lib/qr-validation";
import { checkPayment, needsOnlinePayment, payRegistration } from "@/features/payments/mercado-pago";
import { renderTicketImage } from "@/features/tournaments/lib/ticket-image";
import {
  createRegistration,
  getMyTournamentRegistrations,
  getTournamentBySlug,
} from "@/features/tournaments/services/tournaments-store";
import {
  createBuyerClient,
  sendBuyerEmailCode,
  signOutBuyer,
  verifyBuyerEmailCode,
} from "@/core/supabase/buyer-client";
import {
  CURP_LENGTH,
  checkCurp,
  formatPhone,
  isValidPhone,
  normalizeCurp,
  phoneDigits,
} from "@/features/registrations/lib/player-id";
import type { Registration, Tournament, TournamentCategory } from "@/core/types/supabase";

// Isolated from the organizer dashboard session (own storage key).
const buyerDb = createBuyerClient();

type Step = "category" | "email" | "code" | "details" | "ticket";

const OTP_LENGTH = 6;
/** Al volver de Mercado Pago: cuántas veces preguntar por el pago, cada 3 segundos. */
const PAYMENT_CHECKS = 6;
const RESEND_SECONDS = 60; // matches auth.email.max_frequency

/* ------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* ------------------------------------------------------------------------- */

function formatAgeBadge(cat: TournamentCategory): string {
  if (cat.ageFilter === "Libre") return "Todas las edades";
  if (cat.ageFilter === "Personalizado") {
    if (cat.minAge && cat.maxAge) return `${cat.minAge}–${cat.maxAge} años`;
    if (cat.maxAge) return `Hasta ${cat.maxAge} años`;
    if (cat.minAge) return `Desde ${cat.minAge} años`;
    return "Edad personalizada";
  }
  return cat.ageFilter;
}

function ticketPayload(t: Registration): string {
  return ticketQrPayload(t);
}

function formatLongDate(value: string): string {
  const d = new Date(value);
  const day = d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
}

function formatShortDate(value: string): string {
  const d = new Date(value);
  const day = d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
}

function formatMoney(value: number): string {
  return `$${value.toLocaleString("es-MX")}`;
}

function ageOn(isoDob: string, onDate: string): number {
  const dob = new Date(`${isoDob}T00:00:00`);
  const ref = new Date(onDate);
  let age = ref.getFullYear() - dob.getFullYear();
  const beforeBirthday =
    ref.getMonth() < dob.getMonth() ||
    (ref.getMonth() === dob.getMonth() && ref.getDate() < dob.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function spotsLeft(cat: TournamentCategory): number {
  return Math.max(0, (cat.spots_total || 0) - (cat.spots_taken || 0));
}

/* ------------------------------------------------------------------------- */
/* Component                                                                  */
/* ------------------------------------------------------------------------- */

export function TournamentPublicView({ slug }: { slug: string }) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("category");
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<TournamentCategory | null>(null);

  // Passwordless access: the verified email is the buyer's account.
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [otpEmail, setOtpEmail] = useState("");
  const otpInput = useRef<HTMLInputElement>(null);
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [resendIn, setResendIn] = useState(0);

  // Player data
  const [buyerName, setBuyerName] = useState("");
  const [buyerCurp, setBuyerCurp] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerCity, setBuyerCity] = useState("");
  const [buyerClub, setBuyerClub] = useState("");
  const [showOptional, setShowOptional] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState("");

  const [myTickets, setMyTickets] = useState<Registration[]>([]);
  const [activeTicket, setActiveTicket] = useState<Registration | null>(null);
  /** True when the ticket shown is one the buyer already had (one ticket per email per tournament). */
  const [ticketIsExisting, setTicketIsExisting] = useState(false);
  // QR image tagged with its ticket id, so a stale QR is never shown for another ticket.
  const [ticketQr, setTicketQr] = useState<{ id: number; url: string } | null>(null);
  const ticketQrUrl = ticketQr && activeTicket && ticketQr.id === activeTicket.id ? ticketQr.url : null;
  const [savingTicket, setSavingTicket] = useState(false);
  const [saveError, setSaveError] = useState("");
  // Pago en línea
  const [returning] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("pago")
  );
  const [payLoading, setPayLoading] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [payMessage, setPayMessage] = useState("");

  /* ---------------------------- data loading ----------------------------- */

  useEffect(() => {
    let cancelled = false;
    getTournamentBySlug(slug, buyerDb)
      .then((result) => {
        if (cancelled) return;
        if (result.error) setError("El torneo no existe o todavía no está publicado.");
        else setTournament(result.data ?? null);
      })
      .catch(() => !cancelled && setError("Error al cargar el torneo."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [slug]);

  /** Refresh remaining spots after a purchase. */
  const refreshTournament = useCallback(async () => {
    const result = await getTournamentBySlug(slug, buyerDb);
    if (result.data) setTournament(result.data);
  }, [slug]);

  useEffect(() => {
    void buyerDb.auth.getSession().then(({ data }) => {
      setAuthEmail(data.session?.user.email ?? null);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = buyerDb.auth.onAuthStateChange((_event, session) => {
      setAuthEmail(session?.user.email ?? null);
      setAuthReady(true);
      // A magic link opened on this device signs the buyer in while they wait
      // for the code: skip ahead. (The code step always has a category chosen.)
      if (session) setStep((s) => (s === "code" ? "details" : s));
    });
    return () => subscription.unsubscribe();
  }, []);

  const tournamentId = tournament?.id;
  useEffect(() => {
    if (!authEmail || !tournamentId) return;
    let cancelled = false;
    void getMyTournamentRegistrations(tournamentId, buyerDb).then((result) => {
      if (cancelled) return;
      const tickets = result.data ?? [];
      setMyTickets(tickets);
      const existing = tickets[0];
      if (existing) {
        // Already bought for this tournament: a purchase in progress shows that ticket instead.
        // (activeTicket is only rendered on the ticket step, so setting it here is harmless.)
        setActiveTicket(existing);
        setTicketIsExisting(true);
        setStep((s) => (returning || s === "code" || s === "details" ? "ticket" : s));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authEmail, tournamentId, returning]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (!detailsOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDetailsOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailsOpen]);

  useEffect(() => {
    if (!activeTicket) return;
    let cancelled = false;
    void QRCode.toDataURL(ticketPayload(activeTicket), {
      width: 560,
      margin: 1,
      color: { dark: "#1C2B1F", light: "#FFFFFF" },
    })
      .then((url) => !cancelled && setTicketQr({ id: activeTicket.id, url }))
      .catch(() => !cancelled && setTicketQr(null));
    return () => {
      cancelled = true;
    };
  }, [activeTicket]);

  /** Pregunta por el pago hasta que se confirme o se acaben los intentos. */
  const confirmPayment = useCallback(async (ticket: Registration, attempts: number, isCancelled: () => boolean) => {
    setCheckingPayment(true);
    setPayMessage("");
    let message = "Todavía no vemos tu pago. Si ya pagaste, espera un momento y vuelve a revisar.";
    for (let i = 0; i < attempts; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, 3000));
      if (isCancelled()) return;
      const { data, error: err } = await checkPayment(buyerDb, ticket.id);
      if (isCancelled()) return;
      if (err) message = err;
      else if (data?.status === null) message = "Tu lugar se liberó. Si ya habías pagado, el dinero se te devuelve.";
      else if (data && data.status !== "Pendiente") {
        const paid = { ...ticket, payment_status: data.status, hold_expires_at: null };
        setActiveTicket(paid);
        setMyTickets((prev) => prev.map((t) => (t.id === paid.id ? paid : t)));
        setTicketIsExisting(false);
        message = "";
        break;
      }
    }
    setPayMessage(message);
    setCheckingPayment(false);
  }, []);

  // De regreso de Mercado Pago: confirma el pago sin que el comprador haga nada.
  const unpaidTicket =
    activeTicket && tournament && needsOnlinePayment(activeTicket, tournament) ? activeTicket : null;
  const confirmedReturn = useRef(false);
  useEffect(() => {
    if (!returning || !unpaidTicket || confirmedReturn.current) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      confirmedReturn.current = true;
      void confirmPayment(unpaidTicket, PAYMENT_CHECKS, () => cancelled);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      if (!confirmedReturn.current) cancelled = true;
    };
  }, [returning, unpaidTicket, confirmPayment]);

  useEffect(() => {
    // Al volver con "atrás" desde Mercado Pago, el botón no se queda cargando.
    const onShow = (e: PageTransitionEvent) => e.persisted && setPayLoading(false);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  /* ------------------------------- actions ------------------------------- */

  const categories = tournament?.categories ?? [];
  const closeAt = tournament?.registration_close_at ? new Date(tournament.registration_close_at) : null;
  const saleClosed = Boolean(closeAt && closeAt.getTime() < openedAt);
  const categoryName = (id: number) => categories.find((c) => c.id === id)?.name ?? "Categoría";

  const showExistingTicket = (t: Registration) => {
    setActiveTicket(t);
    setTicketIsExisting(true);
    setStep("ticket");
  };

  /** Fetches the buyer's ticket for this tournament; shows it and returns true if there is one. */
  const showTicketIfAlreadyBought = async () => {
    if (!tournament) return false;
    const { data } = await getMyTournamentRegistrations(tournament.id, buyerDb);
    const existing = data?.[0];
    if (!existing) return false;
    setMyTickets(data ?? []);
    showExistingTicket(existing);
    return true;
  };

  const chooseCategory = (cat: TournamentCategory) => {
    // One ticket per email per tournament.
    if (authEmail && myTickets[0]) {
      showExistingTicket(myTickets[0]);
      return;
    }
    setSelectedCategory(cat);
    setRegisterError("");
    // Returning buyers: reuse contact details from their last ticket.
    const last = myTickets[0];
    if (last) {
      if (!buyerPhone && last.phone) setBuyerPhone(formatPhone(last.phone));
      if (!buyerCity && last.city) setBuyerCity(last.city);
      if (!buyerClub && last.club) setBuyerClub(last.club);
    }
    setStep(authEmail ? "details" : "email");
  };

  const clearCode = () => {
    if (otpInput.current) otpInput.current.value = "";
  };

  const sendCode = async (email: string) => {
    setOtpLoading(true);
    setOtpError("");
    const { error: err } = await sendBuyerEmailCode(email, window.location.href.split("#")[0]);
    setOtpLoading(false);
    if (err) {
      setOtpError(
        err.status === 429
          ? "Espera un momento antes de pedir otro código."
          : "No pudimos enviar el código. Revisa tu correo e inténtalo de nuevo."
      );
      return false;
    }
    clearCode();
    setResendIn(RESEND_SECONDS);
    return true;
  };

  const handleSendCode = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = formValue(e.currentTarget, "buyer-email").trim();
    setOtpEmail(email);
    if (await sendCode(email)) setStep("code");
  };

  const verifyCode = async (code: string) => {
    if (otpLoading) return;
    if (code.length < OTP_LENGTH) {
      setOtpError(`El código tiene ${OTP_LENGTH} números.`);
      return;
    }
    setOtpLoading(true);
    setOtpError("");
    const { error: err } = await verifyBuyerEmailCode(otpEmail, code);
    if (err) {
      setOtpLoading(false);
      setOtpError("Código incorrecto o vencido. Revísalo o pide uno nuevo.");
      return;
    }
    const alreadyBought = await showTicketIfAlreadyBought();
    setOtpLoading(false);
    if (!alreadyBought) setStep(selectedCategory ? "details" : "category");
  };

  const handleChangeEmail = async () => {
    await signOutBuyer();
    setMyTickets([]);
    setActiveTicket(null);
    setOtpError("");
    setStep(selectedCategory ? "email" : "category");
  };

  const curpCheck = checkCurp(buyerCurp);
  const curpComplete = buyerCurp.length === CURP_LENGTH;
  const playerAge = curpCheck.ok && tournament ? ageOn(curpCheck.birthDate, tournament.date) : null;
  const phoneComplete = phoneDigits(buyerPhone).length > 0 && isValidPhone(buyerPhone);

  const wrongAge =
    playerAge !== null && selectedCategory !== null && !ageFitsCategory(playerAge, selectedCategory);

  const handleRegister = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!tournament || !selectedCategory) return;
    // Se leen del formulario (no del estado) para respetar el autocompletado.
    const form = e.currentTarget;
    const name = formValue(form, "player-name").trim();
    const phone = phoneDigits(formValue(form, "player-phone"));
    const city = formValue(form, "player-city").trim();
    const club = formValue(form, "player-club").trim();
    const curp = checkCurp(formValue(form, "player-curp"));
    setBuyerName(name);
    setBuyerPhone(formatPhone(phone));
    if (!name) {
      setRegisterError("Escribe el nombre del jugador.");
      return;
    }
    if (!curp.ok) {
      setRegisterError(
        curp.reason === "incomplete"
          ? "La CURP debe tener 18 caracteres."
          : "La CURP no es válida. Revísala letra por letra."
      );
      return;
    }
    if (!ageFitsCategory(ageOn(curp.birthDate, tournament.date), selectedCategory)) {
      setRegisterError(`La edad del jugador no corresponde a la categoría ${selectedCategory.name}. Elige otra categoría.`);
      return;
    }
    if (!isValidPhone(phone)) {
      setRegisterError("Escribe un celular de 10 dígitos.");
      return;
    }

    setRegisterLoading(true);
    setRegisterError("");
    try {
      const result = await createRegistration(
        {
          tournament_id: tournament.id,
          category_id: selectedCategory.id,
          full_name: name,
          email: authEmail ?? "",
          curp: curp.curp,
          date_of_birth: curp.birthDate,
          phone,
          city: city || undefined,
          club: club || undefined,
        },
        buyerDb
      );
      if (result.error || !result.data) {
        if (result.error?.code === "already_has_ticket" && (await showTicketIfAlreadyBought())) return;
        setRegisterError(result.error?.message || "No se pudo completar la compra.");
        return;
      }
      const created = result.data;
      setMyTickets((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
      setActiveTicket(created);
      setTicketIsExisting(false);
      setBuyerName("");
      setBuyerCurp("");
      setStep("ticket");
      void refreshTournament();
      if (needsOnlinePayment(created, tournament)) await goToPayment(created);
    } catch {
      setRegisterError("Error inesperado. Inténtalo de nuevo.");
    } finally {
      setRegisterLoading(false);
    }
  };

  /** Lleva a la página de pago. Si no se puede, el boleto queda apartado y se puede reintentar. */
  const goToPayment = async (t: Registration) => {
    setPayLoading(true);
    setPayMessage("");
    const { data, error: err } = await payRegistration(buyerDb, t.id);
    if (data) {
      window.location.assign(data.url);
      return; // sigue cargando hasta salir de la página
    }
    setPayMessage(err ?? "");
    setPayLoading(false);
  };

  const openTicket = (t: Registration) => {
    setActiveTicket(t);
    setTicketIsExisting(false);
    setStep("ticket");
  };

  /** Saves the whole ticket as an image: share sheet on phones (→ "Guardar imagen"), download elsewhere. */
  const saveTicketImage = async () => {
    if (!activeTicket || !tournament || savingTicket) return;
    setSavingTicket(true);
    setSaveError("");
    try {
      const code = formatTicketCode(activeTicket.ticket_code);
      const blob = await renderTicketImage({
        playerName: activeTicket.full_name,
        categoryName: categoryName(activeTicket.category_id),
        tournamentName: tournament.name,
        dateLabel: formatLongDate(tournament.date),
        venue: tournament.venue,
        ticketCode: code,
        qrPayload: ticketPayload(activeTicket),
        email: activeTicket.email,
      });
      const file = new File([blob], `boleto-${code}.png`, { type: "image/png" });

      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      if (isTouch && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Boleto ${code}` });
          return;
        } catch (err) {
          if ((err as DOMException).name === "AbortError") return; // user closed the sheet
          // otherwise fall back to a normal download
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      setSaveError("No se pudo crear la imagen. Toma una captura de pantalla del boleto.");
    } finally {
      setSavingTicket(false);
    }
  };

  const goBack = () => {
    if (step === "email" || step === "details" || step === "ticket") setStep("category");
    else if (step === "code") setStep("email");
  };

  /* ------------------------------- render -------------------------------- */

  if (loading) {
    return (
      <div className="min-h-dvh bg-[#F3F8EF]">
        <div className="bg-[#1F4A24] px-4 pt-5 pb-6">
          <div className="mx-auto max-w-md">
            <div className="h-6 w-32 rounded-xl bg-white/10" />
            <div className="mt-5 h-8 w-3/4 rounded-xl bg-white/10" />
            <div className="mt-3 h-5 w-1/2 rounded-xl bg-white/10" />
          </div>
        </div>
        <div className="mx-auto max-w-md space-y-3 px-4 py-5">
          <div className="skeleton-shimmer h-24 rounded-2xl" />
          <div className="skeleton-shimmer h-24 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#1F4A24] px-5">
        <div className="w-full max-w-sm text-center text-white">
          <BrandMark />
          <h1 className="mt-8 text-2xl font-bold">Este enlace no está disponible</h1>
          <p className="mt-3 text-base leading-relaxed text-[#C6DDB8]">
            {error || "El torneo no existe o todavía no está publicado."} Pide al organizador el
            enlace correcto.
          </p>
        </div>
      </div>
    );
  }

  const prize = tournament.prize_mxn || tournament.prizeMoney || 0;
  const flowSteps = authEmail ? ["Categoría", "Datos"] : ["Categoría", "Correo", "Datos"];
  const flowIndex =
    step === "category" ? 0 : step === "email" || step === "code" ? 1 : flowSteps.length - 1;
  const inPurchaseFlow = step === "category" || step === "email" || step === "code" || step === "details";
  const hasInfo = Boolean(tournament.description || tournament.rules);

  return (
    // One screen, no page scroll: header + content + action bar share the
    // dynamic viewport height (it shrinks with the mobile keyboard).
    <div className="flex h-dvh flex-col overflow-hidden bg-[#F3F8EF] text-[#1C2B1F]">
      {/* ------------------------------ header ------------------------------ */}
      <header className="shrink-0 bg-[#1F4A24] text-white">
        <div className="mx-auto max-w-md px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
          <div className="flex h-10 items-center justify-between gap-3">
            {step === "category" ? (
              <BrandMark />
            ) : (
              <button
                type="button"
                onClick={goBack}
                className="-ml-2 inline-flex h-10 min-w-0 items-center gap-1.5 rounded-full pr-3 pl-2 active:bg-white/10"
              >
                <ArrowLeft className="h-5 w-5 shrink-0" />
                <span className="truncate text-[15px] font-semibold">{tournament.name}</span>
              </button>
            )}
            {authEmail && myTickets[0] && step !== "ticket" && (
              <button
                type="button"
                onClick={() => openTicket(myTickets[0])}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[13px] font-semibold active:bg-white/20"
              >
                <Ticket className="h-4 w-4 text-[#81B64C]" />
                Mi boleto
              </button>
            )}
          </div>

          {step === "category" && (
            <div className="mt-2">
              <h1 className="line-clamp-2 text-[22px] leading-tight font-bold tracking-tight">
                {tournament.name}
              </h1>
              <p className="mt-1.5 flex items-center gap-1.5 truncate text-[13px] text-[#DCE8D4]">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#81B64C]" />
                <span className="truncate">
                  {formatShortDate(tournament.date)}
                  {tournament.venue ? ` · ${tournament.venue}` : ""}
                </span>
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-[12px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1">
                  <Clock className="h-3.5 w-3.5 text-[#81B64C]" />
                  {tournament.time_control} · {tournament.rounds} rondas
                </span>
                {prize > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#81B64C] px-2.5 py-1 font-semibold text-[#14210C]">
                    <Trophy className="h-3.5 w-3.5" />
                    {formatMoney(prize)}
                  </span>
                )}
                {hasInfo && (
                  <button
                    type="button"
                    onClick={() => setDetailsOpen(true)}
                    aria-label="Ver detalles y reglas"
                    className="ml-auto inline-flex h-7 items-center gap-1 rounded-full px-2 font-semibold text-[#A8C98A] active:bg-white/10"
                  >
                    <Info className="h-4 w-4" />
                    Reglas
                  </button>
                )}
              </div>
            </div>
          )}

          {inPurchaseFlow && (
            <ol className="mt-3 flex gap-1.5" aria-label="Progreso de compra">
              {flowSteps.map((label, i) => (
                <li key={label} className="flex-1" aria-current={i === flowIndex ? "step" : undefined}>
                  <div className={`h-1 rounded-full ${i <= flowIndex ? "bg-[#81B64C]" : "bg-white/15"}`} />
                  <p
                    className={`mt-1 text-[10px] font-semibold tracking-wide uppercase ${
                      i === flowIndex ? "text-white" : "text-[#93B585]"
                    }`}
                  >
                    {label}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </header>

      {/* Safety net only: content is sized to fit; this scrolls just if a very
          small screen or the open keyboard leaves too little room. */}
      <main className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col overflow-y-auto px-4 pt-4 pb-3 [scrollbar-width:none]">
        {/* --------------------------- 1. category --------------------------- */}
        {step === "category" && (
          <section aria-labelledby="cat-title" className="flex flex-1 flex-col">
            <h2 id="cat-title" className="text-lg font-bold">
              ¿En qué categoría juegas?
            </h2>

            {saleClosed && closeAt && (
              <p role="status" className="mt-3 rounded-2xl bg-[#FEF3C7] px-4 py-3 text-sm font-semibold text-[#92400E]">
                La venta de boletos cerró el{" "}
                {closeAt.toLocaleDateString("es-MX", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}.
              </p>
            )}
            {categories.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-[#C9DABD] bg-white p-6 text-center text-sm text-[#5C6B5F]">
                Todavía no hay categorías a la venta.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {categories.map((cat) => {
                  const left = spotsLeft(cat);
                  const soldOut = left <= 0;
                  const few = !soldOut && left <= 5;
                  return (
                    <li key={cat.id}>
                      <button
                        type="button"
                        disabled={soldOut || saleClosed}
                        onClick={() => chooseCategory(cat as TournamentCategory)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-[#DCE8D4] bg-white px-4 py-3 text-left shadow-sm transition active:scale-[0.99] active:border-[#81B64C] disabled:opacity-55 disabled:active:scale-100"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="flex items-baseline gap-2">
                            <span className="truncate text-base font-bold">{cat.name}</span>
                            {formatAgeBadge(cat).toLowerCase() !== cat.name.toLowerCase() && (
                              <span className="truncate text-[11px] font-semibold tracking-wide text-[#6A9A3D] uppercase">
                                {formatAgeBadge(cat)}
                              </span>
                            )}
                          </p>
                          <p
                            className={`mt-0.5 inline-flex items-center gap-1 text-[13px] ${
                              soldOut
                                ? "font-semibold text-[#B91C1C]"
                                : few
                                  ? "font-semibold text-[#B45309]"
                                  : "text-[#5C6B5F]"
                            }`}
                          >
                            <Users className="h-3.5 w-3.5" />
                            {soldOut ? "Agotado" : few ? `¡Quedan ${left}!` : `${left} lugares`}
                          </p>
                        </div>
                        <p className="text-lg font-bold">
                          {formatMoney(cat.price_mxn)}
                          <span className="ml-0.5 text-[11px] font-medium text-[#5C6B5F]">MXN</span>
                        </p>
                        {!soldOut && <ChevronRight className="h-5 w-5 shrink-0 text-[#B3D19F]" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-auto flex items-start gap-2 pt-3 text-[12px] leading-snug text-[#5C6B5F]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#81B64C]" />
              Tu boleto es un QR personal que presentas el día del torneo.
            </p>
          </section>
        )}

        {/* ----------------------------- 2. email ---------------------------- */}
        {step === "email" && (
          <section>
            <SelectedSummary cat={selectedCategory} onChange={() => setStep("category")} />
            <h2 className="mt-4 text-lg font-bold">¿A qué correo enviamos tu boleto?</h2>
            <p className="mt-0.5 text-sm text-[#5C6B5F]">Te mandamos un código para confirmarlo. Sin contraseñas.</p>
            <form id="email-form" onSubmit={(e) => void handleSendCode(e)} className="mt-3">
              <label htmlFor="buyer-email" className="sr-only">
                Correo
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#7F9384]" />
                <input
                  id="buyer-email"
                  name="buyer-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  required
                  autoFocus
                  defaultValue={otpEmail}
                  placeholder="tucorreo@ejemplo.com"
                  className={`${inputClass} pl-12`}
                />
              </div>
              <ErrorText message={otpError} />
              <PrivacyNote />
            </form>
          </section>
        )}

        {/* ------------------------------ 3. code ---------------------------- */}
        {step === "code" && (
          <section>
            <h2 className="text-lg font-bold">Revisa tu correo</h2>
            <p className="mt-0.5 text-sm leading-snug text-[#5C6B5F]">
              Lo enviamos a <strong className="text-[#1C2B1F]">{otpEmail}</strong>. Toca el enlace del
              correo o escribe aquí el código. Revisa spam si no llega.
            </p>
            <form
              id="code-form"
              onSubmit={(e) => {
                e.preventDefault();
                void verifyCode(formValue(e.currentTarget, "otp").replace(/\D/g, ""));
              }}
              className="mt-3"
            >
              <label htmlFor="otp" className="sr-only">
                Código de verificación
              </label>
              <input
                id="otp"
                name="otp"
                ref={otpInput}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="done"
                pattern="[0-9]*"
                maxLength={OTP_LENGTH}
                autoFocus
                onChange={(e) => {
                  const code = e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH);
                  if (e.target.value !== code) e.target.value = code;
                  if (code.length === OTP_LENGTH) void verifyCode(code);
                }}
                placeholder="••••••"
                aria-busy={otpLoading}
                className="h-16 w-full rounded-2xl border-2 border-[#DCE8D4] bg-white text-center font-mono text-3xl font-bold tracking-[0.5em] text-[#1C2B1F] outline-none focus:border-[#81B64C]"
              />
              <ErrorText message={otpError} />
            </form>
            <div className="mt-2 flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => {
                  setOtpError("");
                  setStep("email");
                }}
                className="min-h-11 font-semibold text-[#5C6B5F]"
              >
                Cambiar correo
              </button>
              <button
                type="button"
                disabled={resendIn > 0 || otpLoading}
                onClick={() => void sendCode(otpEmail)}
                className="min-h-11 font-semibold text-[#4F7F2A] disabled:text-[#7F9384]"
              >
                {resendIn > 0 ? `Reenviar en ${resendIn}s` : "Reenviar código"}
              </button>
            </div>
          </section>
        )}

        {/* ----------------------------- 4. details -------------------------- */}
        {step === "details" && selectedCategory && (
          <section>
            {/* Category + verified email in one compact card */}
            <div className="rounded-2xl border border-[#DCE8D4] bg-white">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                <p className="min-w-0 truncate text-[15px] font-bold">
                  {selectedCategory.name} · {formatMoney(selectedCategory.price_mxn)}
                </p>
                <button
                  type="button"
                  onClick={() => setStep("category")}
                  className="min-h-9 shrink-0 text-sm font-semibold text-[#4F7F2A]"
                >
                  Cambiar
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-[#EAF2E4] px-4 py-2">
                <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-[#245C28]">
                  <Check className="h-4 w-4 shrink-0" />
                  <span className="truncate">{authEmail}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleChangeEmail()}
                  aria-label="Usar otro correo"
                  className="inline-flex min-h-9 shrink-0 items-center gap-1 text-[13px] font-semibold text-[#5C6B5F]"
                >
                  <LogOut className="h-4 w-4" />
                  Otro
                </button>
              </div>
            </div>

            <form id="details-form" onSubmit={(e) => void handleRegister(e)} className="mt-3 space-y-2.5" noValidate>
              <Field id="player-name" label="Nombre completo del jugador">
                <input
                  id="player-name"
                  name="player-name"
                  type="text"
                  autoComplete="name"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  required
                  autoFocus
                  maxLength={120}
                  defaultValue={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className={inputClass}
                />
              </Field>

              <Field
                id="player-curp"
                label="CURP"
                aside={
                  curpCheck.ok && playerAge !== null
                    ? `${playerAge} años el día del torneo${wrongAge ? " · no entra en esta categoría" : ""}`
                    : curpComplete
                      ? "CURP no válida"
                      : undefined
                }
                asideTone={(curpComplete && !curpCheck.ok) || wrongAge ? "error" : "ok"}
                link={
                  !buyerCurp
                    ? { href: "https://www.gob.mx/curp/", label: "¿No la sabes? Consúltala" }
                    : undefined
                }
              >
                <input
                  id="player-curp"
                  name="player-curp"
                  type="text"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  maxLength={CURP_LENGTH}
                  placeholder="18 letras y números"
                  required
                  defaultValue={buyerCurp}
                  onChange={(e) => {
                    const value = normalizeCurp(e.target.value);
                    if (e.target.value !== value) e.target.value = value;
                    setBuyerCurp(value);
                  }}
                  aria-invalid={curpComplete && !curpCheck.ok}
                  className={`${inputClass} font-mono tracking-wider uppercase ${
                    curpComplete && !curpCheck.ok ? "border-[#DC2626]" : ""
                  }`}
                />
              </Field>

              <Field
                id="player-phone"
                label="Celular"
                aside={phoneComplete ? "✓" : undefined}
              >
                <input
                  id="player-phone"
                  name="player-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  enterKeyHint="done"
                  placeholder="10 dígitos"
                  required
                  defaultValue={buyerPhone}
                  onChange={(e) => {
                    const value = formatPhone(e.target.value);
                    if (e.target.value !== value) e.target.value = value;
                    setBuyerPhone(value);
                  }}
                  className={inputClass}
                />
              </Field>

              {!showOptional ? (
                <button
                  type="button"
                  onClick={() => setShowOptional(true)}
                  className="min-h-9 text-sm font-semibold text-[#4F7F2A]"
                >
                  + Ciudad y club (opcional)
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <Field id="player-city" label="Ciudad">
                    <input
                      id="player-city"
                      name="player-city"
                      type="text"
                      autoComplete="address-level2"
                      autoCapitalize="words"
                      enterKeyHint="next"
                      maxLength={80}
                      defaultValue={buyerCity}
                      onChange={(e) => setBuyerCity(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field id="player-club" label="Club">
                    <input
                      id="player-club"
                      name="player-club"
                      type="text"
                      autoCapitalize="words"
                      enterKeyHint="done"
                      maxLength={80}
                      defaultValue={buyerClub}
                      onChange={(e) => setBuyerClub(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                </div>
              )}

              <ErrorText message={registerError} />
              <PrivacyNote />
            </form>
          </section>
        )}

        {/* ------------------------------ ticket ----------------------------- */}
        {step === "ticket" && activeTicket && (
          <section className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl bg-[#1F4A24] text-white shadow-xl">
              <div className="shrink-0 px-5 pt-4 pb-3 text-center">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-[#81B64C]/20 px-3 py-1 text-[11px] font-bold tracking-wide text-[#A8D97C] uppercase">
                  {unpaidTicket ? <Clock className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                  {unpaidTicket
                    ? "Falta pagar"
                    : !isActiveRegistration(activeTicket)
                    ? activeTicket.payment_status === "Reembolsado"
                      ? "Boleto reembolsado"
                      : "Boleto cancelado"
                    : ticketIsExisting
                      ? "Ya tienes tu boleto"
                      : "Boleto confirmado"}
                </p>
                {!isActiveRegistration(activeTicket) && (
                  <p role="status" className="mt-1.5 text-[13px] leading-snug font-semibold text-[#E7C77A]">
                    Este boleto ya no es válido para entrar. Si es un error, habla con el organizador.
                  </p>
                )}
                {ticketIsExisting && !unpaidTicket && isActiveRegistration(activeTicket) && (
                  <p role="status" className="mt-1.5 text-[12px] leading-snug text-[#E7C77A]">
                    Solo hay un boleto por correo en cada torneo. Este es el tuyo.
                  </p>
                )}
                <h2 className="mt-2 truncate text-xl font-bold">{activeTicket.full_name}</h2>
                <p className="mt-0.5 truncate text-[13px] text-[#C6DDB8]">
                  {categoryName(activeTicket.category_id)} · {formatShortDate(tournament.date)}
                </p>
              </div>
              <div className="relative mx-5 shrink-0 border-t border-dashed border-white/20">
                <span className="absolute -top-3 -left-8 h-6 w-6 rounded-full bg-[#F3F8EF]" />
                <span className="absolute -top-3 -right-8 h-6 w-6 rounded-full bg-[#F3F8EF]" />
              </div>
              {unpaidTicket ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-6 py-5 text-center" aria-live="polite">
                  <p className="text-4xl font-extrabold tracking-tight">
                    {formatMoney(Number(unpaidTicket.payment_amount ?? 0))}
                    <span className="ml-1 text-sm font-medium text-[#C6DDB8]">MXN</span>
                  </p>
                  <p className="mt-3 text-[15px] leading-relaxed text-[#DCE8D4]">
                    {checkingPayment
                      ? "Confirmando tu pago…"
                      : unpaidTicket.hold_expires_at
                        ? `Tu lugar está apartado hasta las ${new Date(unpaidTicket.hold_expires_at).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })} Tu QR aparece aquí al pagar.`
                        : "Tu QR aparece aquí al pagar."}
                  </p>
                  {payMessage && !checkingPayment && (
                    <p role="alert" className="mt-3 text-[14px] leading-snug font-semibold text-[#E7C77A]">{payMessage}</p>
                  )}
                  {!checkingPayment && (
                    <button
                      type="button"
                      onClick={() => void confirmPayment(unpaidTicket, 1, () => false)}
                      className="mt-4 min-h-10 text-[14px] font-semibold text-[#A8C98A] underline underline-offset-2"
                    >
                      Ya pagué, revisar
                    </button>
                  )}
                </div>
              ) : (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-5 py-3">
                {/* QR shrinks with the available height so the ticket always fits */}
                <div className="aspect-square h-full max-h-[260px] min-h-[140px] max-w-full rounded-2xl bg-white p-2.5">
                  {ticketQrUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={ticketQrUrl} alt="Código QR de tu boleto" className="h-full w-full" />
                  ) : (
                    <div className="h-full w-full rounded-xl bg-[#EAF2E4]" />
                  )}
                </div>
                <p className="mt-2.5 shrink-0 font-mono text-base font-bold tracking-widest">
                  {formatTicketCode(activeTicket.ticket_code)}
                </p>
              </div>
              )}
              <p className="shrink-0 px-5 pb-4 text-center text-[12px] leading-snug text-[#C6DDB8]">
                {unpaidTicket ? "Para volver a este boleto entra con" : "Muéstralo en la entrada. Para verlo de nuevo entra con"}{" "}
                <span className="text-white">{activeTicket.email}</span>.{" "}
                <button
                  type="button"
                  onClick={() => void handleChangeEmail()}
                  className="font-semibold text-[#A8C98A] underline underline-offset-2"
                >
                  Usar otro correo
                </button>
              </p>
            </div>
          </section>
        )}

      </main>

      {/* --------------------------- bottom action --------------------------- */}
      <BottomBar>
        {step === "email" && (
          <PrimaryButton form="email-form" disabled={otpLoading || !authReady}>
            {otpLoading ? "Enviando…" : "Enviarme el código"}
          </PrimaryButton>
        )}
        {step === "code" && (
          <PrimaryButton form="code-form" disabled={otpLoading}>
            {otpLoading ? "Verificando…" : "Confirmar código"}
          </PrimaryButton>
        )}
        {step === "details" && selectedCategory && (
          <PrimaryButton form="details-form" disabled={registerLoading || spotsLeft(selectedCategory) <= 0}>
            <Ticket className="h-5 w-5 text-[#81B64C]" />
            {registerLoading
              ? "Generando boleto…"
              : `${tournament.online_payment && selectedCategory.price_mxn > 0 ? "Pagar" : "Comprar"} · ${formatMoney(selectedCategory.price_mxn)} MXN`}
          </PrimaryButton>
        )}
        {step === "ticket" && unpaidTicket && (
          <button
            type="button"
            onClick={() => void goToPayment(unpaidTicket)}
            disabled={payLoading || checkingPayment}
            aria-busy={payLoading}
            className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#81B64C] px-5 text-base font-bold text-[#14210C] active:bg-[#6A9A3D] disabled:opacity-60"
          >
            <CreditCard className="h-5 w-5" />
            {payLoading ? "Abriendo Mercado Pago…" : "Pagar con Mercado Pago"}
          </button>
        )}
        {step === "ticket" && activeTicket && !unpaidTicket && (
          <>
            {saveError && (
              <p role="alert" className="mb-2 text-center text-[13px] font-medium text-[#B91C1C]">
                {saveError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void saveTicketImage()}
              disabled={savingTicket}
              aria-busy={savingTicket}
              className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#81B64C] px-5 text-base font-bold text-[#14210C] active:bg-[#6A9A3D] disabled:opacity-60"
            >
              <Download className="h-5 w-5" />
              {savingTicket ? "Preparando imagen…" : "Guardar boleto en mi celular"}
            </button>
          </>
        )}
      </BottomBar>

      {/* ------------------------ details & rules sheet ----------------------- */}
      {detailsOpen && (
        <div
          className="fixed inset-0 z-30 flex items-end bg-black/50"
          onClick={() => setDetailsOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="info-title"
            onClick={(e) => e.stopPropagation()}
            className="mx-auto max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pt-5 pb-[max(env(safe-area-inset-bottom),20px)]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="info-title" className="text-lg font-bold">
                Detalles y reglas
              </h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Cerrar"
                className="grid h-10 w-10 place-items-center rounded-full bg-[#F3F8EF]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6A9A3D]" />
                <dd>{tournament.venue || tournament.modality}</dd>
              </div>
              <div className="flex gap-2">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#6A9A3D]" />
                <dd>{formatShortDate(tournament.date)}</dd>
              </div>
            </dl>
            {tournament.description && (
              <p className="mt-4 text-sm leading-relaxed text-[#3A7240]">{tournament.description}</p>
            )}
            {tournament.rules && (
              <>
                <h3 className="mt-4 text-sm font-bold">Reglas</h3>
                <p className="mt-1 text-sm leading-relaxed text-[#3A7240]">{tournament.rules}</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Pieces                                                                     */
/* ------------------------------------------------------------------------- */

const inputClass =
  "h-13 w-full rounded-2xl border border-[#DCE8D4] bg-white px-4 text-base text-[#1C2B1F] outline-none transition placeholder:text-[#B3D19F] focus:border-[#81B64C] focus:ring-4 focus:ring-[#81B64C]/15";

function BrandMark() {
  return (
    <div className="flex items-center gap-2">
      <div className="grid h-8 w-8 place-items-center rounded-xl bg-[#81B64C] text-[#14210C]" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 20h14v-1.5H5V20zm2.2-3h9.6l.7-1.4-2.1-1.2.8-2.4H16l-1.2-4.2L16.2 6.2 14.6 4l-1.1 1.6L12 4.2 10.5 5.6 9.4 4 7.8 6.2 9.2 7.8 8 12H7.8l.8 2.4-2.1 1.2.7 1.4z" />
        </svg>
      </div>
      <p className="text-sm font-bold tracking-tight text-white">AjedrezCtrl</p>
    </div>
  );
}

function PrivacyNote() {
  return (
    <p className="pt-2 text-[12px] leading-snug text-[#5C6B5F]">
      Consulta cómo usamos tus datos en el{" "}
      <Link
        href="/privacidad/"
        target="_blank"
        className="font-semibold text-[#4F7F2A] underline underline-offset-2"
      >
        aviso de privacidad
      </Link>
      .
    </p>
  );
}

function SelectedSummary({ cat, onChange }: { cat: TournamentCategory | null; onChange: () => void }) {
  if (!cat) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#DCE8D4] bg-white px-4 py-3">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold tracking-wide text-[#6A9A3D] uppercase">Tu categoría</p>
        <p className="truncate text-base font-bold">
          {cat.name} · {formatMoney(cat.price_mxn)}
        </p>
      </div>
      <button type="button" onClick={onChange} className="min-h-10 shrink-0 text-sm font-semibold text-[#4F7F2A]">
        Cambiar
      </button>
    </div>
  );
}

function Field({
  id,
  label,
  aside,
  asideTone = "ok",
  link,
  children,
}: {
  id: string;
  label: string;
  aside?: string;
  asideTone?: "ok" | "error";
  link?: { href: string; label: string };
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-[#2D6332]">
          {label}
        </label>
        {aside ? (
          <span
            role={asideTone === "error" ? "alert" : undefined}
            className={`truncate text-[12px] font-medium ${
              asideTone === "error" ? "text-[#B91C1C]" : "text-[#4F7F2A]"
            }`}
          >
            {aside}
          </span>
        ) : link ? (
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="truncate text-[12px] font-medium text-[#4F7F2A] underline underline-offset-2"
          >
            {link.label}
          </a>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function ErrorText({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mt-3 rounded-xl border border-[#DC2626]/25 bg-[#FEE2E2] px-3.5 py-2.5 text-sm font-medium text-[#B91C1C]"
    >
      {message}
    </p>
  );
}

function BottomBar({ children }: { children: ReactNode }) {
  const hasContent = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
  if (!hasContent) return null;
  return (
    <div className="shrink-0 border-t border-[#DCE8D4] bg-[#F3F8EF]">
      <div className="mx-auto max-w-md px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">{children}</div>
    </div>
  );
}

function PrimaryButton({
  form,
  disabled,
  children,
}: {
  form: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      form={form}
      disabled={disabled}
      className="inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1C2B1F] px-5 text-base font-bold text-white transition active:bg-[#275A2C] disabled:cursor-not-allowed disabled:opacity-45"
    >
      {children}
    </button>
  );
}
