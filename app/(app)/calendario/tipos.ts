import type { EventKind } from "@/lib/supabase/types";

/**
 * Los tipos de fecha, como en la leyenda de la planilla: Feriado, Confirmado,
 * Posible e IG-Day. El IG-Day se generalizó a "Día libre" -cualquier día que
 * no se trabaja sin ser feriado- y se sumó la nota, que en la planilla era el
 * texto gris chiquito sin color ("Inicio Black Friday").
 */
export const TIPOS: readonly {
  value: EventKind;
  label: string;
  ayuda: string;
  /** Placeholder del nombre: un ejemplo dice más que una instrucción. */
  ejemplo: string;
}[] = [
  {
    value: "confirmado",
    label: "Confirmado",
    ayuda: "Un plan cerrado: el viaje, el recital, el turno.",
    ejemplo: "Bariloche",
  },
  {
    value: "posible",
    label: "Posible",
    ayuda: "Todavía no está decidido. Se ve punteado hasta que lo confirmes.",
    ejemplo: "Vacaciones en Chile",
  },
  {
    value: "libre",
    label: "Día libre",
    ayuda: "Un día que no trabajás sin ser feriado, como un IG-Day.",
    ejemplo: "IG-Day",
  },
  {
    value: "feriado",
    label: "Feriado",
    ayuda: "Uno que no está en la lista nacional. Los nacionales ya aparecen solos.",
    ejemplo: "Nochebuena",
  },
  {
    value: "nota",
    label: "Nota",
    ayuda: "Una fecha para tener presente, sin plan detrás.",
    ejemplo: "Inicio Black Friday",
  },
];

export const ETIQUETA = Object.fromEntries(TIPOS.map((t) => [t.value, t.label])) as Record<
  EventKind,
  string
>;

/**
 * Cómo se pinta cada tipo, con un solo acento: la regla de hubby es que el
 * color marca pertenencia y el relleno marca el estado. Lo decidido es
 * sólido, lo posible es lavado y punteado, el día libre es solo el contorno y
 * la nota es papel. Lo usan la barra, la leyenda y las muestras de las listas,
 * así que una fecha se ve igual en todos lados.
 */
export const ESTILO: Record<EventKind, string> = {
  confirmado: "bg-accent text-accent-ink border-accent",
  posible: "bg-accent-wash text-accent border-accent border-dashed",
  libre: "bg-card text-accent border-accent",
  nota: "bg-card text-ink-soft border-line-strong",
  // El feriado propio no es una barra: pinta el número del día. Esta es su
  // muestra en las listas y en la leyenda, igual que la casilla del número.
  feriado: "bg-accent-wash text-accent border-accent-wash",
};

/**
 * Lo que ya pasó se apaga, como el gris oscuro de los días vividos en la
 * planilla, pero hacia el lavado y no hacia lo oscuro: en hubby no hay bloques
 * negros. Es la regla de siempre -sólido reclama, lavado ya está resuelto- y
 * sin transparencia, que dejaba ver lo de abajo y volvía ilegible el texto.
 */
export const ESTILO_PASADO: Record<EventKind, string> = {
  confirmado: "bg-accent-wash-strong text-accent border-accent-wash-strong",
  posible: "bg-card text-accent/75 border-accent/45 border-dashed",
  libre: "bg-card text-accent/75 border-accent/45",
  nota: "bg-card text-ink-faint border-line",
  feriado: "bg-accent-wash text-accent border-accent-wash",
};
