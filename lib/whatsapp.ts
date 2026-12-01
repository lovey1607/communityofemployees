// COE's published business WhatsApp. Client-safe.
export const COE_WHATSAPP = (process.env.NEXT_PUBLIC_COE_WHATSAPP_NUMBER || '918287773077').replace(/\D/g, '');
export const COE_WHATSAPP_DISPLAY = `+91 ${COE_WHATSAPP.slice(-10, -5)} ${COE_WHATSAPP.slice(-5)}`;
export const waLink = (text: string) => `https://wa.me/${COE_WHATSAPP}?text=${encodeURIComponent(text)}`;

/** Step change as a full page load: survives a deploy that landed while the tab was open. */
export function go(path: string) {
  window.location.assign(path);
}
