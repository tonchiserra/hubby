import { describe, expect, it } from "vitest";
import {
  combinarResultados,
  parseAppleBooks,
  parseOpenLibrary,
  relevancia,
  type BookResult,
} from "@/app/(app)/libros/book-search";

function r(datos: Partial<BookResult> & { id: string; title: string }): BookResult {
  return { olid: null, author: null, year: null, coverUrl: null, ...datos };
}

describe("parseOpenLibrary", () => {
  it("arma el resultado y descarta lo que no tiene clave o título", () => {
    expect(
      parseOpenLibrary({
        docs: [
          { key: "/works/OL1W", title: "Rayuela", author_name: ["Julio Cortázar"], first_publish_year: 1963, cover_i: 42 },
          { title: "Sin clave" },
        ],
      }),
    ).toEqual([
      {
        id: "ol:OL1W",
        olid: "OL1W",
        title: "Rayuela",
        author: "Julio Cortázar",
        year: 1963,
        coverUrl: "https://covers.openlibrary.org/b/id/42-M.jpg",
      },
    ]);
  });

  it("tolera una respuesta rota", () => {
    expect(parseOpenLibrary(null)).toEqual([]);
    expect(parseOpenLibrary({ docs: "x" })).toEqual([]);
  });
});

describe("parseAppleBooks", () => {
  it("se queda con el primer autor y agranda la portada", () => {
    const [libro] = parseAppleBooks({
      results: [
        {
          trackId: 7,
          trackName: "El largo viaje",
          artistName: "Becky Chambers & Alexander Páez García",
          releaseDate: "2026-02-01T08:00:00Z",
          artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/x/9788.jpg/100x100bb.jpg",
        },
      ],
    });
    expect(libro).toEqual({
      id: "apple:7",
      olid: null,
      title: "El largo viaje",
      author: "Becky Chambers",
      year: 2026,
      coverUrl: "https://is1-ssl.mzstatic.com/image/thumb/x/9788.jpg/600x600bb.jpg",
    });
  });

  it("tolera una respuesta rota", () => {
    expect(parseAppleBooks(undefined)).toEqual([]);
    expect(parseAppleBooks({ results: [{ trackName: "sin id" }] })).toEqual([]);
  });
});

describe("relevancia", () => {
  it("premia el título exacto, aunque traiga paréntesis", () => {
    const exacto = r({ id: "a", title: "Alas de sangre (Empíreo 1)" });
    const parecido = r({ id: "b", title: "Lazos de sangre: Ciclo uno" });
    expect(relevancia("alas de sangre", exacto)).toBeGreaterThan(
      relevancia("alas de sangre", parecido),
    );
  });

  it("cuenta el autor y no le importan los acentos", () => {
    expect(
      relevancia("enriquez noche", r({ id: "a", title: "Nuestra parte de noche", author: "Mariana Enríquez" })),
    ).toBe(1);
  });

  it("no cuenta las palabras vacías", () => {
    expect(
      relevancia("nuestra parte de noche", r({ id: "a", title: "De noche, bajo el puente de piedra" })),
    ).toBe(0);
  });

  it("pone los resúmenes debajo del libro", () => {
    const libro = r({ id: "a", title: "Proyecto Hail Mary", author: "Andy Weir" });
    const resumen = r({ id: "b", title: "Proyecto Hail Mary por Andy Weir Resumen" });
    expect(relevancia("proyecto hail mary", libro)).toBeGreaterThan(
      relevancia("proyecto hail mary", resumen),
    );
  });

  it("da cero si no comparte ninguna palabra", () => {
    expect(relevancia("un lugar soleado", r({ id: "a", title: "Legumbres" }))).toBe(0);
  });
});

describe("combinarResultados", () => {
  const q = "nuestra parte de noche";

  it("junta el mismo libro de las dos fuentes y completa lo que falta", () => {
    const ol = [
      r({ id: "ol:OL9W", olid: "OL9W", title: "Nuestra parte de noche", author: "Mariana Enríquez", year: 2019 }),
    ];
    const apple = [
      r({ id: "apple:1", title: "Nuestra parte de noche", author: "Mariana Enriquez", year: 2021, coverUrl: "https://x/600x600bb.jpg" }),
    ];
    expect(combinarResultados(q, [ol, apple])).toEqual([
      {
        id: "ol:OL9W",
        olid: "OL9W",
        title: "Nuestra parte de noche",
        author: "Mariana Enríquez",
        year: 2019,
        coverUrl: "https://x/600x600bb.jpg",
      },
    ]);
  });

  it("ordena por parecido y descarta el ruido", () => {
    const apple = [
      r({ id: "apple:1", title: "De noche, bajo el puente de piedra", author: "Leo Perutz" }),
      r({ id: "apple:2", title: "Legumbres" }),
      r({ id: "apple:3", title: "Nuestra parte de noche", author: "Mariana Enriquez" }),
    ];
    expect(combinarResultados(q, [[], apple]).map((x) => x.id)).toEqual(["apple:3"]);
  });

  it("prefiere el título en el idioma de la búsqueda", () => {
    const ol = [
      r({ id: "ol:1", olid: "OL1W", title: "Un lugar soleado para gente sombría", author: "Mariana Enríquez", year: 2024 }),
    ];
    const apple = [
      r({ id: "apple:1", title: "Un lugar soleado para gente sombría", author: "Mariana Enriquez", year: 2024 }),
    ];
    const [unico, ...resto] = combinarResultados("un lugar soleado para gente sombria", [ol, apple]);
    expect(resto).toEqual([]);
    expect(unico.olid).toBe("OL1W");
  });

  it("respeta el límite", () => {
    const muchos = Array.from({ length: 20 }, (_, i) => r({ id: `a${i}`, title: `Noche ${i}` }));
    expect(combinarResultados("noche", [muchos], 5)).toHaveLength(5);
  });
});
