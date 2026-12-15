import QRCode from "qrcode";

/**
 * Dibuja el boleto completo (datos del jugador + QR) en un PNG, con el mismo
 * estilo que la tarjeta de la página de compra. Solo navegador (usa canvas).
 */

export interface TicketImageData {
  playerName: string;
  categoryName: string;
  tournamentName: string;
  dateLabel: string;
  venue?: string | null;
  ticketCode: string;
  qrPayload: string;
  email: string;
}

const W = 1080;
const MARGIN = 56; // fondo claro alrededor de la tarjeta
const PAD = 72; // padding interno de la tarjeta
const QR_SIZE = 620;

const C = {
  page: "#F3F8EF",
  card: "#1F4A24",
  white: "#FFFFFF",
  soft: "#C6DDB8",
  muted: "#93B585",
  green: "#81B64C",
  greenText: "#A8D97C",
  pillBg: "rgba(129,182,76,0.2)",
  dash: "rgba(255,255,255,0.22)",
};

type Line = { text: string; font: string; color: string; size: number; gapAfter: number };

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function renderTicketImage(d: TicketImageData): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;
  const family = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
  const f = (weight: number, size: number, mono = false) =>
    `${weight} ${size}px ${mono ? "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" : family}`;

  const qrImg = await loadImage(
    await QRCode.toDataURL(d.qrPayload, {
      width: QR_SIZE * 2,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1C2B1F", light: "#FFFFFF" },
    })
  );

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");

  const textWidth = W - 2 * MARGIN - 2 * PAD;

  /* ---------- 1. layout (medir antes de dibujar para saber el alto) ---------- */
  const top: Line[] = [];
  const push = (text: string, font: string, size: number, color: string, gapAfter: number, maxLines: number) => {
    ctx.font = font;
    for (const [i, t] of wrap(ctx, text, textWidth, maxLines).entries()) {
      top.push({ text: t, font, color, size, gapAfter: 0 });
      if (i > 0) top[top.length - 2].gapAfter = size * 0.22;
    }
    top[top.length - 1].gapAfter = gapAfter;
  };
  push(d.playerName, f(800, 76), 76, C.white, 22, 2);
  push(`Categoría ${d.categoryName}`, f(700, 36), 36, C.greenText, 8, 1);
  push(d.dateLabel, f(500, 34), 34, C.soft, 30, 2);
  push(d.tournamentName, f(700, 40), 40, C.white, 10, 2);
  if (d.venue) push(d.venue, f(500, 32), 32, C.muted, 0, 2);

  const headerH = 64; // marca
  const pillH = 60;
  let y = MARGIN + PAD;
  const brandY = y;
  y += headerH + 40;
  const pillY = y;
  y += pillH + 44;
  const textStartY = y;
  for (const l of top) y += l.size * 1.12 + l.gapAfter;
  const sepY = y + 52;
  const qrY = sepY + 64;
  const codeY = qrY + QR_SIZE + 64;
  const footerY = codeY + 70;
  const cardBottom = footerY + 40 + PAD - 20;
  const H = cardBottom + MARGIN;

  canvas.width = W;
  canvas.height = H;

  /* ---------------------------- 2. dibujo ---------------------------- */
  ctx.fillStyle = C.page;
  ctx.fillRect(0, 0, W, H);

  const cardX = MARGIN;
  const cardW = W - 2 * MARGIN;
  roundRect(ctx, cardX, MARGIN, cardW, cardBottom - MARGIN, 56);
  ctx.fillStyle = C.card;
  ctx.fill();

  // Marca
  const left = cardX + PAD;
  roundRect(ctx, left, brandY, headerH, headerH, 16);
  ctx.fillStyle = C.green;
  ctx.fill();
  ctx.fillStyle = "#14210C";
  ctx.font = f(800, 40);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("♞", left + headerH / 2, brandY + headerH / 2 + 2);
  ctx.textAlign = "left";
  ctx.fillStyle = C.white;
  ctx.font = f(800, 38);
  ctx.fillText("AjedrezCtrl", left + headerH + 22, brandY + headerH / 2);
  ctx.textAlign = "right";
  ctx.fillStyle = C.muted;
  ctx.font = f(600, 28);
  ctx.fillText("BOLETO DE ACCESO", cardX + cardW - PAD, brandY + headerH / 2);

  // Pastilla "Boleto confirmado"
  ctx.font = f(800, 26);
  const pillText = "✓  BOLETO CONFIRMADO";
  const pillW = ctx.measureText(pillText).width + 56;
  roundRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = C.pillBg;
  ctx.fill();
  ctx.fillStyle = C.greenText;
  ctx.textAlign = "center";
  ctx.fillText(pillText, W / 2, pillY + pillH / 2 + 1);

  // Textos centrados
  ctx.textBaseline = "top";
  let ty = textStartY;
  for (const l of top) {
    ctx.font = l.font;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, W / 2, ty);
    ty += l.size * 1.12 + l.gapAfter;
  }

  // Separador punteado con muescas
  ctx.save();
  ctx.setLineDash([18, 14]);
  ctx.strokeStyle = C.dash;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cardX + 56, sepY);
  ctx.lineTo(cardX + cardW - 56, sepY);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = C.page;
  for (const cx of [cardX, cardX + cardW]) {
    ctx.beginPath();
    ctx.arc(cx, sepY, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // QR
  const qrBox = QR_SIZE + 48;
  roundRect(ctx, W / 2 - qrBox / 2, qrY - 24, qrBox, qrBox, 36);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, W / 2 - QR_SIZE / 2, qrY, QR_SIZE, QR_SIZE);
  ctx.imageSmoothingEnabled = true;

  // Código del boleto (espaciado manual: letterSpacing no existe en todos los navegadores)
  ctx.font = f(800, 54, true);
  ctx.fillStyle = C.white;
  ctx.textBaseline = "top";
  const chars = [...d.ticketCode];
  const spacing = 14;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
  let cx = W / 2 - total / 2;
  ctx.textAlign = "left";
  chars.forEach((ch, i) => {
    ctx.fillText(ch, cx, codeY);
    cx += widths[i] + spacing;
  });

  // Pie
  ctx.textAlign = "center";
  ctx.font = f(500, 28);
  ctx.fillStyle = C.soft;
  ctx.fillText(`Muéstralo en la entrada · ${d.email}`, W / 2, footerY, textWidth);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo crear la imagen"))), "image/png")
  );
}
