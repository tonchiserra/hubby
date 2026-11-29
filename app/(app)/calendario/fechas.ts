/**
 * Fechas de calendario como texto `YYYY-MM-DD`, igual que en tareas: "el 7 de
 * diciembre" no tiene hora, y en ISO con ceros se compara como string.
 *
 * Las cuentas pasan por `Date.UTC` y nunca por la hora local del que corre el
 * código: un `new Date("2026-12-07")` en el navegador de Buenos Aires es el 6
 * a las 21, y el día de la semana saldría corrido.
 *
 * Sin `server-only` ni `use client`: lo usan la pantalla, el panel y el editor.
 */

export const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

const MESES_CORTOS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

const DIAS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
] as const;

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

/** La inicial de cada día, como en la planilla: D L M M J V S. */
export const LETRAS = ["D", "L", "M", "M", "J", "V", "S"] as const;

const pad = (n: number) => String(n).padStart(2, "0");

/** `m` es 1-based, como en la fecha escrita. */
export const fecha = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

export function partes(f: string): [number, number, number] {
  const [y, m, d] = f.split("-").map(Number);
  return [y, m, d];
}

const utc = (f: string) => {
  const [y, m, d] = partes(f);
  return Date.UTC(y, m - 1, d);
};

const DIA_MS = 86_400_000;

/** Día 0 del mes siguiente es el último del mes pedido. `m` es 1-based. */
export const diasDelMes = (y: number, m: number) =>
  new Date(Date.UTC(y, m, 0)).getUTCDate();

/** 0 = domingo … 6 = sábado. */
export const diaSemana = (f: string) => new Date(utc(f)).getUTCDay();

export function sumarDias(f: string, n: number): string {
  const t = new Date(utc(f) + n * DIA_MS);
  return fecha(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Cuántos días van de `a` a `b`. Negativo si `b` es anterior. */
export const diasEntre = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DIA_MS);

/**
 * Una fecha que existe en el calendario. El formato solo no alcanza:
 * "2026-02-30" tiene la forma correcta y no es un día.
 */
export function esFechaValida(f: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const [y, m, d] = partes(f);
  return m >= 1 && m <= 12 && d >= 1 && d <= diasDelMes(y, m);
}

export const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "lunes 7 de diciembre", con el año si no es `anioRef`. */
export function fechaLarga(f: string, anioRef?: number): string {
  const [y, m, d] = partes(f);
  const anio = anioRef !== undefined && y !== anioRef ? ` de ${y}` : "";
  return `${DIAS[diaSemana(f)]} ${d} de ${MESES[m - 1]}${anio}`;
}

/** "lun 7 dic", con el año si no es `anioRef`. */
export function fechaCorta(f: string, anioRef?: number): string {
  const [y, m, d] = partes(f);
  const anio = anioRef !== undefined && y !== anioRef ? ` ${y}` : "";
  return `${DIAS_CORTOS[diaSemana(f)]} ${d} ${MESES_CORTOS[m - 1]}${anio}`;
}

/**
 * El rango como se diría: "7 dic", "7 – 12 dic", "28 nov – 3 dic". El año
 * aparece solo cuando no es `anioRef`, y en los dos extremos si el rango
 * cruza de un año al otro.
 */
export function describirRango(desde: string, hasta: string, anioRef?: number): string {
  const [y1, m1, d1] = partes(desde);
  const [y2, m2, d2] = partes(hasta);
  const mes1 = MESES_CORTOS[m1 - 1];
  const mes2 = MESES_CORTOS[m2 - 1];

  if (y1 !== y2) return `${d1} ${mes1} ${y1} – ${d2} ${mes2} ${y2}`;

  const anio = anioRef !== undefined && y1 !== anioRef ? ` ${y1}` : "";
  if (desde === hasta) return `${d1} ${mes1}${anio}`;
  if (m1 === m2) return `${d1} – ${d2} ${mes1}${anio}`;
  return `${d1} ${mes1} – ${d2} ${mes2}${anio}`;
}

/** "1 día", "6 días": cuánto dura un rango inclusivo. */
export function duracion(desde: string, hasta: string): string {
  const n = diasEntre(desde, hasta) + 1;
  return `${n} ${n === 1 ? "día" : "días"}`;
}
