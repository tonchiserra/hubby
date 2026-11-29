import { describe, expect, it } from "vitest";
import { buildCalendarSummary, juntarFeriados } from "@/app/(app)/calendario/summary";
import { parsearFeriados } from "@/app/(app)/calendario/feriados";

const hoy = "2026-11-29"; // domingo

describe("buildCalendarSummary", () => {
  it("sin nada por delante queda callado", () => {
    const s = buildCalendarSummary({ hoy, proximos: [] });
    expect(s).toEqual({ urgency: 0, detail: "Nada por delante", preview: [] });
  });

  it("descarta lo que ya terminó", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [{ titulo: "Muela de juicio", desde: "2026-11-20", hasta: "2026-11-20" }],
    });
    expect(s.detail).toBe("Nada por delante");
  });

  it("lo lejano se muestra pero no reclama", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [
        { titulo: "Atacama", desde: "2026-12-13", hasta: "2026-12-18" },
        { titulo: "Santiago Chile", desde: "2026-12-07", hasta: "2026-12-12" },
      ],
    });
    expect(s.urgency).toBe(0);
    expect(s.detail).toBe("Nada esta semana");
    expect(s.preview).toEqual(["Lun 7 dic · Santiago Chile", "Dom 13 dic · Atacama"]);
  });

  it("reclama lo que pasa esta semana: hoy y los seis días que siguen", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [
        { titulo: "Cumple de Juli", desde: "2026-11-29", hasta: "2026-11-29" },
        { titulo: "Fin Black Friday", desde: "2026-12-03", hasta: "2026-12-03" },
        // Del domingo 29, el último día de la semana es el sábado 5; el 6 ya
        // queda afuera aunque dure dos semanas.
        { titulo: "Vacaciones", desde: "2026-12-05", hasta: "2026-12-20" },
        { titulo: "Santiago Chile", desde: "2026-12-06", hasta: "2026-12-12" },
      ],
    });
    expect(s.urgency).toBe(3);
    expect(s.detail).toBe("3 fechas esta semana");
    expect(s.preview).toEqual([
      "Hoy · Cumple de Juli",
      "Jue 3 dic · Fin Black Friday",
      "Sáb 5 dic · Vacaciones",
    ]);
  });

  it("lo que ya empezó y sigue es de hoy", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [
        { titulo: "Evento", desde: "2026-11-27", hasta: "2026-11-30" },
        { titulo: "Spa", desde: "2026-11-30", hasta: "2026-11-30" },
      ],
    });
    expect(s.urgency).toBe(2);
    expect(s.detail).toBe("2 fechas esta semana");
    expect(s.preview).toEqual(["Hoy · Evento", "Mañana · Spa"]);
  });

  it("una sola fecha va en singular", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [{ titulo: "Spa", desde: "2026-11-30", hasta: "2026-11-30" }],
    });
    expect(s.detail).toBe("1 fecha esta semana");
  });

  it("lo del año que viene lleva el año", () => {
    const s = buildCalendarSummary({
      hoy: "2026-12-30",
      proximos: [{ titulo: "Carnaval", desde: "2027-02-08", hasta: "2027-02-09" }],
    });
    expect(s.preview).toEqual(["Lun 8 feb 2027 · Carnaval"]);
  });

  it("no repite líneas: la tarjeta las usa de key", () => {
    const s = buildCalendarSummary({
      hoy,
      proximos: [
        { titulo: "Cena", desde: "2026-12-24", hasta: "2026-12-24" },
        { titulo: "Cena", desde: "2026-12-24", hasta: "2026-12-24" },
      ],
    });
    expect(s.preview).toEqual(["Jue 24 dic · Cena"]);
  });
});

describe("juntarFeriados", () => {
  it("los dos días de Carnaval son uno solo", () => {
    expect(
      juntarFeriados([
        { fecha: "2026-02-17", nombre: "Carnaval" },
        { fecha: "2026-02-16", nombre: "Carnaval" },
        { fecha: "2026-03-24", nombre: "Día de la Memoria" },
      ]),
    ).toEqual([
      { titulo: "Carnaval", desde: "2026-02-16", hasta: "2026-02-17" },
      { titulo: "Día de la Memoria", desde: "2026-03-24", hasta: "2026-03-24" },
    ]);
  });

  it("el mismo nombre en días separados no se junta", () => {
    expect(
      juntarFeriados([
        { fecha: "2026-03-23", nombre: "Puente turístico no laborable" },
        { fecha: "2026-07-10", nombre: "Puente turístico no laborable" },
      ]),
    ).toHaveLength(2);
  });
});

describe("parsearFeriados", () => {
  it("toma fecha y nombre, ordenados", () => {
    expect(
      parsearFeriados(
        [
          { fecha: "2026-12-25", tipo: "inamovible", nombre: "Navidad" },
          { fecha: "2026-01-01", tipo: "inamovible", nombre: " Año  nuevo " },
        ],
        2026,
      ),
    ).toEqual([
      { fecha: "2026-01-01", nombre: "Año nuevo" },
      { fecha: "2026-12-25", nombre: "Navidad" },
    ]);
  });

  it("descarta filas rotas y de otro año sin tirar el resto", () => {
    expect(
      parsearFeriados(
        [
          null,
          "Navidad",
          { fecha: "2026-02-30", nombre: "Imposible" },
          { fecha: "2027-01-01", nombre: "Año nuevo" },
          { fecha: "2026-05-25", nombre: "" },
          { fecha: "2026-05-01", nombre: 5 },
          { fecha: "2026-07-09", nombre: "Día de la Independencia" },
        ],
        2026,
      ),
    ).toEqual([{ fecha: "2026-07-09", nombre: "Día de la Independencia" }]);
  });

  it("una respuesta que no es lista es una falla, no un año vacío", () => {
    expect(parsearFeriados({ error: "Not found" }, 2026)).toBeNull();
  });
});
