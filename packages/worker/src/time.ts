const partsFormat = (timeZone: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

interface ZoneParts {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
  /** UTC offset of the zone at that instant, in minutes (60 for CET, 120 for CEST). */
  offset: number;
}

/** The wall-clock parts of `date` in `timeZone`, and the offset that turns them back into an instant. */
function zoneParts(date: Date, timeZone: string): ZoneParts {
  const parts = Object.fromEntries(
    partsFormat(timeZone)
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const local = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return {
    year: parts.year ?? '',
    month: parts.month ?? '',
    day: parts.day ?? '',
    hour: parts.hour ?? '',
    minute: parts.minute ?? '',
    second: parts.second ?? '',
    offset: Math.round((local - date.getTime()) / 60_000),
  };
}

const two = (n: number) => String(n).padStart(2, '0');

/**
 * `unixSeconds` as an ISO 8601 instant in `timeZone` with its offset, e.g. `2026-12-14T09:00:00+01:00`.
 * Every timestamp a tool returns uses this form, so a model never has to guess a zone.
 */
export function isoAt(unixSeconds: number, timeZone: string): string {
  const p = zoneParts(new Date(unixSeconds * 1000), timeZone);
  const abs = Math.abs(p.offset);
  const sign = p.offset < 0 ? '-' : '+';
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${sign}${two(Math.floor(abs / 60))}:${two(abs % 60)}`;
}

/**
 * A naive `YYYY-MM-DD HH:MM:SS` string, read as wall-clock time in `timeZone`, as an ISO instant with its offset.
 * Anything that is not such a string is returned unchanged.
 */
export function isoFromNaive(text: string, timeZone: string): string {
  const asUtc = Date.parse(`${text.replace(' ', 'T')}Z`) / 1000;
  if (!Number.isFinite(asUtc)) return text;
  // The offset at the guessed instant may be the other side of a DST change, so settle it once more.
  let instant = asUtc - zoneParts(new Date(asUtc * 1000), timeZone).offset * 60;
  const settled = asUtc - zoneParts(new Date(instant * 1000), timeZone).offset * 60;
  if (settled !== instant) instant = settled;
  return isoAt(instant, timeZone);
}
