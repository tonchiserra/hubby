import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CalendarEvent } from "@/lib/supabase/types";
import { fecha } from "./fechas";

/**
 * Todo lo que toca el año: lo que empieza en él, lo que termina en él y lo que
 * lo cruza -un viaje del 28 de diciembre al 3 de enero aparece en los dos-.
 * RLS ya filtra por dueño, así que no se repite acá.
 *
 * Se trae el año entero de una: es la planilla completa, y es lo que deja que
 * cambiar de mes en el teléfono no haga otra ida y vuelta.
 */
export async function getEvents(anio: number): Promise<CalendarEvent[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calendar_events")
    .select("*")
    .gte("ends_on", fecha(anio, 1, 1))
    .lte("starts_on", fecha(anio, 12, 31))
    .order("starts_on", { ascending: true });

  if (error) throw new Error(`No se pudo leer el calendario: ${error.message}`);
  return data ?? [];
}
