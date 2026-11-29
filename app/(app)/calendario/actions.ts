"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { EventKind } from "@/lib/supabase/types";
import { diasEntre, esFechaValida } from "./fechas";

const PATHS = ["/calendario", "/"] as const;
function revalidate() {
  PATHS.forEach((p) => revalidatePath(p));
}

export type ActionResult = { error?: string };

export type EventDraft = {
  title: string;
  kind: EventKind;
  starts_on: string;
  ends_on: string;
};

const UNIQUE_VIOLATION = "23505";
const SCHEMA_MISMATCH = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);

type PgError = { code?: string; message?: string };

function describe(error: PgError, fallback: string): string {
  if (error.code && SCHEMA_MISMATCH.has(error.code)) {
    return "La base de datos no está actualizada: falta aplicar la última migración en Supabase.";
  }
  console.error("[calendario]", error.code, error.message);
  return fallback;
}

const KINDS: readonly EventKind[] = ["confirmado", "posible", "libre", "feriado", "nota"];
const MAX_TITULO = 120;
/** Lo mismo que admite la base: un evento de más de un año es un error de tipeo. */
const MAX_DIAS = 366;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validación compartida por alta y edición. Devuelve el error o los valores ya
 * normalizados, para que las dos rutas no puedan divergir. La base vuelve a
 * chequear el rango y el tipo: esto es para dar un mensaje que se entienda.
 */
function validar(input: EventDraft): { error: string } | EventDraft {
  const title = input.title.trim().replace(/\s+/g, " ");
  if (!title) return { error: "Escribí qué es." };
  if (title.length > MAX_TITULO) return { error: "El nombre es demasiado largo." };

  if (!KINDS.includes(input.kind)) return { error: "Elegí un tipo." };

  const { starts_on, ends_on } = input;
  if (!esFechaValida(starts_on) || !esFechaValida(ends_on)) {
    return { error: "Alguna de las fechas no existe." };
  }
  if (ends_on < starts_on) return { error: "Termina antes de empezar." };
  if (diasEntre(starts_on, ends_on) > MAX_DIAS) {
    return { error: "Dura más de un año: revisá las fechas." };
  }

  return { title, kind: input.kind, starts_on, ends_on };
}

/**
 * El id lo genera el cliente. Así la fila que la pantalla muestra al instante
 * y la que vuelve de la base son la misma, y la barra no sale y vuelve a
 * entrar cuando llega la revalidación. RLS sigue decidiendo de quién es.
 */
export async function addEvent(id: string, input: EventDraft): Promise<ActionResult> {
  if (!UUID.test(id)) return { error: "No se pudo agregar la fecha." };
  const v = validar(input);
  if ("error" in v) return v;

  const supabase = await createClient();
  const { error } = await supabase.from("calendar_events").insert({ id, ...v });

  if (error) {
    // Un doble envío del mismo formulario: la fecha ya quedó guardada.
    if (error.code === UNIQUE_VIOLATION) return {};
    return { error: describe(error, "No se pudo agregar la fecha.") };
  }

  revalidate();
  return {};
}

/**
 * Guarda todos los campos de una: el editor es un formulario, y mandar una
 * request por campo dejaría el evento a medio cambiar si alguna falla.
 */
export async function updateEvent(id: string, input: EventDraft): Promise<ActionResult> {
  const v = validar(input);
  if ("error" in v) return v;

  const supabase = await createClient();
  const { error } = await supabase.from("calendar_events").update(v).eq("id", id);

  if (error) return { error: describe(error, "No se pudo guardar la fecha.") };

  revalidate();
  return {};
}

export async function deleteEvent(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.from("calendar_events").delete().eq("id", id);
  if (error) return { error: describe(error, "No se pudo borrar la fecha.") };
  revalidate();
  return {};
}
