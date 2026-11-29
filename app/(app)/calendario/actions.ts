"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { CategoryStyle } from "@/lib/supabase/types";
import { MAX_NOMBRE, esColor, esEstilo } from "./categorias";
import { diasEntre, esFechaValida } from "./fechas";

const PATHS = ["/calendario", "/"] as const;
function revalidate() {
  PATHS.forEach((p) => revalidatePath(p));
}

export type ActionResult = { error?: string };

export type EventDraft = {
  title: string;
  category_id: string;
  starts_on: string;
  ends_on: string;
};

export type CategoryDraft = {
  name: string;
  color: string;
  style: CategoryStyle;
  no_laborable: boolean;
  feriados_nacionales: boolean;
};

/**
 * Qué pasa con las fechas de una categoría que se borra. "vacia" es la que no
 * tiene: si en el medio entró una, la base no deja borrar en vez de llevársela.
 */
export type Destino = { tipo: "vacia" } | { tipo: "mover"; a: string } | { tipo: "borrar" };

const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const SCHEMA_MISMATCH = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);

type PgError = { code?: string; message?: string };

function describe(error: PgError, fallback: string): string {
  if (error.code && SCHEMA_MISMATCH.has(error.code)) {
    return "La base de datos no está actualizada: falta aplicar la última migración en Supabase.";
  }
  console.error("[calendario]", error.code, error.message);
  return fallback;
}

const MAX_TITULO = 120;
/** Lo mismo que admite la base: un evento de más de un año es un error de tipeo. */
const MAX_DIAS = 366;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const limpiar = (s: string) => s.trim().replace(/\s+/g, " ");

/**
 * Validación compartida por alta y edición. Devuelve el error o los valores ya
 * normalizados, para que las dos rutas no puedan divergir. La base vuelve a
 * chequear el rango y la categoría: esto es para dar un mensaje que se entienda.
 */
function validar(input: EventDraft): { error: string } | EventDraft {
  const title = limpiar(input.title);
  if (!title) return { error: "Escribí qué es." };
  if (title.length > MAX_TITULO) return { error: "El nombre es demasiado largo." };

  if (!UUID.test(input.category_id)) return { error: "Elegí una categoría." };

  const { starts_on, ends_on } = input;
  if (!esFechaValida(starts_on) || !esFechaValida(ends_on)) {
    return { error: "Alguna de las fechas no existe." };
  }
  if (ends_on < starts_on) return { error: "Termina antes de empezar." };
  if (diasEntre(starts_on, ends_on) > MAX_DIAS) {
    return { error: "Dura más de un año: revisá las fechas." };
  }

  return { title, category_id: input.category_id, starts_on, ends_on };
}

/** La categoría de una fecha se borró mientras tanto (en otra pestaña). */
const SIN_CATEGORIA = "Esa categoría ya no existe: elegí otra.";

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
    if (error.code === FOREIGN_KEY_VIOLATION) return { error: SIN_CATEGORIA };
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

  if (error) {
    if (error.code === FOREIGN_KEY_VIOLATION) return { error: SIN_CATEGORIA };
    return { error: describe(error, "No se pudo guardar la fecha.") };
  }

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

// --- Categorías ------------------------------------------------------------

function validarCategoria(input: CategoryDraft): { error: string } | CategoryDraft {
  const name = limpiar(input.name);
  if (!name) return { error: "Poné un nombre." };
  if (name.length > MAX_NOMBRE) return { error: "El nombre es demasiado largo." };

  const color = input.color.toLowerCase();
  if (!esColor(color)) return { error: "Elegí un color." };
  if (!esEstilo(input.style)) return { error: "Elegí un estilo." };

  return {
    name,
    color,
    style: input.style,
    no_laborable: Boolean(input.no_laborable),
    feriados_nacionales: Boolean(input.feriados_nacionales),
  };
}

function errorDeCategoria(error: PgError, fallback: string): string {
  if (error.code === UNIQUE_VIOLATION) return "Ya hay una categoría con ese nombre.";
  return describe(error, fallback);
}

/**
 * Los feriados nacionales los reclama una sola categoría (lo exige un índice
 * único). Para pasárselos a otra primero se desmarca la anterior: en una sola
 * sentencia el índice se chequea fila por fila y podría ver dos marcadas.
 *
 * Va después de guardar el resto: si el nombre estaba repetido, la categoría
 * que los tenía no se queda sin ellos por un alta que no llegó a hacerse.
 */
async function reclamarFeriados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
): Promise<PgError | null> {
  const categorias = () => supabase.from("calendar_categories");
  const soltar = await categorias()
    .update({ feriados_nacionales: false })
    .eq("feriados_nacionales", true)
    .neq("id", id);
  if (soltar.error) return soltar.error;
  const { error } = await categorias().update({ feriados_nacionales: true }).eq("id", id);
  return error;
}

export async function addCategory(
  id: string,
  input: CategoryDraft,
  position: number,
): Promise<ActionResult> {
  const fallback = "No se pudo crear la categoría.";
  if (!UUID.test(id)) return { error: fallback };
  const v = validarCategoria(input);
  if ("error" in v) return v;

  const supabase = await createClient();
  const { error } = await supabase.from("calendar_categories").insert({
    id,
    ...v,
    feriados_nacionales: false,
    position: Number.isInteger(position) ? position : 0,
  });

  if (error) {
    // El mismo formulario enviado dos veces: el id ya está.
    const repetido = error.code === UNIQUE_VIOLATION && error.message?.includes("_pkey");
    if (!repetido) return { error: errorDeCategoria(error, fallback) };
  }

  if (v.feriados_nacionales) {
    const error = await reclamarFeriados(supabase, id);
    if (error) return { error: describe(error, fallback) };
  }

  revalidate();
  return {};
}

export async function updateCategory(id: string, input: CategoryDraft): Promise<ActionResult> {
  const fallback = "No se pudo guardar la categoría.";
  if (!UUID.test(id)) return { error: fallback };
  const v = validarCategoria(input);
  if ("error" in v) return v;

  const supabase = await createClient();
  // Soltarlos sí va en la misma escritura: no le saca nada a otra.
  const { feriados_nacionales, ...resto } = v;
  const { error } = await supabase
    .from("calendar_categories")
    .update(feriados_nacionales ? resto : v)
    .eq("id", id);
  if (error) return { error: errorDeCategoria(error, fallback) };

  if (feriados_nacionales) {
    const error = await reclamarFeriados(supabase, id);
    if (error) return { error: describe(error, fallback) };
  }

  revalidate();
  return {};
}

/**
 * Cuántas fechas tiene una categoría, de todos los años: es lo que se pasa a
 * otra o se borra con ella. Se pregunta al ir a borrarla y no al abrir la
 * pantalla, que solo trae el año que se ve.
 */
export async function contarFechas(id: string): Promise<{ error?: string; fechas?: number }> {
  if (!UUID.test(id)) return { error: "No se pudo contar sus fechas." };
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("calendar_events")
    .select("id", { count: "exact", head: true })
    .eq("category_id", id);
  if (error) return { error: describe(error, "No se pudieron contar sus fechas.") };
  return { fechas: count ?? 0 };
}

/**
 * Primero las fechas -se pasan a otra categoría o se borran- y después la
 * categoría. No es atómico, pero no hace falta: si lo segundo falla, queda
 * una categoría vacía y nada perdido. Y la base no deja borrar una categoría
 * que todavía tiene fechas, así que una que entre en el medio no se pierde.
 */
export async function deleteCategory(id: string, destino: Destino): Promise<ActionResult> {
  const fallback = "No se pudo borrar la categoría.";
  if (!UUID.test(id)) return { error: fallback };
  if (destino.tipo === "mover" && (!UUID.test(destino.a) || destino.a === id)) {
    return { error: "Elegí a qué categoría pasan sus fechas." };
  }

  const supabase = await createClient();

  // El formulario de una fecha siempre necesita una categoría para elegir.
  const { count, error: contar } = await supabase
    .from("calendar_categories")
    .select("id", { count: "exact", head: true });
  if (contar) return { error: describe(contar, fallback) };
  if ((count ?? 0) <= 1) return { error: "Tiene que quedar al menos una categoría." };

  if (destino.tipo !== "vacia") {
    const fechas = supabase.from("calendar_events");
    const { error } =
      destino.tipo === "mover"
        ? await fechas.update({ category_id: destino.a }).eq("category_id", id)
        : await fechas.delete().eq("category_id", id);
    if (error) {
      if (error.code === FOREIGN_KEY_VIOLATION) {
        return { error: "La categoría a la que pasaban sus fechas ya no existe." };
      }
      return { error: describe(error, fallback) };
    }
  }

  const { error } = await supabase.from("calendar_categories").delete().eq("id", id);
  if (error) {
    if (error.code === FOREIGN_KEY_VIOLATION) {
      return { error: "Esta categoría tiene fechas nuevas: volvé a borrarla para elegir qué hacer con ellas." };
    }
    return { error: describe(error, fallback) };
  }

  revalidate();
  return {};
}
