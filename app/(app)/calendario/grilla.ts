import type { CalendarEvent, CategoryStyle } from "@/lib/supabase/types";
import { COLOR_FERIADO, SIN_CATEGORIA, type Categoria } from "./categorias";
import {
  LETRAS,
  MESES,
  capitalizar,
  diaSemana,
  diasDelMes,
  diasEntre,
  fecha,
  sumarDias,
} from "./fechas";

/**
 * Cómo se arma la planilla del año: qué día es no laborable, qué barra va en
 * qué fila y a qué profundidad. Todo puro, para probar los bordes -un viaje que
 * cruza de mes, dos planes que se pisan- sin levantar la pantalla.
 */

export type Evento = Pick<CalendarEvent, "id" | "title" | "category_id" | "starts_on" | "ends_on">;

/** Un feriado nacional, como lo trae `feriados.ts`. */
export type Feriado = { fecha: string; nombre: string };

/**
 * Lo que se escribe en el número del día en vez de dibujarse como barra: un
 * feriado nacional o una fecha de una categoría "en el número".
 */
export type Marca = {
  titulo: string;
  /** Qué es, para leerlo en voz alta: "Feriado", "Cumpleaños". */
  rotulo: string;
};

export type Dia = {
  fecha: string;
  /** 1 a 31. */
  dia: number;
  /** La inicial del día de la semana: D L M M J V S. */
  letra: string;
  finde: boolean;
  /** Los feriados nacionales primero, después lo propio. */
  marcas: Marca[];
  /** El color con que se pinta el número: el de la primera marca. */
  numero: string | null;
  /**
   * Lo que se dibuja como barra ese día, de afuera hacia adentro. Las barras
   * son decorado para el lector de pantalla: el día se anuncia con esto.
   */
  titulos: string[];
  /**
   * Fin de semana, feriado nacional o algo de una categoría que no se trabaja:
   * los que se pintan de gris. Juntarlos es lo que hace que un fin de semana
   * largo se lea de un vistazo, como un bloque.
   */
  noLaborable: boolean;
  hoy: boolean;
  pasado: boolean;
};

/** El tramo de un evento que cae en un mes: una barra vertical en su columna. */
export type Barra = {
  /** Único en la pantalla: un viaje que cruza de mes tiene una barra por mes. */
  key: string;
  evento: Evento;
  /** Cómo se dibuja, de su categoría. Nunca "numero": eso no es una barra. */
  estilo: CategoryStyle;
  color: string;
  /** Fila donde empieza, desde 0. */
  fila: number;
  /** Cuántas filas ocupa. */
  dias: number;
  /** Profundidad: 0 ocupa el ancho entero, cada carril más se mete adentro. */
  carril: number;
  /** El evento viene del mes anterior: la barra no se redondea arriba. */
  sigueArriba: boolean;
  /** El evento sigue en el mes siguiente: no se redondea abajo. */
  sigueAbajo: boolean;
  /** Ya terminó. */
  pasada: boolean;
  /**
   * En qué filas, contando desde la primera de la barra, se lee su nombre en
   * reposo: en todas, como cada celda de la planilla, menos las que tapa una
   * barra de adentro. "Vacaciones Chile" no se repite debajo de "Santiago
   * Chile". Las tapadas se leen con el mouse encima del mes, cuando lo de
   * adentro se corre a un costado (`abrirMes` en ancho.ts).
   */
  conTexto: number[];
};

export type Mes = {
  /** 0 a 11. */
  mes: number;
  nombre: string;
  dias: Dia[];
  barras: Barra[];
};

/**
 * Una categoría "en el número" no se dibuja como barra: pinta el día igual que
 * un feriado nacional. El resto sí.
 */
export const esBarra = (estilo: CategoryStyle) => estilo !== "numero";

const largo = (e: Evento) => diasEntre(e.starts_on, e.ends_on);

/** Lo que empieza antes va primero; si empiezan juntos, el más largo. */
export function porInicio<T extends Evento>(a: T, b: T): number {
  return (
    a.starts_on.localeCompare(b.starts_on) ||
    largo(b) - largo(a) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Asigna a cada barra la profundidad a la que se dibuja.
 *
 * En la planilla cada día era una celda y dos planes del mismo día se pisaban:
 * "Viña del Mar" borraba un día de "Santiago Chile". Acá el que empieza antes
 * -y si empiezan juntos, el más largo- queda afuera, a todo el ancho, y lo que
 * se le superpone se dibuja adentro, como un viaje con sus paradas.
 *
 * Es partición de intervalos con el algoritmo goloso: recorriendo por inicio,
 * cada evento toma el primer carril que ya quedó libre. Los carriles se
 * calculan una vez para todo el año, así un viaje que cruza de mes no cambia de
 * profundidad al pasar a la columna siguiente.
 */
export function asignarCarriles(barras: readonly Evento[]): Map<string, number> {
  const finDeCarril: string[] = [];
  const carriles = new Map<string, number>();

  for (const e of [...barras].sort(porInicio)) {
    let carril = finDeCarril.findIndex((fin) => fin < e.starts_on);
    if (carril === -1) carril = finDeCarril.length;
    finDeCarril[carril] = e.ends_on;
    carriles.set(e.id, carril);
  }

  return carriles;
}

/** Recorre un rango día por día. Los eventos duran como mucho un año. */
function* cadaDia(desde: string, hasta: string) {
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) yield f;
}

/** Lo que cae en un día, en el orden en que se lo cuenta: lo de afuera primero. */
export function delDia<T extends Evento>(f: string, eventos: readonly T[]): T[] {
  return eventos.filter((e) => e.starts_on <= f && e.ends_on >= f).sort(porInicio);
}

/** La categoría de cada evento, con una de repuesto si ya no está. */
export function categoriaDe(categorias: readonly Categoria[]) {
  const porId = new Map(categorias.map((c) => [c.id, c]));
  return (e: Pick<Evento, "category_id">) => porId.get(e.category_id) ?? SIN_CATEGORIA;
}

export function armarAnio({
  anio,
  eventos,
  categorias,
  feriados,
  hoy,
}: {
  anio: number;
  eventos: readonly Evento[];
  categorias: readonly Categoria[];
  feriados: readonly Feriado[];
  hoy: string;
}): Mes[] {
  const inicio = fecha(anio, 1, 1);
  const fin = fecha(anio, 12, 31);
  const delAnio = eventos.filter((e) => e.starts_on <= fin && e.ends_on >= inicio);
  const categoria = categoriaDe(categorias);

  // Lo que va en el número de cada día, con su color: los nacionales y después
  // lo propio. Los nacionales toman el color de la categoría que los reclama.
  const colorNacional = categorias.find((c) => c.feriados_nacionales)?.color ?? COLOR_FERIADO;
  const marcas = new Map<string, Marca[]>();
  const numeros = new Map<string, string>();
  const anotar = (f: string, marca: Marca, color: string) => {
    const lista = marcas.get(f) ?? [];
    if (lista.some((m) => m.titulo === marca.titulo)) return;
    lista.push(marca);
    marcas.set(f, lista);
    if (!numeros.has(f)) numeros.set(f, color);
  };

  // Un feriado nacional es un día que no se trabaja, use la categoría que use:
  // es lo que es, y el gris de la planilla es justo para verlo.
  const noLaborables = new Set<string>();
  for (const f of feriados) {
    anotar(f.fecha, { titulo: f.nombre, rotulo: "Feriado" }, colorNacional);
    noLaborables.add(f.fecha);
  }

  const titulos = new Map<string, string[]>();
  for (const e of [...delAnio].sort(porInicio)) {
    const c = categoria(e);
    const desde = e.starts_on < inicio ? inicio : e.starts_on;
    const hasta = e.ends_on > fin ? fin : e.ends_on;
    for (const f of cadaDia(desde, hasta)) {
      if (c.no_laborable) noLaborables.add(f);
      if (esBarra(c.style)) titulos.set(f, [...(titulos.get(f) ?? []), e.title]);
      else anotar(f, { titulo: e.title, rotulo: c.name }, c.color);
    }
  }

  const barrasDelAnio = delAnio.filter((e) => esBarra(categoria(e).style));
  const carriles = asignarCarriles(barrasDelAnio);

  return MESES.map((nombre, mes) => {
    const n = diasDelMes(anio, mes + 1);
    const primero = fecha(anio, mes + 1, 1);
    const ultimo = fecha(anio, mes + 1, n);

    const dias: Dia[] = Array.from({ length: n }, (_, i) => {
      const f = fecha(anio, mes + 1, i + 1);
      const dow = diaSemana(f);
      const finde = dow === 0 || dow === 6;
      return {
        fecha: f,
        dia: i + 1,
        letra: LETRAS[dow],
        finde,
        marcas: marcas.get(f) ?? [],
        numero: numeros.get(f) ?? null,
        titulos: titulos.get(f) ?? [],
        noLaborable: finde || noLaborables.has(f),
        hoy: f === hoy,
        pasado: f < hoy,
      };
    });

    const barras: Barra[] = barrasDelAnio
      .filter((e) => e.starts_on <= ultimo && e.ends_on >= primero)
      .map((e) => {
        const desde = e.starts_on < primero ? primero : e.starts_on;
        const hasta = e.ends_on > ultimo ? ultimo : e.ends_on;
        const dias = diasEntre(desde, hasta) + 1;
        const c = categoria(e);
        return {
          key: `${e.id}:${mes}`,
          evento: e,
          estilo: c.style,
          color: c.color,
          fila: diasEntre(primero, desde),
          dias,
          carril: carriles.get(e.id) ?? 0,
          sigueArriba: e.starts_on < primero,
          sigueAbajo: e.ends_on > ultimo,
          pasada: e.ends_on < hoy,
          conTexto: [],
        };
      })
      // Las de adentro van después en el DOM, así se pintan encima.
      .sort((a, b) => a.carril - b.carril || a.fila - b.fila);

    // Qué filas de cada barra quedan a la vista: una de adentro se dibuja
    // encima y tapa el nombre de la de afuera en los días que comparten.
    for (const b of barras) {
      const tapadas = new Set<number>();
      for (const otra of barras) {
        if (otra.carril <= b.carril) continue;
        const desde = Math.max(otra.fila, b.fila);
        const hasta = Math.min(otra.fila + otra.dias, b.fila + b.dias);
        for (let f = desde; f < hasta; f++) tapadas.add(f - b.fila);
      }
      b.conTexto = Array.from({ length: b.dias }, (_, i) => i).filter((i) => !tapadas.has(i));
    }

    return { mes, nombre: capitalizar(nombre), dias, barras };
  });
}
