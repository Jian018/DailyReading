export const DEFAULT_TIMEZONE = 'Asia/Singapore';
export const MAX_JOURNAL_LENGTH = 3000;

export function validTimezone(value) {
  try { return typeof value === 'string' && !!new Intl.DateTimeFormat('en', { timeZone: value }); }
  catch { return false; }
}

export function journalDate(timezone = DEFAULT_TIMEZONE, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: validTimezone(timezone) ? timezone : DEFAULT_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const part = type => parts.find(p => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function wordCount(text) {
  return (text.match(/[A-Za-z]+(?:['’][A-Za-z]+)*/g) || []).length;
}
