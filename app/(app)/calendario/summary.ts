import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hoyLocal } from "@/lib/fecha";
import type { ModuleSummary } from "@/lib/modules/summary";
import { getFeriados } from "./feriados";
import { capitalizar, fechaCorta, sumarDias } from "./fechas";
import type { Feriado } from "./grilla";

/** Algo que viene: un evento cargado o un feriado nacional. */
export type Proximo = { titulo: string; desde: string; hasta: string };

/** Cuántos días mira el panel para decidir si el calendario reclama atención. */
const DIAS_DE_SEMANA = 7;
const PREVIEW_SIZE = 3;

/**
 * Los feriados nacionales vienen día por día. Dos seguidos con el mismo nombre
 * -los dos de Carnaval- son una sola cosa: si no, ocupan dos de los tres
 * lugares del panel para decir lo mismo.
 */
export function juntarFeriados(feriados: readonly Feriado[]): Proximo[] {
  const out: Proximo[] = [];
  for (const f of [...feriados].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    const ultimo = out.at(-1);
    if (ultimo && ultimo.titulo === f.nombre && sumarDias(ultimo.hasta, 1) === f.fecha) {
      ultimo.hasta = f.fecha;
    } else {
      out.push({ titulo: f.nombre, desde: f.fecha, hasta: f.fecha });
    }
  }
  return out;
}

/** "Hoy", "Mañana" o "Lun 7 dic". Lo que ya empezó y sigue es "Hoy". */
function cuando(p: Proximo, hoy: string): string {
  if (p.desde <= hoy) return "Hoy";
  if (p.desde === sumarDias(hoy, 1)) return "Mañana";
  return capitalizar(fechaCorta(p.desde, Number(hoy.slice(0, 4))));
}

/**
 * Parte pura: dado lo que viene, arma el resumen. Separada de la consulta para
 * poder probar las reglas sin base de datos.
 */
export function buildCalendarSummary({
  hoy,
  proximos,
}: {
  hoy: string;
  /** Eventos y feriados. Puede traer cosas que ya terminaron: se descartan. */
  proximos: readonly Proximo[];
}): ModuleSummary {
  const vigentes = proximos
    .filter((p) => p.hasta >= hoy)
    .sort(
      (a, b) =>
        a.desde.localeCompare(b.desde) ||
        a.hasta.localeCompare(b.hasta) ||
        a.titulo.localeCompare(b.titulo, "es"),
    );

  if (vigentes.length === 0) {
    return { urgency: 0, detail: "Nada por delante", preview: [] };
  }

  /**
   * Un calendario no es una lista de pendientes: tener un viaje en marzo no es
   * algo que hacer hoy. Si todo lo cargado pesara, el módulo viviría arriba del
   * panel. Pesa lo que pasa esta semana -hoy y los seis días que siguen-, que
   * es lo que conviene tener a la vista al abrir la app: un feriado el lunes,
   * el viaje que arranca el jueves.
   */
  const limite = sumarDias(hoy, DIAS_DE_SEMANA - 1);
  const semana = vigentes.filter((p) => p.desde <= limite).length;

  // A diferencia de los otros módulos, el preview va también cuando no reclama
  // nada: lo que se viene es justamente para lo que se mira un calendario.
  // Sin repetidos: la tarjeta usa cada línea como key.
  const preview = [
    ...new Set(vigentes.map((p) => `${cuando(p, hoy)} · ${p.titulo}`)),
  ].slice(0, PREVIEW_SIZE);

  return {
    urgency: semana,
    detail:
      semana === 0
        ? "Nada esta semana"
        : `${semana} ${semana === 1 ? "fecha" : "fechas"} esta semana`,
    preview,
  };
}

/**
 * Cuántos eventos futuros se traen. Sobra para contar la semana y elegir los
 * tres del preview; cortar evita traerse un año entero de planes al panel.
 */
const LIMITE = 50;

export async function getCalendarSummary(): Promise<ModuleSummary> {
  const hoy = hoyLocal(new Date());
  const anio = Number(hoy.slice(0, 4));
  const supabase = await createClient();

  const [{ data, error }, esteAnio, elQueViene] = await Promise.all([
    supabase
      .from("calendar_events")
      .select("title, starts_on, ends_on")
      .gte("ends_on", hoy)
      .order("starts_on", { ascending: true })
      .limit(LIMITE),
    getFeriados(anio),
    // En diciembre, lo próximo puede ser un feriado de enero.
    hoy.slice(5, 7) === "12" ? getFeriados(anio + 1) : null,
  ]);

  if (error) throw new Error(`No se pudo leer el calendario: ${error.message}`);

  return buildCalendarSummary({
    hoy,
    proximos: [
      ...(data ?? []).map((e) => ({ titulo: e.title, desde: e.starts_on, hasta: e.ends_on })),
      ...juntarFeriados([...esteAnio.feriados, ...(elQueViene?.feriados ?? [])]),
    ],
  });
}
