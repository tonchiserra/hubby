/**
 * Qué día es hoy para hubby. Lo usan tareas -para saber si toca reiniciar- y
 * el calendario -para marcar el día y lo que ya pasó-.
 *
 * Las fechas de la app son texto `YYYY-MM-DD` y no `Date`: son fechas de
 * calendario, no instantes, y en ISO con ceros se comparan como strings.
 */

/**
 * La zona horaria de la app. hubby es de una sola persona, así que hay una sola
 * zona y no hace falta guardarla por usuario.
 *
 * Importa más de lo que parece: sin esto, "el 1 de cada mes" se dispararía a
 * las 21:00 del último día del mes anterior, que es cuando cambia la fecha en
 * UTC. Las tildes se borrarían la noche anterior.
 */
export const TZ = "America/Argentina/Buenos_Aires";

/** Qué día es hoy acá, sin importar dónde corra el servidor. */
export function hoyLocal(ahora: Date): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(ahora);

  const parte = (tipo: "year" | "month" | "day") =>
    partes.find((p) => p.type === tipo)?.value ?? "";

  return `${parte("year")}-${parte("month")}-${parte("day")}`;
}
