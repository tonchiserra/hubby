import type { CalendarEvent, EventKind } from "@/lib/supabase/types";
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

export type Evento = Pick<CalendarEvent, "id" | "title" | "kind" | "starts_on" | "ends_on">;

/** Un feriado nacional, como lo trae `feriados.ts`. */
export type Feriado = { fecha: string; nombre: string };

export type Dia = {
  fecha: string;
  /** 1 a 31. */
  dia: number;
  /** La inicial del día de la semana: D L M M J V S. */
  letra: string;
  finde: boolean;
  /** Nombres de lo que lo hace feriado: los nacionales y los propios. */
  feriados: string[];
  /** Hay un día libre cargado que lo cubre. */
  libre: boolean;
  /**
   * Lo que se dibuja como barra ese día, de afuera hacia adentro. Las barras
   * son decorado para el lector de pantalla: el día se anuncia con esto.
   */
  titulos: string[];
  /**
   * Fin de semana, feriado o día libre: los que se pintan de gris. Juntarlos es
   * lo que hace que un fin de semana largo se lea de un vistazo, como un bloque.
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
   * Cuántas filas tiene para escribir su nombre antes de que empiece una barra
   * de adentro que lo taparía. 0 si la de adentro arranca el mismo día.
   */
  filasLibres: number;
};

export type Mes = {
  /** 0 a 11. */
  mes: number;
  nombre: string;
  dias: Dia[];
  barras: Barra[];
};

/**
 * Los feriados propios no se dibujan como barra: pintan el día igual que uno
 * nacional, que es lo que son. El resto sí.
 */
export const esBarra = (kind: EventKind) => kind !== "feriado";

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
export function asignarCarriles(eventos: readonly Evento[]): Map<string, number> {
  const finDeCarril: string[] = [];
  const carriles = new Map<string, number>();

  for (const e of eventos.filter((e) => esBarra(e.kind)).sort(porInicio)) {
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

export function armarAnio({
  anio,
  eventos,
  feriados,
  hoy,
}: {
  anio: number;
  eventos: readonly Evento[];
  feriados: readonly Feriado[];
  hoy: string;
}): Mes[] {
  const inicio = fecha(anio, 1, 1);
  const fin = fecha(anio, 12, 31);
  const delAnio = eventos.filter((e) => e.starts_on <= fin && e.ends_on >= inicio);

  // Nombres de feriado por fecha: los nacionales y después los propios.
  const nombres = new Map<string, string[]>();
  const anotar = (f: string, nombre: string) => {
    const lista = nombres.get(f) ?? [];
    if (!lista.includes(nombre)) lista.push(nombre);
    nombres.set(f, lista);
  };
  for (const f of feriados) anotar(f.fecha, f.nombre);

  const libres = new Set<string>();
  const titulos = new Map<string, string[]>();
  for (const e of [...delAnio].sort(porInicio)) {
    const desde = e.starts_on < inicio ? inicio : e.starts_on;
    const hasta = e.ends_on > fin ? fin : e.ends_on;
    for (const f of cadaDia(desde, hasta)) {
      if (e.kind === "feriado") {
        anotar(f, e.title);
        continue;
      }
      if (e.kind === "libre") libres.add(f);
      titulos.set(f, [...(titulos.get(f) ?? []), e.title]);
    }
  }

  const carriles = asignarCarriles(delAnio);

  return MESES.map((nombre, mes) => {
    const n = diasDelMes(anio, mes + 1);
    const primero = fecha(anio, mes + 1, 1);
    const ultimo = fecha(anio, mes + 1, n);

    const dias: Dia[] = Array.from({ length: n }, (_, i) => {
      const f = fecha(anio, mes + 1, i + 1);
      const dow = diaSemana(f);
      const finde = dow === 0 || dow === 6;
      const feriadosDelDia = nombres.get(f) ?? [];
      const libre = libres.has(f);
      return {
        fecha: f,
        dia: i + 1,
        letra: LETRAS[dow],
        finde,
        feriados: feriadosDelDia,
        libre,
        titulos: titulos.get(f) ?? [],
        noLaborable: finde || libre || feriadosDelDia.length > 0,
        hoy: f === hoy,
        pasado: f < hoy,
      };
    });

    const barras: Barra[] = delAnio
      .filter((e) => esBarra(e.kind) && e.starts_on <= ultimo && e.ends_on >= primero)
      .map((e) => {
        const desde = e.starts_on < primero ? primero : e.starts_on;
        const hasta = e.ends_on > ultimo ? ultimo : e.ends_on;
        const dias = diasEntre(desde, hasta) + 1;
        return {
          key: `${e.id}:${mes}`,
          evento: e,
          fila: diasEntre(primero, desde),
          dias,
          carril: carriles.get(e.id) ?? 0,
          sigueArriba: e.starts_on < primero,
          sigueAbajo: e.ends_on > ultimo,
          pasada: e.ends_on < hoy,
          filasLibres: dias,
        };
      })
      // Las de adentro van después en el DOM, así se pintan encima.
      .sort((a, b) => a.carril - b.carril || a.fila - b.fila);

    // El nombre de una barra larga puede ocupar varios renglones, pero no
    // más allá de donde empieza una barra de adentro: "Santiago Chile" partido
    // en dos quedaba con "Chile" debajo de "Viña del Mar".
    for (const b of barras) {
      for (const otra of barras) {
        if (otra.carril <= b.carril) continue;
        if (otra.fila < b.fila || otra.fila >= b.fila + b.dias) continue;
        b.filasLibres = Math.min(b.filasLibres, otra.fila - b.fila);
      }
    }

    return { mes, nombre: capitalizar(nombre), dias, barras };
  });
}
