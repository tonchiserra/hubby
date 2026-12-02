import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  abrirMes,
  anchoParaLeer,
  columnas,
  lugarAlCostado,
  pesoParaAncho,
  sangria,
  type Plano,
} from "@/app/(app)/calendario/ancho";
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

describe("el mes abierto", () => {
  const barra = (key: string, fila: number, dias: number, carril: number): Plano => ({
    key,
    fila,
    dias,
    carril,
  });

  // Un cumpleaños y una cena el mismo día: en reposo la cena tapa entero al
  // cumpleaños. Los nombres miden 80 y 90 con su relleno.
  const cumple = barra("cumple", 4, 1, 0);
  const cena = barra("cena", 4, 1, 1);
  const nombres = new Map([
    ["cumple", 80],
    ["cena", 90],
  ]);

  it("lo de adentro se corre hasta después del nombre de lo de afuera", () => {
    expect(abrirMes([cumple, cena], nombres)).toEqual({
      cumple: sangria(0),
      // El borde de afuera y su nombre entero.
      cena: sangria(0) + 1 + 80,
    });
  });

  it("lo que no se pisa con nada no se mueve", () => {
    const sola = barra("sola", 20, 3, 1);
    expect(abrirMes([cumple, cena, sola], nombres).sola).toBe(sangria(1));
  });

  it("con tres carriles, cada uno después del de afuera", () => {
    const viaje = barra("viaje", 0, 10, 0);
    const esqui = barra("esqui", 2, 3, 1);
    const cerro = barra("cerro", 3, 1, 2);
    const medidas = new Map([
      ["viaje", 100],
      ["esqui", 40],
      ["cerro", 60],
    ]);
    const x = abrirMes([cerro, viaje, esqui], medidas);
    expect(x.esqui).toBe(x.viaje + 1 + 100);
    expect(x.cerro).toBe(x.esqui + 1 + 40);
  });

  it("pide el ancho de capa para leer todo, el de adentro incluido", () => {
    const x = abrirMes([cumple, cena], nombres);
    // La cena termina con su borde, su nombre y su sangría del otro lado.
    expect(anchoParaLeer([cumple, cena], nombres, x)).toBe(x.cena + 2 + 90 + sangria(1));
  });

  it("si entra, cada uno va donde pide", () => {
    const pedido = abrirMes([cumple, cena], nombres);
    const capa = anchoParaLeer([cumple, cena], nombres, pedido);
    expect(abrirMes([cumple, cena], nombres, capa)).toEqual(pedido);
  });

  it("un nombre de afuera larguísimo no deja sin lugar al de adentro", () => {
    const largo = new Map([
      ["cumple", 900],
      ["cena", 90],
    ]);
    // La capa no llega: la cena arranca a la mitad y el cumpleaños se corta ahí.
    expect(abrirMes([cumple, cena], largo, 200).cena).toBe(100);
  });

  it("el nombre tapado llega hasta donde empieza lo de adentro, solo en los días que comparten", () => {
    const viaje = barra("viaje", 0, 10, 0);
    const parada = barra("parada", 2, 3, 1);
    const x = { viaje: 3, parada: 104 };
    expect([...lugarAlCostado(viaje, [viaje, parada], x)]).toEqual([
      [2, 100],
      [3, 100],
      [4, 100],
    ]);
    // Lo de adentro no tiene nada encima.
    expect(lugarAlCostado(parada, [viaje, parada], x).size).toBe(0);
  });
});
