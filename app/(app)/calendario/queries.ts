import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CalendarCategory, CalendarEvent } from "@/lib/supabase/types";
import { CATEGORIAS_INICIALES } from "./categorias";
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

const UNIQUE_VIOLATION = "23505";

/**
 * Las categorías, en su orden. Las iniciales empatan en `created_at` -se
 * crean en la misma sentencia-, por eso manda `position`.
 *
 * Si no hay ninguna es un usuario que abre el calendario por primera vez (a los
 * que ya existían se las creó la migración): se le crean las cinco de siempre
 * al leer, como las listas de tareas aplican su reinicio al leer. Sin
 * categorías no se podría cargar ninguna fecha.
 */
export async function getCategorias(): Promise<CalendarCategory[]> {
  const supabase = await createClient();
  const leer = () =>
    supabase
      .from("calendar_categories")
      .select("*")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

  const { data, error } = await leer();
  if (error) throw new Error(`No se pudieron leer las categorías: ${error.message}`);
  if (data.length > 0) return data;

  const { data: creadas, error: alta } = await supabase
    .from("calendar_categories")
    .insert([...CATEGORIAS_INICIALES])
    .select("*");

  if (alta) {
    // Otra pestaña las creó en el mismo momento: ya están, se leen de nuevo.
    if (alta.code === UNIQUE_VIOLATION) {
      const otra = await leer();
      if (!otra.error) return otra.data;
    }
    throw new Error(`No se pudieron crear las categorías: ${alta.message}`);
  }
  return [...creadas].sort((a, b) => a.position - b.position);
}
