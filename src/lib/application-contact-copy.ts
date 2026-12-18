interface ApplicationContact { full_name: string; phone?: string | null; telegram?: string | null; }
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Plain-text fallback plus rich clipboard content for apps that support bold text. */
export function applicationContactCopy(contact: ApplicationContact) {
  const name = contact.full_name.trim().toUpperCase();
  const phone = contact.phone?.trim() ?? '';
  let telegram = contact.telegram?.trim() ?? '';
  const link = /^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/([a-zA-Z][a-zA-Z0-9_]{4,31})\/?$/i.exec(telegram);
  if (link) telegram = `@${link[1]}`;
  else if (/^[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(telegram)) telegram = `@${telegram}`;
  const contacts = [...new Set([phone, telegram].filter(Boolean))].join(' · ');
  return {
    text: contacts ? `${name}\n\n${contacts}` : name,
    html: `<strong>${escapeHtml(name)}</strong>${contacts ? `<br><br>${escapeHtml(contacts)}` : ''}`,
  };
}
