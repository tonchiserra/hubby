import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { anchoParaLineas, columnas, pesoParaAncho } from "@/app/(app)/calendario/ancho";
import {
  CATEGORIAS_INICIALES,
  PALETA,
  contraste,
  describirCategoria,
  esColor,
  legibleSobre,
  pintura,
} from "@/app/(app)/calendario/categorias";

describe("colores de las categorías", () => {
  it("acepta lo mismo que la base: la paleta o un hexadecimal en minúscula", () => {
    expect(esColor("oceano")).toBe(true);
    expect(esColor("#e0a800")).toBe(true);
    expect(esColor("#E0A800")).toBe(false);
    expect(esColor("rojo")).toBe(false);
    expect(esColor("#e0a80")).toBe(false);
  });

  it("un color propio se corrige para leerse sobre la tarjeta clara y la oscura", () => {
    // Un amarillo tal cual sobre blanco no llega ni a 2:1.
    expect(contraste("#f5c400", "#ffffff")).toBeLessThan(2);
    for (const color of ["#f5c400", "#00e5ff", "#1a1a6e", "#808080"]) {
      expect(contraste(legibleSobre(color, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contraste(legibleSobre(color, "#1c191a"), "#1c191a")).toBeGreaterThanOrEqual(4.5);
    }
    // Uno que ya se lee no se toca.
    expect(legibleSobre("#4a7a5b", "#ffffff")).toBe("#4a7a5b");
  });

  it("la paleta sale de sus tokens; el salvia, de los del acento", () => {
    expect(pintura("oceano")).toEqual({ "--cat": "var(--paleta-oceano)" });
    expect(pintura("salvia")).toMatchObject({
      "--cat": "var(--accent)",
      "--cat-lavado": "var(--accent-wash)",
    });
  });

  it("sobre un color propio claro la barra sólida escribe en negro, sobre uno oscuro en blanco", () => {
    expect(pintura("#f5c400")).toMatchObject({ "--cat": "#f5c400", "--cat-tinta": "var(--color-negro)" });
    expect(pintura("#1a1a6e")).toMatchObject({ "--cat-tinta": "var(--color-blanco)" });
    expect(String((pintura("#f5c400") as Record<string, string>)["--cat-texto"])).toMatch(
      /^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/,
    );
  });

  it("cada color de la paleta tiene su versión oscura en globals.css", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const oscuro = css.slice(css.indexOf(".dark {"));
    for (const { value } of PALETA) {
      expect(css).toContain(`--paleta-${value}:`);
      // El salvia y el gris salen de tokens que el oscuro ya redefine.
      if (value !== "salvia" && value !== "gris") expect(oscuro).toContain(`--paleta-${value}:`);
    }
  });

  it("describe lo que hace la categoría, no solo cómo se ve", () => {
    expect(describirCategoria({ style: "contorno", no_laborable: true, feriados_nacionales: false })).toBe(
      "Contorno · no se trabaja",
    );
    expect(describirCategoria({ style: "numero", no_laborable: true, feriados_nacionales: true })).toBe(
      "En el número del día · no se trabaja · la usan los feriados nacionales",
    );
  });
});

describe("categorías iniciales", () => {
  it("son las mismas que creó la migración para los usuarios que ya estaban", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261129140000_calendario_categorias.sql"),
      "utf8",
    );
    const filas = [
      ...sql.matchAll(/\('([^']+)',\s*'([^']+)',\s*'([^']+)',\s*(true|false),\s*(true|false),\s*(\d+)\)/g),
    ].map(([, name, color, style, noLab, fer, pos]) => ({
      name,
      color,
      style,
      no_laborable: noLab === "true",
      feriados_nacionales: fer === "true",
      position: Number(pos),
    }));
    expect(filas).toEqual(CATEGORIAS_INICIALES);
  });

  it("una sola reclama los feriados nacionales", () => {
    expect(CATEGORIAS_INICIALES.filter((c) => c.feriados_nacionales)).toHaveLength(1);
  });
});

describe("el mes que se ensancha", () => {
  it("alcanza con que entre en los renglones que tiene, no en uno solo", () => {
    // "Vacaciones en Atacama": 60 + 12 + 50, con espacios de 3.
    const palabras = [60, 12, 50];
    expect(anchoParaLineas(palabras, 3, 1)).toBeCloseTo(128, 0);
    // En dos renglones: "Vacaciones" y "en Atacama" (65), que es menos que
    // "Vacaciones en" (75) arriba.
    expect(anchoParaLineas(palabras, 3, 2)).toBeCloseTo(65, 0);
    // Con tres, manda la palabra más larga: menos no se puede sin partirla.
    expect(anchoParaLineas(palabras, 3, 3)).toBe(60);
    expect(anchoParaLineas([], 3, 2)).toBe(0);
  });

  it("le da a la columna el peso justo para el ancho que pide", () => {
    // Doce columnas de 100 en 1200: para medir 150, las otras once se reparten 1050.
    const peso = pesoParaAncho(150, 1200, 12);
    expect((1200 * peso) / (peso + 11)).toBeCloseTo(150, 5);
    // Si ya entra, no crece.
    expect(pesoParaAncho(90, 1200, 12)).toBe(1);
  });

  it("no aplasta al resto del año por un nombre larguísimo", () => {
    const peso = pesoParaAncho(5000, 1200, 12);
    const otras = 1200 / (peso + 11);
    expect(otras).toBeCloseTo(60, 5); // el 60% de 100
  });

  it("arma las columnas siempre en fr, también en reposo, para poder animarlas", () => {
    expect(columnas(0, 3, null)).toBe("minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)");
    expect(columnas(6, 3, { mes: 7, peso: 1.23456 })).toBe(
      "minmax(0,1fr) minmax(0,1.235fr) minmax(0,1fr)",
    );
    // El mes ensanchado es de la otra mitad: esta queda igual.
    expect(columnas(0, 2, { mes: 7, peso: 2 })).toBe("minmax(0,1fr) minmax(0,1fr)");
  });
});
