"use client";

import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  CreditCard,
  LogOut,
  Mail,
  MapPin,
  ScrollText,
  Ticket,
  Trophy,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type SubmitEvent,
} from "react";
import { flushSync } from "react-dom";
import { OFFLINE, isOffline } from "@/core/lib/errors";
import { formValue } from "@/core/lib/form";
import { ageFitsCategory, isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { formatTicketCode, ticketQrPayload } from "@/features/qr-checkin/lib/qr-validation";
import { checkPayment, needsOnlinePayment, payRegistration } from "@/features/payments/mercado-pago";
import { King, Knight } from "@/shared/components/ui/chess-pieces";
import { FinalTicket, Promotion, ReturnWait } from "@/features/tournaments/components/final-ticket";
import {
  BottomBar,
  CodeCells,
  DraftTicket,
  ErrorText,
  Field,
  PrimaryButton,
  PrivacyNote,
  formatMoney,
  formatPrice,
  spotsLeft,
} from "@/features/tournaments/components/purchase-ui";
import { BrandMark, CategoryTicket, PawnTrack, ageLabel, display, inputClass, linkClass, order } from "@/shared/components/ui/brand";
import { primeSound, soundReady, stopSound } from "@/features/tournaments/lib/crowning-sound";
import { renderTicketImage } from "@/features/tournaments/lib/ticket-image";
import {
  createRegistration,
  getMyTickets,
  getTournamentBySlug,
} from "@/features/tournaments/services/tournaments-store";
import {
  createBuyerClient,
  enterWithoutCode,
  sendBuyerEmailCode,
  signOutBuyer,
  verifyBuyerEmailCode,
} from "@/core/supabase/buyer-client";
import {
  CURP_LENGTH,
  checkCurp,
  checkNameMatchesCurp,
  curpFitsCategory,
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

/** Cambia de pantalla con el boleto en movimiento, donde el navegador lo permite. */
function withTransition(update: () => void) {
  if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(update));
  transition.ready.catch(() => {}); // pestaña oculta o transición interrumpida: el cambio ya se hizo
  transition.finished.catch(() => {});
}

const WOMEN_ONLY = "Esta categoría es femenil. Elige otra o habla con el organizador.";

const NAME_ERRORS = {
  mismatch: "El nombre no coincide con la CURP. Escríbelo completo, como aparece en ella.",
  missing_surname: "Falta el segundo apellido, como aparece en la CURP.",
};

/** El boleto que cuenta para el límite de uno por correo: uno devuelto deja comprar otra vez. */
const currentTicket = (tickets: Registration[]) => tickets.find((t) => t.payment_status !== "Reembolsado");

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

/* ------------------------------------------------------------------------- */
/* Component                                                                  */
/* ------------------------------------------------------------------------- */

export function TournamentPublicView({ slug }: { slug: string }) {
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("category");
  const go = useCallback((next: Step) => withTransition(() => setStep(next)), []);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [step]);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [selectedCategory, setSelectedCategory] = useState<TournamentCategory | null>(null);

  // Passwordless access: the verified email is the buyer's account.
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [otpEmail, setOtpEmail] = useState("");
  const otpInput = useRef<HTMLInputElement>(null);
  const [otpCode, setOtpCode] = useState("");
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [resendIn, setResendIn] = useState(0);

  // Player data
  const [buyerName, setBuyerName] = useState("");
  const [editingName, setEditingName] = useState(false);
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
  /** No se pudo buscar el boleto o cambiar de correo. */
  const [accountError, setAccountError] = useState("");
  // Pago en línea
  const [returning] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("pago")
  );
  /** Solo decide qué se muestra mientras se confirma; el pago lo valida el servidor. */
  const [returnApproved] = useState(() => returning && new URLSearchParams(window.location.search).get("status") === "approved");
  const [ticketsChecked, setTicketsChecked] = useState(false);
  const [returnDone, setReturnDone] = useState(false);
  /** Coronación del boleto recién obtenido; al saltarla, el QR ya sale descubierto. */
  const [promotion, setPromotion] = useState<"off" | "checking" | "ready" | "playing" | "done">("off");
  const celebrate = useCallback(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPromotion("checking");
      void soundReady().then((ready) => setPromotion((p) => (p === "checking" ? (ready ? "playing" : "ready") : p)));
    }
    // Al recargar, el boleto ya no se celebra otra vez.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("pago")) return;
    window.history.replaceState(null, "", `${url.pathname}?t=${encodeURIComponent(url.searchParams.get("t") ?? "")}`);
  }, []);
  const endPromotion = useCallback(() => setPromotion("done"), []);
  const [payLoading, setPayLoading] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [payMessage, setPayMessage] = useState("");

  /* ---------------------------- data loading ----------------------------- */

  useEffect(() => {
    let cancelled = false;
    void getTournamentBySlug(slug, buyerDb).then((result) => {
      if (cancelled) return;
      setError(result.error);
      setTournament(result.data);
      setLoading(false);
    });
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
  const returnHandled = useRef(false);
  useEffect(() => {
    if (!authEmail || !tournamentId) return;
    let cancelled = false;
    void getMyTickets(tournamentId, buyerDb).then((result) => {
      if (cancelled) return;
      const tickets = result.data ?? [];
      setMyTickets(tickets);
      setTicketsChecked(true);
      setAccountError(result.error ?? "");
      // De regreso del pago también interesa uno que se devolvió.
      const existing = currentTicket(tickets) ?? (returning ? tickets[0] : undefined);
      if (existing) {
        // Already bought for this tournament: a purchase in progress shows that ticket instead.
        // (activeTicket is only rendered on the ticket step, so setting it here is harmless.)
        setActiveTicket(existing);
        // De regreso del pago, el aviso de Mercado Pago suele llegar antes que el comprador.
        const justPaid = returning && !returnHandled.current && existing.payment_status === "Pagado" && isActiveRegistration(existing);
        if (returning) returnHandled.current = true;
        setTicketIsExisting(!justPaid);
        if (justPaid) celebrate();
        setStep((s) => (returning || s === "code" || s === "details" ? "ticket" : s));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authEmail, tournamentId, returning, celebrate]);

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
    void QRCode.toDataURL(ticketQrPayload(activeTicket), {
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
        if (data.status === "Pagado") celebrate();
        message = "";
        break;
      }
    }
    setPayMessage(message);
    setCheckingPayment(false);
    setReturnDone(true);
  }, [celebrate]);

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
  const closeAt = tournament ? new Date(tournament.registration_close_at) : null;
  const saleClosed = Boolean(closeAt && closeAt.getTime() < openedAt);
  const salePaused = Boolean(tournament?.sale_paused) && !saleClosed;
  const myTicket = currentTicket(myTickets);
  const categoryName = (id: number) => categories.find((c) => c.id === id)?.name ?? "Categoría";

  const showExistingTicket = (t: Registration) => {
    setActiveTicket(t);
    setTicketIsExisting(true);
    setPromotion("off");
    go("ticket");
  };

  /** Fetches the buyer's ticket for this tournament; shows it and returns true if there is one. */
  const showTicketIfAlreadyBought = async () => {
    if (!tournament) return false;
    const { data } = await getMyTickets(tournament.id, buyerDb);
    const existing = currentTicket(data ?? []);
    if (!existing) return false;
    setMyTickets(data ?? []);
    showExistingTicket(existing);
    return true;
  };

  const chooseCategory = (cat: TournamentCategory) => {
    // Antes de la transición, para que sea este boleto el que viaja al siguiente paso.
    flushSync(() => setSelectedCategory(cat));
    // Un boleto por correo. La categoría queda elegida por si sigue con otro correo.
    if (authEmail && myTicket) {
      showExistingTicket(myTicket);
      return;
    }
    setRegisterError("");
    // Returning buyers: reuse contact details from their last ticket.
    const last = myTickets[0];
    if (last) {
      if (!buyerPhone && last.phone) setBuyerPhone(formatPhone(last.phone));
      if (!buyerCity && last.city) setBuyerCity(last.city);
      if (!buyerClub && last.club) setBuyerClub(last.club);
    }
    go(authEmail ? "details" : "email");
  };

  const clearCode = () => {
    if (otpInput.current) otpInput.current.value = "";
    setOtpCode("");
  };

  const sendCode = async (email: string) => {
    setOtpLoading(true);
    setOtpError("");
    const { error: err } = await sendBuyerEmailCode(email, window.location.href.split("#")[0]);
    setOtpLoading(false);
    if (err) {
      setOtpError(
        isOffline(err)
          ? OFFLINE
          : err.status === 429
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
    if (await sendCode(email)) go("code");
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
      setOtpError(isOffline(err) ? OFFLINE : "Código incorrecto o vencido. Revísalo o pide uno nuevo.");
      return;
    }
    await continueVerified();
  };

  const continueVerified = async () => {
    const alreadyBought = await showTicketIfAlreadyBought();
    setOtpLoading(false);
    if (!alreadyBought) go(selectedCategory ? "details" : "category");
  };

  const handleSkipCode = async (form: HTMLFormElement | null) => {
    if (!form?.reportValidity()) return;
    const email = formValue(form, "buyer-email").trim();
    setOtpEmail(email);
    setOtpLoading(true);
    setOtpError("");
    const message = await enterWithoutCode(email);
    if (message) {
      setOtpLoading(false);
      setOtpError(message);
      return;
    }
    await continueVerified();
  };

  /** Cierra la sesión del correo actual y sigue con otro, en la categoría que ya había elegido. */
  const handleChangeEmail = async () => {
    const { error: err } = await signOutBuyer();
    if (err) {
      setAccountError(isOffline(err) ? OFFLINE : "No pudimos cerrar tu sesión. Inténtalo otra vez.");
      return;
    }
    stopSound();
    setPromotion("off");
    setMyTickets([]);
    setActiveTicket(null);
    setOtpEmail("");
    setOtpError("");
    setPayMessage("");
    setSaveError("");
    setAccountError("");
    go(selectedCategory ? "email" : "category");
  };

  const curpCheck = checkCurp(buyerCurp);
  const curpComplete = buyerCurp.length === CURP_LENGTH;
  const playerAge = curpCheck.ok && tournament ? ageOn(curpCheck.birthDate, tournament.date) : null;
  // Con la CURP completa se compara el nombre, pero no a media palabra.
  const nameCheck = curpCheck.ok && buyerName.trim() && !editingName ? checkNameMatchesCurp(buyerName, curpCheck.curp) : null;
  const phoneComplete = phoneDigits(buyerPhone).length > 0 && isValidPhone(buyerPhone);

  const wrongAge =
    playerAge !== null && selectedCategory !== null && !ageFitsCategory(playerAge, selectedCategory);
  const womenOnly = curpCheck.ok && selectedCategory !== null && !curpFitsCategory(curpCheck.curp, selectedCategory);
  const curpError = (curpComplete && !curpCheck.ok) || wrongAge || womenOnly;

  const handleRegister = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!tournament || !selectedCategory) return;
    primeSound(); // Este toque es el que permite que la coronación suene.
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
    const nameMatch = checkNameMatchesCurp(name, curp.curp);
    if (nameMatch !== "match") {
      // El aviso sale junto al nombre: se muestra y se lleva a la vista.
      setBuyerCurp(curp.curp);
      setEditingName(false);
      setRegisterError("");
      document.getElementById("player-name")?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (!curpFitsCategory(curp.curp, selectedCategory)) {
      setRegisterError(WOMEN_ONLY);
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
          curp: curp.curp,
          date_of_birth: curp.birthDate,
          phone,
          city: city || undefined,
          club: club || undefined,
        },
        buyerDb
      );
      if (result.error || !result.data) {
        if (result.alreadyHasTicket && (await showTicketIfAlreadyBought())) return;
        setRegisterError(result.error ?? "");
        return;
      }
      const created = result.data;
      setMyTickets((prev) => [created, ...prev.filter((t) => t.id !== created.id)]);
      setActiveTicket(created);
      setTicketIsExisting(false);
      setBuyerName("");
      setBuyerCurp("");
      const mustPay = needsOnlinePayment(created, tournament);
      if (!mustPay) celebrate();
      go("ticket");
      void refreshTournament();
      if (mustPay) await goToPayment(created);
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
        qrPayload: ticketQrPayload(activeTicket),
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
    if (step === "email" || step === "details" || step === "ticket") go("category");
    else if (step === "code") go("email");
  };

  // El boleto a pantalla completa no tiene botón de volver: lo cierra el "atrás" del navegador.
  const finalTicket =
    step === "ticket" && tournament && activeTicket && !unpaidTicket && isActiveRegistration(activeTicket) ? activeTicket : null;
  const finalOpen = finalTicket !== null;
  useEffect(() => {
    if (!finalOpen) return;
    if (!window.history.state?.boleto) window.history.pushState({ ...window.history.state, boleto: true }, "");
    const onBack = () => {
      stopSound();
      go("category");
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, [finalOpen, go]);

  /* ------------------------------- render -------------------------------- */

  const returnResolved = error !== null || (authReady && !authEmail) || ticketsChecked;
  if (returning && !returnDone && (!returnResolved || (returnApproved && unpaidTicket))) return <ReturnWait />;

  if (finalTicket && tournament) {
    const atDoor = finalTicket.payment_status === "Pendiente" ? Number(finalTicket.payment_amount ?? 0) : 0;
    const held = promotion === "checking" || promotion === "ready";
    return (
      <div className={held ? "promo-hold" : undefined}>
        <FinalTicket
          badge={ticketIsExisting ? "Ya tienes tu boleto" : "Boleto confirmado"}
          tournament={tournament.name}
          player={finalTicket.full_name}
          category={categoryName(finalTicket.category_id)}
          date={formatShortDate(tournament.date)}
          code={formatTicketCode(finalTicket.ticket_code)}
          qrUrl={ticketQrUrl}
          doorPayment={atDoor > 0 ? `Pagas ${formatMoney(atDoor)} en la entrada` : null}
          covered={promotion !== "off"}
          saving={savingTicket}
          error={saveError || accountError}
          onSave={() => void saveTicketImage()}
          onOtherEmail={ticketIsExisting ? handleChangeEmail : undefined}
        />
        {promotion !== "off" && promotion !== "done" && (
          <Promotion
            stage={promotion}
            onStart={() => setPromotion("playing")}
            onDone={endPromotion}
            onSkip={() => setPromotion("off")}
          />
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh flex-col bg-[#F3F8EF] lg:flex-row" aria-busy="true" aria-label="Cargando torneo">
        <div className="rounded-b-[40px] bg-[#1F4A24] px-5 pt-5 pb-8 lg:w-[42%] lg:rounded-r-[56px] lg:rounded-bl-none lg:p-12">
          <div className="waiting mx-auto max-w-md space-y-3 lg:mx-0">
            <div className="h-9 w-36 rounded-full bg-white/10" />
            <div className="mt-8 h-9 w-4/5 rounded-full bg-white/10" />
            <div className="h-5 w-3/5 rounded-full bg-white/10" />
            <div className="h-5 w-2/5 rounded-full bg-white/10" />
          </div>
        </div>
        <div className="mx-auto w-full max-w-md flex-1 space-y-3 px-4 py-8 lg:self-center">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer h-[84px] rounded-[26px]" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !tournament) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#1F4A24] px-6">
        <div className="w-full max-w-sm text-center text-white">
          <King className="king-falls mx-auto h-24 w-24 text-[#81B64C]" />
          <h1 className={`${display} mt-8 text-3xl leading-tight font-extrabold text-balance`}>
            {error ? "No pudimos abrir el torneo" : "Este enlace no está disponible"}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-[#C6DDB8]">
            {error ?? "El torneo no existe, ya terminó o todavía no está publicado. Pide al organizador el enlace correcto."}
          </p>
          {error && (
            <div className="mt-6">
              <PrimaryButton onClick={() => window.location.reload()}>Reintentar</PrimaryButton>
            </div>
          )}
        </div>
      </div>
    );
  }

  const prize = Number(tournament.prize_mxn);
  const flowSteps = authEmail ? ["Categoría", "Datos", "Boleto"] : ["Categoría", "Correo", "Datos", "Boleto"];
  const flowIndex =
    step === "category" ? 0 : step === "email" || step === "code" ? 1 : step === "details" ? flowSteps.length - 2 : flowSteps.length - 1;
  const hasInfo = Boolean(tournament.rules);

  return (
    // En celular todo se desplaza junto; en computadora la portada queda fija a la izquierda.
    <div
      ref={scroller}
      className="flex h-dvh flex-col overflow-x-hidden overflow-y-auto bg-[#F3F8EF] [scrollbar-width:none] text-[#1C2B1F] lg:flex-row lg:overflow-hidden"
    >
      {/* ------------------------------ portada ------------------------------ */}
      <header
        className={`relative shrink-0 overflow-hidden rounded-b-[40px] bg-[#1F4A24] text-white lg:flex lg:w-[42%] lg:rounded-r-[56px] lg:rounded-bl-none ${
          step === "category" ? "" : "hidden"
        }`}
      >
        <Knight className="knight-move pointer-events-none absolute -right-8 -bottom-9 h-[272px] w-[229px] text-[#2B6131] lg:-right-14 lg:-bottom-24 lg:h-[470px] lg:w-[395px]" />
        <div className="relative mx-auto flex w-full max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),16px)] pb-7 lg:mx-0 lg:max-w-none lg:px-12 lg:py-10">
          <div className="flex h-10 items-center justify-between gap-3">
            <BrandMark />
            {authEmail && myTicket && step !== "ticket" && (
              <button
                type="button"
                onClick={() => showExistingTicket(myTicket)}
                className="pop inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-sm font-bold text-[#1F4A24] active:scale-95"
              >
                <Ticket className="h-4 w-4" />
                Mi boleto
              </button>
            )}
          </div>

          <div className="lg:my-auto">
            <h1
              className={`${display} rise mt-5 max-w-[14ch] text-[34px] leading-[1.05] font-extrabold text-balance break-words lg:max-w-[16ch] lg:text-[56px]`}
            >
              {tournament.name}
            </h1>
            <ul className="rise mt-4 space-y-1.5 text-[15px] text-[#DCE8D4] lg:mt-6 lg:space-y-2.5 lg:text-lg" style={order(2)}>
              <li className="flex items-center gap-2.5">
                <Calendar className="h-[18px] w-[18px] shrink-0 text-[#A8D97C]" />
                {formatShortDate(tournament.date)}
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#A8D97C]" />
                <span className="line-clamp-2 max-w-[26ch]">{tournament.venue || tournament.modality}</span>
              </li>
              <li className="flex items-center gap-2.5">
                <Clock className="h-[18px] w-[18px] shrink-0 text-[#A8D97C]" />
                {tournament.time_control}, {tournament.rounds} rondas
              </li>
            </ul>
            {(prize > 0 || hasInfo) && (
              <div className="rise mt-5 flex flex-wrap items-center gap-2.5" style={order(4)}>
                {prize > 0 && (
                  <span
                    className={`${display} inline-flex h-10 items-center gap-2 rounded-full bg-[#81B64C] px-4 text-base font-bold whitespace-nowrap text-[#14210C]`}
                  >
                    <Trophy className="h-[18px] w-[18px]" />
                    {formatMoney(prize)} en premios
                  </span>
                )}
                {hasInfo && (
                  <button
                    type="button"
                    onClick={() => setDetailsOpen(true)}
                    aria-label="Ver reglas"
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#1F4A24] px-4 text-sm font-bold text-[#DCE8D4] ring-2 ring-[#4C8050] transition hover:bg-[#2F6A35] active:scale-95"
                  >
                    <ScrollText className="h-4 w-4" />
                    Reglas
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex min-w-0 flex-1 flex-col lg:h-full lg:overflow-y-auto">
        {step !== "category" && (
          <div className="shrink-0 bg-[#1F4A24] text-white max-lg:rounded-b-[28px] lg:bg-transparent lg:text-[#1F4A24]">
            <div className="mx-auto flex max-w-md items-center px-3 pt-[max(env(safe-area-inset-top),8px)] pb-2 lg:px-4 lg:pt-6">
              <button
                type="button"
                onClick={goBack}
                className="inline-flex h-11 min-w-0 cursor-pointer items-center gap-2 rounded-full pr-4 pl-2.5 transition hover:bg-[#81B64C]/20 active:scale-95"
              >
                <ArrowLeft className="h-5 w-5 shrink-0" />
                <span className="truncate text-[15px] font-bold lg:hidden">{tournament.name}</span>
                <span className="hidden text-[15px] font-bold lg:inline">Volver</span>
              </button>
            </div>
          </div>
        )}

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-4 pb-2 lg:pt-6">
          {(step !== "ticket" || !ticketIsExisting) && (
            <PawnTrack steps={flowSteps} current={flowIndex} />
          )}

          <ErrorText message={accountError} />

          {/* --------------------------- 1. categoría --------------------------- */}
          {step === "category" && (
            <section aria-labelledby="cat-title" className="mt-5 pb-8">
              <h2 id="cat-title" className={`${display} text-2xl font-extrabold`}>
                ¿En qué categoría juegas?
              </h2>

              {authEmail && myTicket && (
                <p className="mt-2 text-sm leading-relaxed text-[#4A5A4D]">
                  Ya tienes boleto con <span className="font-semibold break-all text-[#1C2B1F]">{authEmail}</span>.{" "}
                  <button type="button" onClick={() => void handleChangeEmail()} className={`cursor-pointer ${linkClass}`}>
                    Usar otro correo
                  </button>
                </p>
              )}

              {saleClosed && closeAt && (
                <p role="status" className="mt-3 rounded-[20px] bg-[#FEF3C7] px-4 py-3 text-sm font-semibold text-[#92400E]">
                  La venta de boletos cerró el{" "}
                  {closeAt.toLocaleDateString("es-MX", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}.
                </p>
              )}
              {salePaused && (
                <p role="status" className="mt-3 rounded-[20px] bg-[#FEF3C7] px-4 py-3 text-sm font-semibold text-[#92400E]">
                  La venta está en pausa. Vuelve más tarde.
                </p>
              )}
              {categories.length === 0 ? (
                <p className="mt-3 rounded-[26px] border-2 border-dashed border-[#C9DABD] bg-white p-8 text-center text-[15px] text-[#5C6B5F]">
                  Todavía no hay categorías a la venta.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {categories.map((cat, i) => {
                    const left = spotsLeft(cat);
                    const soldOut = left <= 0;
                    const few = !soldOut && left <= 5;
                    const off = soldOut || saleClosed || salePaused;
                    return (
                      <li key={cat.id} className="rise" style={order(i + 2)}>
                        <button
                          type="button"
                          disabled={off}
                          onClick={() => chooseCategory(cat)}
                          style={selectedCategory?.id === cat.id ? { viewTransitionName: "ticket" } : undefined}
                          className="ticket-shadow block w-full rounded-[26px] text-left transition duration-200 outline-offset-4 outline-[#2A6B2E] enabled:cursor-pointer enabled:hover:-translate-y-0.5 enabled:active:scale-[0.975] disabled:cursor-not-allowed"
                        >
                          <CategoryTicket
                            cat={cat}
                            muted={off}
                            stub={
                              <>
                                <span
                                  className={`${display} text-[22px] leading-none font-extrabold ${soldOut ? "line-through decoration-2" : ""}`}
                                >
                                  {formatPrice(cat.price_mxn)}
                                </span>
                                {cat.price_mxn > 0 && <span className="mt-1 text-[11px] font-semibold">MXN</span>}
                              </>
                            }
                          >
                            <span className={`${display} block text-[18px] leading-tight font-bold text-balance ${off ? "text-[#5C6B5F]" : ""}`}>
                              {cat.name}
                            </span>
                            <span className="mt-1 block text-[13px] leading-snug text-[#4A5A4D]">
                              {ageLabel(cat)}
                              <span className={`block ${soldOut ? "font-bold text-[#B91C1C]" : few ? "font-bold text-[#92400E]" : ""}`}>
                                {soldOut ? "Agotado" : left === 1 ? "¡Queda 1!" : few ? `¡Quedan ${left}!` : `${left} lugares`}
                              </span>
                            </span>
                          </CategoryTicket>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* ----------------------------- 2. correo ---------------------------- */}
          {step === "email" && (
            <section className="mt-4">
              <DraftTicket
                cat={selectedCategory}
                lines={[formatShortDate(tournament.date).split(" · ")[0]]}
                onChange={() => go("category")}
              />
              <h2 className={`${display} rise mt-6 text-2xl leading-tight font-extrabold text-balance`}>¿A qué correo enviamos tu boleto?</h2>
              <p className="rise mt-1.5 text-[15px] text-[#4A5A4D]" style={order(1)}>
                Te mandamos un código para confirmarlo. Sin contraseñas.
              </p>
              <form id="email-form" onSubmit={(e) => void handleSendCode(e)} onChange={() => setOtpError("")} className="rise mt-4" style={order(2)}>
                <label htmlFor="buyer-email" className="sr-only">
                  Correo
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-5 h-5 w-5 -translate-y-1/2 text-[#5C6B5F]" />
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
                    className={`${inputClass} pl-13`}
                  />
                </div>
                <ErrorText message={otpError} />
                {/* Comparado aquí mismo (no con IS_TEST_SITE) para que la compilación real lo elimine. */}
                {process.env.NEXT_PUBLIC_ENTORNO === "pruebas" && (
                  <button
                    type="button"
                    onClick={(e) => void handleSkipCode(e.currentTarget.form)}
                    disabled={otpLoading || !authReady}
                    className="mt-3 inline-flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-[#FEF3C7] px-5 text-[15px] font-bold text-[#92400E] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Entrar sin código (solo pruebas)
                  </button>
                )}
                <PrivacyNote />
              </form>
            </section>
          )}

          {/* ------------------------------ 3. código ---------------------------- */}
          {step === "code" && (
            <section className="mt-4">
              <DraftTicket cat={selectedCategory} lines={[otpEmail]} onChange={() => go("category")} />
              <h2 className={`${display} rise mt-6 text-2xl font-extrabold`}>Revisa tu correo</h2>
              <p className="rise mt-1.5 text-[15px] leading-snug text-[#4A5A4D]" style={order(1)}>
                Escribe el código que enviamos a <strong className="break-all text-[#1C2B1F]">{otpEmail}</strong> o toca el enlace
                del correo. Revisa spam si no llega.
              </p>
              <form
                id="code-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verifyCode(formValue(e.currentTarget, "otp").replace(/\D/g, ""));
                }}
                className="rise mt-5"
                style={order(2)}
              >
                <label htmlFor="otp" className="sr-only">
                  Código de verificación
                </label>
                <CodeCells value={otpCode} length={OTP_LENGTH} busy={otpLoading}>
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
                      setOtpCode(code);
                      setOtpError("");
                      if (code.length === OTP_LENGTH) void verifyCode(code);
                    }}
                    aria-busy={otpLoading}
                    className="absolute inset-0 h-full w-full cursor-text rounded-[20px] bg-transparent text-center text-base text-transparent caret-transparent outline-none selection:bg-transparent"
                  />
                </CodeCells>
                <ErrorText message={otpError} />
              </form>
              <div className="mt-2 flex items-center justify-between px-1 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setOtpError("");
                    go("email");
                  }}
                  className={`min-h-11 cursor-pointer ${linkClass}`}
                >
                  Cambiar correo
                </button>
                <button
                  type="button"
                  disabled={resendIn > 0 || otpLoading}
                  onClick={() => void sendCode(otpEmail)}
                  className={`min-h-11 cursor-pointer tabular-nums disabled:cursor-default disabled:text-[#5C6B5F] disabled:no-underline ${linkClass}`}
                >
                  {resendIn > 0 ? `Reenviar en ${resendIn}s` : "Reenviar código"}
                </button>
              </div>
            </section>
          )}

          {/* ----------------------------- 4. datos -------------------------- */}
          {step === "details" && selectedCategory && (
            <section className="mt-4">
              <DraftTicket
                cat={selectedCategory}
                lines={[buyerName.trim() || "Nombre del jugador"]}
                onChange={() => go("category")}
              />
              <p className="mt-2 flex items-center justify-between gap-3 px-1 text-[13px] text-[#2A6B2E]">
                <span className="flex min-w-0 items-center gap-1.5 font-medium">
                  <Check className="h-4 w-4 shrink-0" strokeWidth={3} />
                  <span className="truncate">{authEmail}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleChangeEmail()}
                  className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1 ${linkClass}`}
                >
                  <LogOut className="h-4 w-4" />
                  Usar otro
                </button>
              </p>

              <form id="details-form" onSubmit={(e) => void handleRegister(e)} onChange={() => setRegisterError("")} className="mt-3 space-y-3.5" noValidate>
                <div className="rise">
                  <Field
                    id="player-name"
                    label="Nombre completo del jugador"
                    aside={nameCheck && nameCheck !== "match" ? NAME_ERRORS[nameCheck] : undefined}
                    asideTone="error"
                    done={nameCheck === "match"}
                  >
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
                      placeholder="Nombre y dos apellidos"
                      defaultValue={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      onFocus={() => setEditingName(true)}
                      onBlur={() => setEditingName(false)}
                      aria-invalid={nameCheck !== null && nameCheck !== "match"}
                      aria-describedby="player-name-hint"
                      className={`${inputClass} ${nameCheck === "match" ? "pr-13" : ""} ${
                        nameCheck && nameCheck !== "match" ? "border-[#DC2626]!" : ""
                      }`}
                    />
                  </Field>
                </div>

                <div className="rise" style={order(1)}>
                  <Field
                    id="player-curp"
                    label="CURP"
                    aside={
                      womenOnly
                        ? WOMEN_ONLY
                        : curpCheck.ok && playerAge !== null
                          ? wrongAge
                            ? `Tendrá ${playerAge} años el día del torneo y no entra en esta categoría.`
                            : `${playerAge} años el día del torneo`
                          : curpComplete
                            ? "Esta CURP no es válida. Revísala letra por letra."
                            : undefined
                    }
                    asideTone={curpError ? "error" : "ok"}
                    done={curpCheck.ok && !curpError}
                    link={!buyerCurp ? { href: "https://www.gob.mx/curp/", label: "¿No la sabes? Consúltala" } : undefined}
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
                      aria-invalid={curpError}
                      aria-describedby="player-curp-hint"
                      className={`${inputClass} uppercase placeholder:normal-case ${buyerCurp ? "font-mono tracking-wide" : ""} ${
                        curpError ? "border-[#DC2626]!" : ""
                      }`}
                    />
                  </Field>
                </div>

                <div className="rise" style={order(2)}>
                  <Field id="player-phone" label="Celular" done={phoneComplete}>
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
                </div>

                {!showOptional ? (
                  <button type="button" onClick={() => setShowOptional(true)} className={`min-h-10 cursor-pointer px-1 text-sm ${linkClass}`}>
                    Agregar ciudad y club (opcional)
                  </button>
                ) : (
                  <div className="rise grid grid-cols-2 gap-2.5">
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

          {/* ---------------- boleto por pagar, cancelado o reembolsado --------------- */}
          {step === "ticket" && activeTicket && (
            <section className="mt-4 text-white" style={{ viewTransitionName: "ticket" }}>
              <div className="ticket-top rounded-t-[32px] bg-[#1F4A24] px-6 pt-5 pb-5 text-center">
                <p
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
                    unpaidTicket ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#FEE2E2] text-[#B91C1C]"
                  }`}
                >
                  {unpaidTicket ? <Clock className="h-4 w-4" /> : <X className="h-4 w-4" />}
                  {unpaidTicket
                    ? "Falta pagar"
                    : activeTicket.payment_status === "Reembolsado"
                      ? "Boleto reembolsado"
                      : "Boleto cancelado"}
                </p>
                <h2 className={`${display} mt-3 line-clamp-2 text-[26px] leading-tight font-extrabold text-balance`}>
                  {activeTicket.full_name}
                </h2>
                <p className="mt-1 text-sm leading-snug text-[#C6DDB8]">
                  {categoryName(activeTicket.category_id)}
                  <br />
                  {formatShortDate(tournament.date)}
                </p>
                {!unpaidTicket && (
                  <p role="status" className="mt-2 text-[13px] leading-snug font-semibold text-[#FEE2E2]">
                    Este boleto ya no es válido para entrar. Si es un error, habla con el organizador.
                  </p>
                )}
              </div>

              <div className="ticket-bottom relative rounded-b-[32px] bg-[#1F4A24] px-6 pt-6 pb-5 text-center">
                <span aria-hidden="true" className="absolute inset-x-5 top-0 border-t-2 border-dashed border-[#4C8050]" />
                {unpaidTicket ? (
                  <div className="py-4" aria-live="polite">
                    <p className={`${display} text-5xl font-extrabold`}>
                      {formatMoney(Number(unpaidTicket.payment_amount ?? 0))}
                      <span className="ml-1.5 text-base font-bold text-[#C6DDB8]">MXN</span>
                    </p>
                    <p className={`mt-4 text-[15px] leading-relaxed text-[#DCE8D4] ${checkingPayment ? "waiting" : ""}`}>
                      {checkingPayment
                        ? "Confirmando tu pago…"
                        : unpaidTicket.hold_expires_at
                          ? `Tu lugar está apartado hasta las ${new Date(unpaidTicket.hold_expires_at).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })} Tu QR aparece aquí al pagar.`
                          : "Tu QR aparece aquí al pagar."}
                    </p>
                    {payMessage && !checkingPayment && (
                      <p role="alert" className="mt-3 rounded-[20px] bg-[#FEF3C7] px-4 py-3 text-sm leading-snug font-semibold text-[#92400E]">
                        {payMessage}
                      </p>
                    )}
                    {!checkingPayment && (
                      <button
                        type="button"
                        onClick={() => void confirmPayment(unpaidTicket, 1, () => false)}
                        className="mt-3 min-h-11 cursor-pointer text-[15px] font-bold text-[#A8D97C] underline underline-offset-4"
                      >
                        Ya pagué, revisar
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="relative mx-auto aspect-square w-[min(66vw,31dvh,270px)] min-w-[170px] rounded-[28px] bg-white">
                      {ticketQrUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ticketQrUrl} alt="Código QR de tu boleto" className="absolute top-3 left-3 h-[calc(100%-24px)] w-[calc(100%-24px)] opacity-25" />
                      ) : (
                        <div className="absolute inset-3 rounded-[20px] bg-[#EAF2E4]" />
                      )}
                    </div>
                    <p className="mt-3 font-mono text-lg font-bold tracking-widest">{formatTicketCode(activeTicket.ticket_code)}</p>
                  </>
                )}
                <p className="mt-3 text-[13px] leading-snug text-[#C6DDB8]">
                  Para volver a este boleto entra con{" "}
                  <span className="font-semibold break-all text-white">{activeTicket.email}</span>.{" "}
                  <button
                    type="button"
                    onClick={() => void handleChangeEmail()}
                    className="cursor-pointer font-bold text-[#A8D97C] underline underline-offset-4"
                  >
                    Usar otro correo
                  </button>
                </p>
              </div>
            </section>
          )}
        </main>

        {/* --------------------------- acción principal --------------------------- */}
        <BottomBar>
          {step === "email" && (
            <PrimaryButton form="email-form" disabled={otpLoading || !authReady} busy={otpLoading}>
              {otpLoading ? "Enviando…" : "Enviarme el código"}
            </PrimaryButton>
          )}
          {step === "code" && (
            <PrimaryButton form="code-form" disabled={otpLoading} busy={otpLoading}>
              {otpLoading ? "Verificando…" : "Confirmar código"}
            </PrimaryButton>
          )}
          {step === "details" && selectedCategory && (
            <PrimaryButton form="details-form" disabled={registerLoading || spotsLeft(selectedCategory) <= 0} busy={registerLoading}>
              <Ticket className="h-5 w-5" />
              {registerLoading
                ? "Generando boleto…"
                : selectedCategory.price_mxn > 0
                  ? `${tournament.online_payment ? "Pagar" : "Comprar"} · ${formatMoney(selectedCategory.price_mxn)} MXN`
                  : "Obtener boleto gratis"}
            </PrimaryButton>
          )}
          {step === "ticket" && unpaidTicket && (
            <PrimaryButton onClick={() => void goToPayment(unpaidTicket)} disabled={payLoading || checkingPayment} busy={payLoading}>
              <CreditCard className="h-5 w-5" />
              {payLoading ? "Abriendo Mercado Pago…" : "Pagar con Mercado Pago"}
            </PrimaryButton>
          )}
        </BottomBar>
      </div>

      {/* ------------------------ detalles y reglas ----------------------- */}
      {detailsOpen && (
        <div
          className="fade-in fixed inset-0 z-30 flex items-end bg-[#14210C]/60 lg:items-center"
          onClick={() => setDetailsOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="info-title"
            onClick={(e) => e.stopPropagation()}
            className="sheet-up mx-auto max-h-[82dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[36px] bg-white px-6 pt-6 pb-[max(env(safe-area-inset-bottom),24px)] lg:rounded-b-[36px]"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="info-title" className={`${display} text-2xl font-extrabold`}>
                Reglas
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() => setDetailsOpen(false)}
                aria-label="Cerrar"
                className="grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-[#E6F2DE] text-[#1F4A24] transition active:scale-90"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-4 text-[15px] leading-relaxed whitespace-pre-line text-[#2F3D32]">{tournament.rules}</p>
          </div>
        </div>
      )}
    </div>
  );
}
