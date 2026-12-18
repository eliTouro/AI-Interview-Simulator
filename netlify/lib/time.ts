// Calendar-day helpers for the daily cap (A3), in the app's time zone.

function parts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second };
}

/** YYYY-MM-DD for the given instant in the time zone. */
export function dayKey(date: Date, timeZone: string) {
  const p = parts(date, timeZone);
  return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}

/** The instant of the next local midnight in the time zone. */
export function nextMidnight(now: Date, timeZone: string) {
  const p = parts(now, timeZone);
  // Offset of the zone at `now`, in ms (local wall time minus UTC).
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s) - Math.floor(now.getTime() / 1000) * 1000;
  let guess = new Date(Date.UTC(p.y, p.m - 1, p.d + 1, 0, 0, 0) - offset);
  // Correct for a DST change between now and midnight.
  const g = parts(guess, timeZone);
  if (g.h !== 0) guess = new Date(guess.getTime() - (g.h > 12 ? g.h - 24 : g.h) * 3_600_000);
  return guess;
}
