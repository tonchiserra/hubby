import type { CSSProperties } from "react";
import type { CalendarCategory, CategoryStyle } from "@/lib/supabase/types";

/**
 * Las categorías del calendario: qué es cada fecha y cómo se pinta. Las crea y
 * las edita el usuario; antes eran cinco tipos fijos en el código.
 *
 * Sin `server-only` ni `use client`: lo usan la pantalla, el editor y la
 * consulta que crea las iniciales.
 */

export type Categoria = Pick<
  CalendarCategory,
  "id" | "name" | "color" | "style" | "no_laborable" | "feriados_nacionales" | "position"
>;

/**
 * La paleta. Cada color tiene su versión para el oscuro en globals.css
 * (`--paleta-*`) y todos pasan AA con texto blanco encima en el claro y con
 * texto oscuro en el oscuro, así que sirven igual para una barra sólida que
 * para un nombre escrito sobre la tarjeta. El salvia es el acento de la app.
 */
export const PALETA = [
  { value: "salvia", label: "Salvia" },
  { value: "oceano", label: "Océano" },
  { value: "indigo", label: "Índigo" },
  { value: "ciruela", label: "Ciruela" },
  { value: "rosa", label: "Rosa" },
  { value: "ocre", label: "Ocre" },
  { value: "pizarra", label: "Pizarra" },
  { value: "gris", label: "Gris" },
] as const;

export type PaletaColor = (typeof PALETA)[number]["value"];

export const ESTILOS: readonly { value: CategoryStyle; label: string; ayuda: string }[] = [
  { value: "solido", label: "Sólido", ayuda: "Una barra llena, para lo que ya está decidido." },
  {
    value: "punteado",
    label: "Punteado",
    ayuda: "Lavado y con borde punteado, para lo que todavía no está cerrado.",
  },
  { value: "contorno", label: "Contorno", ayuda: "Solo el borde: se ve sin pesar tanto." },
  {
    value: "texto",
    label: "Solo texto",
    ayuda: "El nombre en color, con un borde gris que marca los días.",
  },
  {
    value: "numero",
    label: "En el número",
    ayuda: "Sin barra: pinta el número del día, como un feriado.",
  },
];

const ESTILO_CORTO: Record<CategoryStyle, string> = {
  solido: "Barra sólida",
  punteado: "Barra punteada",
  contorno: "Contorno",
  texto: "Solo texto",
  numero: "En el número del día",
};

/**
 * Las cinco de siempre, para un usuario que abre el calendario por primera
 * vez. Repite la lista de la migración 20261129140000_calendario_categorias.sql,
 * que se las creó a los usuarios que ya existían: si cambia una, cambia la otra.
 */
export const CATEGORIAS_INICIALES: readonly Omit<Categoria, "id">[] = [
  {
    name: "Confirmado",
    color: "salvia",
    style: "solido",
    no_laborable: false,
    feriados_nacionales: false,
    position: 0,
  },
  {
    name: "Posible",
    color: "salvia",
    style: "punteado",
    no_laborable: false,
    feriados_nacionales: false,
    position: 1,
  },
  {
    name: "Día libre",
    color: "salvia",
    style: "contorno",
    no_laborable: true,
    feriados_nacionales: false,
    position: 2,
  },
  {
    name: "Feriado",
    color: "salvia",
    style: "numero",
    no_laborable: true,
    feriados_nacionales: true,
    position: 3,
  },
  {
    name: "Nota",
    color: "gris",
    style: "texto",
    no_laborable: false,
    feriados_nacionales: false,
    position: 4,
  },
];

/**
 * Para una fecha cuya categoría no está -la borró otra pestaña, o se está
 * borrando-: se ve discreta en vez de romper la grilla.
 */
export const SIN_CATEGORIA: Categoria = {
  id: "",
  name: "Sin categoría",
  color: "gris",
  style: "texto",
  no_laborable: false,
  feriados_nacionales: false,
  position: 0,
};

/** El color de los feriados nacionales si ninguna categoría los reclama. */
export const COLOR_FERIADO = "salvia";

export const MAX_NOMBRE = 40;

const ESTILOS_VALIDOS = new Set<string>(ESTILOS.map((e) => e.value));
export const esEstilo = (s: string): s is CategoryStyle => ESTILOS_VALIDOS.has(s);

export const esDePaleta = (c: string): c is PaletaColor => PALETA.some((p) => p.value === c);
export const esHex = (c: string) => /^#[0-9a-f]{6}$/.test(c);
/** Lo mismo que acepta la base: una de la paleta o un hexadecimal en minúscula. */
export const esColor = (c: string) => esDePaleta(c) || esHex(c);

/** "Barra sólida · no se trabaja": lo que hace la categoría, para las listas. */
export function describirCategoria(c: Pick<Categoria, "style" | "no_laborable" | "feriados_nacionales">) {
  return [
    ESTILO_CORTO[c.style],
    ...(c.no_laborable ? ["no se trabaja"] : []),
    ...(c.feriados_nacionales ? ["la usan los feriados nacionales"] : []),
  ].join(" · ");
}

// --- Color -----------------------------------------------------------------

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
}

const aHex = (c: readonly number[]) =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Luminancia relativa de WCAG. */
function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string): number {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/**
 * El color más parecido a `hex` que se lee como texto sobre `fondo` (AA,
 * 4.5:1): lo oscurece sobre un fondo claro y lo aclara sobre uno oscuro, de a
 * poco, hasta que alcanza. Un amarillo elegido a mano escrito tal cual sobre
 * blanco no se lee.
 */
export function legibleSobre(hex: string, fondo: string): string {
  const destino = luminancia(fondo) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  const base = rgb(hex);
  for (let t = 0; t <= 1; t += 0.05) {
    const c = aHex(base.map((v, i) => v + (destino[i] - v) * t));
    if (contraste(c, fondo) >= 4.5) return c;
  }
  return aHex(destino);
}

/**
 * Los fondos sobre los que se escribe el nombre de una categoría: la tarjeta
 * del claro y la del oscuro (`--card` en globals.css). Están acá porque el
 * contraste de un color propio se calcula antes de pintarlo.
 */
const CARD_CLARO = "#ffffff";
const CARD_OSCURO = "#1c191a";

/**
 * Las variables con que se pinta una categoría. Van con la clase `cat` y un
 * `data-estilo` (ver globals.css): la clase deriva el lavado, el borde de lo
 * que ya pasó y el resto a partir de `--cat`.
 *
 * Los de la paleta salen de sus tokens, que ya cambian con el tema. Un color
 * propio no tiene versión oscura: se usa tal cual de relleno, y el texto se
 * corrige para cada fondo con `light-dark()`.
 */
export function pintura(color: string): CSSProperties {
  if (color === "salvia") {
    // El salvia es el acento: con sus lavados exactos, las categorías
    // iniciales se ven igual que los tipos fijos de antes.
    return {
      "--cat": "var(--accent)",
      "--cat-lavado": "var(--accent-wash)",
      "--cat-fuerte": "var(--accent-wash-strong)",
      "--cat-tinta": "var(--accent-ink)",
    } as CSSProperties;
  }
  if (esDePaleta(color)) return { "--cat": `var(--paleta-${color})` } as CSSProperties;
  if (!esHex(color)) return pintura(SIN_CATEGORIA.color);

  const blanco = contraste(color, "#ffffff");
  const negro = contraste(color, "#231f20");
  return {
    "--cat": color,
    "--cat-texto": `light-dark(${legibleSobre(color, CARD_CLARO)}, ${legibleSobre(color, CARD_OSCURO)})`,
    "--cat-tinta": blanco >= negro ? "var(--color-blanco)" : "var(--color-negro)",
  } as CSSProperties;
}
