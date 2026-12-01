'use client';
// Floating "Chat on WhatsApp" — the one direct contact we show.
import { COE_WHATSAPP_DISPLAY, waLink } from '@/lib/whatsapp';

export function WhatsAppFab({ text = 'Hi COE, I want to plan a team party.', compact = false }: { text?: string; compact?: boolean }) {
  return (
    <a className={`wa-fab${compact ? ' compact' : ''}`} href={waLink(text)} target="_blank" rel="noopener noreferrer" aria-label={`Chat with COE on WhatsApp ${COE_WHATSAPP_DISPLAY}`}>
      <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Zm0 23.6c-2 0-4-.5-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2l-1 1.2c-.2.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.3c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.7s1.2 3.1 1.3 3.3c.2.2 2.3 3.5 5.6 4.9 2.1.9 2.9 1 4 .8.6-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5l-.6-.3Z"/></svg>
      <span><b>Chat on WhatsApp</b><small>{COE_WHATSAPP_DISPLAY}</small></span>
    </a>
  );
}
