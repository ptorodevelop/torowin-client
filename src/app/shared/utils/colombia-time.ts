/**
 * Fechas de la API en hora de Colombia.
 *
 * La API envía draw_at como "YYYY-MM-DD HH:mm:ss" en hora de Colombia, sin zona. Se leen los
 * números tal cual (sin new Date sobre la cadena) para que el resultado no dependa de la zona
 * horaria del servidor SSR ni del navegador del visitante.
 */

export const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Colombia no tiene horario de verano: siempre UTC−5. */
const COLOMBIA_UTC_OFFSET_HOURS = 5;

export interface ColombiaDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

export function parseColombiaDateTime(value?: string | null): ColombiaDateTime | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value ?? '');
  if (!match) return null;
  const [year, month, day, hour, minute, second = 0] = match.slice(1).map(part => Number(part ?? 0));
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, hour, minute, second, weekday };
}

/** Milisegundos desde 1970 del momento indicado en hora de Colombia, o null si no se puede leer. */
export function colombiaToEpochMs(value?: string | null): number | null {
  const d = parseColombiaDateTime(value);
  return d ? Date.UTC(d.year, d.month - 1, d.day, d.hour + COLOMBIA_UTC_OFFSET_HOURS, d.minute, d.second) : null;
}

/** "8:00 p. m." */
export function clockTime(hour: number, minute: number): string {
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
}
