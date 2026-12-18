/**
 * Sonido de la coronación, sintetizado en el navegador (sin archivos de audio).
 *
 * Los navegadores no dejan sonar nada hasta que la persona toca la página, y al
 * volver de Mercado Pago todavía no lo ha hecho: por eso `soundReady` avisa si
 * hace falta pedir un toque antes de empezar.
 */

/** Igual que la duración de las animaciones `promo-*` de purchase.css. */
const SCENE = 3.8;
/** Igual que el retraso de `.uncover` en purchase.css. */
const UNCOVER = 3.65;
const UNCOVER_STEP = 0.045;
const TOTAL = 6.2;

let context: AudioContext | null = null;
let closing: number | undefined;

/** Deja el audio listo. Debe llamarse dentro de un toque o envío de formulario. */
export function primeSound() {
  try {
    context ??= new AudioContext();
    void context.resume().catch(() => {});
  } catch {
    context = null;
  }
}

/** `false` si el navegador exige un toque antes de sonar. Sin soporte de audio no hay nada que esperar. */
export async function soundReady(): Promise<boolean> {
  primeSound();
  if (!context) return true;
  const ctx = context;
  await Promise.race([ctx.resume().catch(() => {}), new Promise((resolve) => window.setTimeout(resolve, 300))]);
  return ctx.state === "running";
}

/** Reproduce la escena a la par de su animación; lo que ya pasó no suena. */
export async function playCrowning(animation: Animation) {
  const ctx = context;
  if (!ctx) return;
  try {
    await ctx.resume();
  } catch {
    return;
  }
  if (ctx !== context) return;
  const elapsed = Number(animation.currentTime ?? 0) / 1000;
  // Con audífonos inalámbricos el sonido sale tarde: se adelanta lo mismo.
  const latency = Math.min(ctx.outputLatency || 0, 0.3);
  scheduleCrowning(ctx, ctx.currentTime - elapsed - latency);
  window.clearTimeout(closing);
  closing = window.setTimeout(stopSound, (TOTAL - elapsed) * 1000);
}

export function stopSound() {
  window.clearTimeout(closing);
  void context?.close().catch(() => {});
  context = null;
}

function scheduleCrowning(ctx: BaseAudioContext, start: number) {
  const out = ctx.createDynamicsCompressor();
  const volume = ctx.createGain();
  volume.gain.value = 0.6;
  out.connect(volume).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const now = ctx.currentTime;
  /** Pasa un momento de la escena a la hora del audio; `null` si ya quedó atrás. */
  const when = (seconds: number) => (start + seconds < now - 0.02 ? null : Math.max(now, start + seconds));

  const tone = (seconds: number, from: number, to: number, glide: number, gain: number, length: number) => {
    const t = when(seconds);
    if (t === null) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + glide);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(env).connect(out);
    osc.start(t);
    osc.stop(t + length + 0.02);
  };

  /** Aire: ruido filtrado que sube o baja de tono. */
  const air = (seconds: number, length: number, from: number, to: number, gain: number, peak = 0.5) => {
    const t = when(seconds);
    if (t === null) return;
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = "bandpass";
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(gain, t + length * peak);
    env.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(filter).connect(env).connect(out);
    source.start(t);
    source.stop(t + length + 0.02);
  };

  /** Pieza de madera sobre el tablero. */
  const wood = (seconds: number, pitch: number, gain: number) => {
    tone(seconds, pitch * 1.7, pitch, 0.03, gain, 0.14);
    tone(seconds, pitch * 4.1, pitch * 3.6, 0.02, gain * 0.35, 0.05);
    air(seconds, 0.04, 2400, 1500, gain * 0.8, 0.1);
  };

  const bell = (seconds: number, pitch: number, gain: number, length: number) => {
    tone(seconds, pitch, pitch, 0.01, gain, length);
    tone(seconds, pitch * 2, pitch * 2, 0.01, gain * 0.35, length * 0.6);
    tone(seconds, pitch * 3.01, pitch * 3.01, 0.01, gain * 0.12, length * 0.35);
  };

  // Salta y cae en la última fila.
  air(SCENE * 0.09, 0.3, 500, 1300, 0.4);
  wood(SCENE * 0.205, 190, 0.9);
  // La cámara se acerca y el peón tiembla.
  air(SCENE * 0.24, 0.95, 250, 1500, 0.45, 0.85);
  [0.41, 0.44, 0.47].forEach((at, i) => wood(SCENE * at, 380 + i * 70, 0.3));
  // Se corona.
  tone(SCENE * 0.51, 150, 62, 0.16, 0.7, 0.45);
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((pitch, i) => bell(SCENE * 0.515 + i * 0.065, pitch, 0.3, 1.5));
  [2093, 2637, 3136, 2349, 3520, 2794].forEach((pitch, i) => bell(SCENE * 0.6 + i * 0.09, pitch, 0.05, 0.4));
  // La pantalla atraviesa a la dama.
  air(SCENE * 0.86, 0.55, 1800, 300, 0.9, 0.6);
  // Las casillas se levantan y descubren el QR.
  for (let i = 0; i <= 10; i++) wood(UNCOVER + 0.12 + i * UNCOVER_STEP, 420 + i * 38, 0.16);
  bell(UNCOVER + 0.75, 783.99, 0.2, 0.9);
  bell(UNCOVER + 0.87, 1046.5, 0.24, 1.4);
}
