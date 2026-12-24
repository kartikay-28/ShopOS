const IST_TIMEZONE = 'Asia/Kolkata';

const istDateIso = new Intl.DateTimeFormat('en-CA', { timeZone: IST_TIMEZONE });
const istDateDisplay = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});
const istTimeDisplay = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const istDateTimeDisplay = new Intl.DateTimeFormat('en-IN', {
  timeZone: IST_TIMEZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

/** Current IST calendar date as YYYY-MM-DD. */
export function istToday(): string {
  return istDateIso.format(new Date());
}

/** Current IST calendar month as YYYY-MM. */
export function istMonth(): string {
  return istToday().slice(0, 7);
}

export function formatIstDate(isoOrDate: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(isoOrDate) ? new Date(`${isoOrDate}T00:00:00+05:30`) : new Date(isoOrDate);
  return istDateDisplay.format(date);
}

export function formatIstTime(iso: string): string {
  return istTimeDisplay.format(new Date(iso));
}

export function formatIstDateTime(iso: string): string {
  return istDateTimeDisplay.format(new Date(iso));
}
