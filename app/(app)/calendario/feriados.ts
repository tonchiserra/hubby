import "server-only";
import { esFechaValida } from "./fechas";
import type { Feriado } from "./grilla";

/**
 * Los feriados nacionales los trae la app; no se cargan a mano.
 *
 * En la planilla se pintaban uno por uno, y los trasladables y los puentes
 * cambian cada año por decreto: es justo el trabajo que hubby se tiene que
 * sacar de encima. ArgentinaDatos los publica a partir de los decretos, es
 * gratis y no pide clave.
 *
 * Lo que no es nacional -el 24 y el 31 de diciembre, un feriado provincial- se
 * carga como evento de tipo 'feriado' y se pinta igual.
 */
const API = "https://api.argentinadatos.com/v1/feriados";

/**
 * Una semana: los feriados de un año cambian muy de vez en cuando -un decreto
 * que agrega un puente- y la app no tiene por qué preguntar en cada pantalla.
 */
const UNA_SEMANA = 60 * 60 * 24 * 7;

/**
 * Corto a propósito: el panel espera todos los resúmenes antes de pintar, y un
 * servicio externo colgado no puede dejar la home en blanco. Sin feriados el
 * calendario se sigue viendo; esperando, no se ve nada.
 */
const ESPERA_MS = 3000;

export type FeriadosDelAnio = {
  feriados: Feriado[];
  /** false si no se pudo preguntar. Un año sin publicar es `ok` y vacío. */
  ok: boolean;
};

/**
 * Valida la respuesta fila por fila. Es un servicio de terceros: una fila rara
 * se descarta, no se lleva puesto el año entero.
 */
export function parsearFeriados(json: unknown, anio: number): Feriado[] | null {
  if (!Array.isArray(json)) return null;

  const feriados: Feriado[] = [];
  for (const fila of json) {
    if (typeof fila !== "object" || fila === null) continue;
    const { fecha, nombre } = fila as Record<string, unknown>;
    if (typeof fecha !== "string" || typeof nombre !== "string") continue;
    // Solo los del año pedido: si un día la respuesta trae el año siguiente
    // también, no se duplican al mirar los dos.
    if (!esFechaValida(fecha) || !fecha.startsWith(`${anio}-`)) continue;
    const limpio = nombre.trim().replace(/\s+/g, " ").slice(0, 120);
    if (limpio) feriados.push({ fecha, nombre: limpio });
  }

  return feriados.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export async function getFeriados(anio: number): Promise<FeriadosDelAnio> {
  try {
    const res = await fetch(`${API}/${anio}`, {
      next: { revalidate: UNA_SEMANA },
      signal: AbortSignal.timeout(ESPERA_MS),
    });

    // Un año que todavía no se decretó -o uno muy viejo- no está en la fuente.
    // No es una falla: es un año sin feriados que mostrar.
    if (res.status === 404) return { feriados: [], ok: true };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const feriados = parsearFeriados(await res.json(), anio);
    if (!feriados) throw new Error("la respuesta no es una lista");
    return { feriados, ok: true };
  } catch (error) {
    console.error(`[calendario] no se pudieron traer los feriados de ${anio}`, error);
    return { feriados: [], ok: false };
  }
}
