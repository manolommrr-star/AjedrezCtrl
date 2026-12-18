export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  // Safari necesita que la dirección siga viva un momento después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Abre el menú de compartir del celular con el archivo, donde se elige WhatsApp.
 * "unsupported": en computadora, o cuando el navegador no deja compartir ese tipo de
 * archivo (Chrome en Android rechaza .xlsx y .xml). WhatsApp no acepta archivos por enlace.
 */
export async function shareFile(file: File): Promise<"shared" | "cancelled" | "unsupported"> {
  const phone = window.matchMedia("(pointer: coarse)").matches;
  if (!phone || !navigator.canShare?.({ files: [file] })) return "unsupported";
  try {
    await navigator.share({ files: [file] });
    return "shared";
  } catch (err) {
    return (err as DOMException).name === "AbortError" ? "cancelled" : "unsupported";
  }
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
