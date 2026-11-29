import { describe, expect, it } from "vitest";
import {
  describirRango,
  diaSemana,
  diasEntre,
  duracion,
  esFechaValida,
  fechaCorta,
  fechaLarga,
  sumarDias,
} from "@/app/(app)/calendario/fechas";
import {
  armarAnio,
  asignarCarriles,
  delDia,
  type Evento,
} from "@/app/(app)/calendario/grilla";
import { CATEGORIAS_INICIALES, type Categoria } from "@/app/(app)/calendario/categorias";

// Las iniciales, con el nombre del tipo de antes como id: así los casos de la
// planilla se leen igual que cuando eran tipos fijos.
const IDS = ["confirmado", "posible", "libre", "feriado", "nota"];
const CATEGORIAS: Categoria[] = CATEGORIAS_INICIALES.map((c, i) => ({ ...c, id: IDS[i] }));

const ev = (
  id: string,
  starts_on: string,
  ends_on: string,
  category_id = "confirmado",
  title = id,
): Evento => ({ id, title, category_id, starts_on, ends_on });

describe("fechas", () => {
  it("cuenta días sin depender de la zona del que corre", () => {
    expect(diaSemana("2026-12-07")).toBe(1); // lunes
    expect(diaSemana("2026-02-14")).toBe(6); // sábado
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2028-03-01", -1)).toBe("2028-02-29");
    expect(diasEntre("2026-12-05", "2026-12-20")).toBe(15);
  });

  it("solo acepta días que existen", () => {
    expect(esFechaValida("2026-02-28")).toBe(true);
    expect(esFechaValida("2026-02-29")).toBe(false);
    expect(esFechaValida("2028-02-29")).toBe(true);
    expect(esFechaValida("2026-13-01")).toBe(false);
    expect(esFechaValida("2026-1-01")).toBe(false);
    expect(esFechaValida("")).toBe(false);
  });

  it("escribe las fechas como se dicen, con el año solo si hace falta", () => {
    expect(fechaLarga("2026-12-07")).toBe("lunes 7 de diciembre");
    expect(fechaLarga("2027-01-04", 2026)).toBe("lunes 4 de enero de 2027");
    expect(fechaCorta("2026-12-07", 2026)).toBe("lun 7 dic");
    expect(fechaCorta("2027-01-04", 2026)).toBe("lun 4 ene 2027");
  });

  it("describe rangos de un día, de un mes y que cruzan de mes o de año", () => {
    expect(describirRango("2026-06-30", "2026-06-30", 2026)).toBe("30 jun");
    expect(describirRango("2026-04-03", "2026-04-12", 2026)).toBe("3 – 12 abr");
    expect(describirRango("2026-11-28", "2026-12-03", 2026)).toBe("28 nov – 3 dic");
    expect(describirRango("2027-04-03", "2027-04-12", 2026)).toBe("3 – 12 abr 2027");
    expect(describirRango("2026-12-28", "2027-01-03", 2026)).toBe(
      "28 dic 2026 – 3 ene 2027",
    );
    expect(duracion("2026-04-03", "2026-04-12")).toBe("10 días");
    expect(duracion("2026-06-30", "2026-06-30")).toBe("1 día");
  });
});

describe("asignarCarriles", () => {
  it("lo que no se pisa va a todo el ancho", () => {
    const c = asignarCarriles([
      ev("bariloche", "2026-04-03", "2026-04-12"),
      ev("colapinto", "2026-04-26", "2026-04-26"),
    ]);
    expect(c.get("bariloche")).toBe(0);
    expect(c.get("colapinto")).toBe(0);
  });

  it("un viaje con paradas: lo largo afuera, las paradas adentro", () => {
    // El viaje a Chile de la planilla: posible del 5 al 20, con Santiago,
    // Viña del Mar, Atacama y un recital confirmado en el medio.
    const c = asignarCarriles([
      ev("doomsday", "2026-12-17", "2026-12-17"),
      ev("atacama", "2026-12-13", "2026-12-18", "posible"),
      ev("vina", "2026-12-08", "2026-12-08", "posible"),
      ev("santiago", "2026-12-07", "2026-12-12", "posible"),
      ev("chile", "2026-12-05", "2026-12-20", "posible"),
    ]);
    expect(c.get("chile")).toBe(0);
    expect(c.get("santiago")).toBe(1);
    expect(c.get("vina")).toBe(2);
    // Santiago terminó el 12: Atacama reusa su carril.
    expect(c.get("atacama")).toBe(1);
    expect(c.get("doomsday")).toBe(2);
  });

  it("si empiezan el mismo día, el más largo queda afuera", () => {
    const c = asignarCarriles([
      ev("spa", "2026-11-11", "2026-11-11"),
      ev("evento", "2026-11-11", "2026-11-13"),
    ]);
    expect(c.get("evento")).toBe(0);
    expect(c.get("spa")).toBe(1);
  });

});

describe("armarAnio", () => {
  const base = { anio: 2026, hoy: "2026-11-29", feriados: [], categorias: CATEGORIAS };

  it("lo que va en el número no ocupa carril: pinta el día", () => {
    const dic = armarAnio({
      ...base,
      eventos: [
        ev("nochebuena", "2026-12-24", "2026-12-24", "feriado", "Nochebuena"),
        ev("cena", "2026-12-24", "2026-12-24"),
      ],
    })[11];
    expect(dic.barras.map((b) => [b.evento.id, b.carril])).toEqual([["cena", 0]]);
    expect(dic.dias[23].marcas).toEqual([{ titulo: "Nochebuena", rotulo: "Feriado" }]);
    expect(dic.dias[23].numero).toBe("salvia");
  });

  it("arma doce meses con sus días y su inicial", () => {
    const meses = armarAnio({ ...base, eventos: [] });
    expect(meses).toHaveLength(12);
    expect(meses.map((m) => m.dias.length)).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
    expect(meses[0].nombre).toBe("Enero");
    // El 1 de enero de 2026 fue jueves, como en la planilla.
    expect(meses[0].dias[0].letra).toBe("J");
  });

  it("gris es no laborable: fin de semana, feriado o día libre", () => {
    const meses = armarAnio({
      ...base,
      feriados: [{ fecha: "2026-12-08", nombre: "Inmaculada Concepción" }],
      eventos: [
        ev("nochebuena", "2026-12-24", "2026-12-24", "feriado", "Nochebuena"),
        ev("igday", "2026-12-30", "2026-12-30", "libre", "IG-Day"),
      ],
    });
    const dic = meses[11].dias;
    const dia = (n: number) => dic[n - 1];

    expect(dia(5).finde).toBe(true); // sábado
    expect(dia(5).noLaborable).toBe(true);
    expect(dia(9).noLaborable).toBe(false); // miércoles común
    expect(dia(8).marcas.map((m) => m.titulo)).toEqual(["Inmaculada Concepción"]);
    expect(dia(8).noLaborable).toBe(true);
    expect(dia(24).marcas.map((m) => m.titulo)).toEqual(["Nochebuena"]);
    expect(dia(24).noLaborable).toBe(true);
    expect(dia(30).noLaborable).toBe(true); // el día libre es una barra que no se trabaja
    expect(dia(30).titulos).toEqual(["IG-Day"]);
  });

  it("cada barra lleva el estilo y el color de su categoría", () => {
    const [bariloche, posible] = armarAnio({
      ...base,
      eventos: [
        ev("bariloche", "2026-04-03", "2026-04-12"),
        ev("chile", "2026-04-20", "2026-04-22", "posible"),
      ],
    })[3].barras;
    expect(bariloche).toMatchObject({ estilo: "solido", color: "salvia" });
    expect(posible).toMatchObject({ estilo: "punteado", color: "salvia" });
  });

  it("una categoría propia en el número pinta el día con su color y lo nombra", () => {
    const cumple: Categoria = {
      id: "cumple",
      name: "Cumpleaños",
      color: "#e0a800",
      style: "numero",
      no_laborable: false,
      feriados_nacionales: false,
      position: 5,
    };
    const jun = armarAnio({
      ...base,
      categorias: [...CATEGORIAS, cumple],
      eventos: [ev("mio", "2026-06-30", "2026-06-30", "cumple", "Mi cumple")],
    })[5];
    const dia = jun.dias[29];
    expect(jun.barras).toEqual([]);
    expect(dia.numero).toBe("#e0a800");
    expect(dia.marcas).toEqual([{ titulo: "Mi cumple", rotulo: "Cumpleaños" }]);
    // No se trabaja solo si la categoría lo dice: martes 30 de junio, común.
    expect(dia.noLaborable).toBe(false);
  });

  it("los feriados nacionales toman el color de la categoría que los reclama", () => {
    const feriados = [{ fecha: "2026-12-08", nombre: "Inmaculada Concepción" }];
    const enOceano = CATEGORIAS.map((c) => (c.id === "feriado" ? { ...c, color: "oceano" } : c));
    expect(armarAnio({ ...base, eventos: [], feriados, categorias: enOceano })[11].dias[7].numero).toBe("oceano");

    // Si ninguna los reclama, el acento. Y siguen sin trabajarse.
    const nadie = CATEGORIAS.map((c) => ({ ...c, feriados_nacionales: false }));
    const dia = armarAnio({ ...base, eventos: [], feriados, categorias: nadie })[11].dias[7];
    expect(dia.numero).toBe("salvia");
    expect(dia.noLaborable).toBe(true);
  });

  it("primero el feriado nacional: su color manda en el número", () => {
    const cumple: Categoria = { ...CATEGORIAS[3], id: "cumple", name: "Cumpleaños", color: "rosa", feriados_nacionales: false };
    const dia = armarAnio({
      ...base,
      categorias: [...CATEGORIAS, cumple],
      feriados: [{ fecha: "2026-12-25", nombre: "Navidad" }],
      eventos: [ev("abuela", "2026-12-25", "2026-12-25", "cumple", "Abuela")],
    })[11].dias[24];
    expect(dia.marcas.map((m) => m.titulo)).toEqual(["Navidad", "Abuela"]);
    expect(dia.numero).toBe("salvia");
  });

  it("una fecha cuya categoría ya no está se ve discreta, sin romper", () => {
    const [barra] = armarAnio({ ...base, eventos: [ev("huerfana", "2026-05-04", "2026-05-04", "borrada")] })[4]
      .barras;
    expect(barra).toMatchObject({ estilo: "texto", color: "gris" });
  });

  it("marca hoy y lo que ya pasó", () => {
    const nov = armarAnio({ ...base, eventos: [] })[10].dias;
    expect(nov[28].hoy).toBe(true);
    expect(nov[27].pasado).toBe(true);
    expect(nov[28].pasado).toBe(false);
  });

  it("un viaje que cruza de mes tiene una barra por mes, abierta del lado que sigue", () => {
    const meses = armarAnio({
      ...base,
      eventos: [ev("viaje", "2026-03-30", "2026-04-02")],
    });
    const [marzo] = meses[2].barras;
    const [abril] = meses[3].barras;

    expect(marzo).toMatchObject({ fila: 29, dias: 2, sigueArriba: false, sigueAbajo: true });
    expect(abril).toMatchObject({ fila: 0, dias: 2, sigueArriba: true, sigueAbajo: false });
    expect(marzo.key).not.toBe(abril.key);
  });

  it("lo que cruza de año entra recortado a enero o a diciembre", () => {
    const eventos = [ev("fin-de-anio", "2025-12-28", "2026-01-03")];
    const [enero] = armarAnio({ ...base, eventos })[0].barras;
    expect(enero).toMatchObject({ fila: 0, dias: 3, sigueArriba: true });

    const meses2025 = armarAnio({ ...base, anio: 2025, eventos });
    expect(meses2025[11].barras[0]).toMatchObject({ fila: 27, dias: 4, sigueAbajo: true });
  });

  it("lo que no toca el año no aparece", () => {
    const meses = armarAnio({ ...base, eventos: [ev("otro", "2027-02-01", "2027-02-03")] });
    expect(meses.flatMap((m) => m.barras)).toEqual([]);
  });

  it("cada día sabe qué tiene encima, de afuera hacia adentro, para leerlo en voz alta", () => {
    const meses = armarAnio({
      ...base,
      eventos: [
        ev("vina", "2026-12-08", "2026-12-08", "posible", "Viña del Mar"),
        ev("santiago", "2026-12-07", "2026-12-12", "posible", "Santiago Chile"),
      ],
    });
    expect(meses[11].dias[7].titulos).toEqual(["Santiago Chile", "Viña del Mar"]);
  });

  it("el nombre va en cada día de la barra, menos los que tapa una de adentro", () => {
    const meses = armarAnio({
      ...base,
      eventos: [
        ev("chile", "2026-12-05", "2026-12-20", "posible"),
        ev("santiago", "2026-12-07", "2026-12-12", "posible"),
        ev("vina", "2026-12-08", "2026-12-08", "posible"),
        ev("atacama", "2026-12-13", "2026-12-18", "posible"),
        ev("doomsday", "2026-12-17", "2026-12-17"),
        ev("bariloche", "2026-04-03", "2026-04-12"),
      ],
    });
    const conTexto = Object.fromEntries(
      [...meses[3].barras, ...meses[11].barras].map((b) => [b.evento.id, b.conTexto]),
    );
    expect(conTexto).toEqual({
      chile: [0, 1, 14, 15], // 5, 6, 19 y 20: lo demás lo tapan Santiago y Atacama
      santiago: [0, 2, 3, 4, 5], // el 8 está Viña del Mar
      vina: [0],
      atacama: [0, 1, 2, 3, 5], // el 17 está Doomsday
      doomsday: [0],
      bariloche: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], // sin nada adentro, todos sus días
    });
  });

  it("marca como pasada la barra que ya terminó", () => {
    const meses = armarAnio({
      ...base,
      eventos: [ev("muela", "2026-11-20", "2026-11-20"), ev("hoy", "2026-11-29", "2026-11-30")],
    });
    const [muela, enCurso] = meses[10].barras;
    expect(muela.pasada).toBe(true);
    expect(enCurso.pasada).toBe(false);
  });
});

describe("delDia", () => {
  it("devuelve lo que cubre el día, lo de afuera primero", () => {
    const eventos = [
      ev("vina", "2026-12-08", "2026-12-08"),
      ev("santiago", "2026-12-07", "2026-12-12"),
      ev("otro", "2026-12-15", "2026-12-15"),
    ];
    expect(delDia("2026-12-08", eventos).map((e) => e.id)).toEqual(["santiago", "vina"]);
    expect(delDia("2026-12-13", eventos)).toEqual([]);
  });
});
