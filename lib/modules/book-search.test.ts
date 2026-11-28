import { describe, expect, it } from "vitest";
import {
  combinarResultados,
  detectarEnResultados,
  parseAppleBooks,
  parseEditoriales,
  parseInventaire,
  parseOpenLibrary,
  relevancia,
  separarEditorial,
  type Candidato,
} from "@/app/(app)/libros/book-search";

function r(datos: Partial<Candidato> & { id: string; title: string }): Candidato {
  return { olid: null, author: null, year: null, coverUrl: null, publisher: null, ...datos };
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
        publisher: null,
        otrosTitulos: undefined,
      },
    ]);
  });

  it("muestra la edición que coincidió y guarda el título de la obra", () => {
    const [libro] = parseOpenLibrary({
      docs: [
        {
          key: "/works/OL9W",
          title: "A Sunny Place for Shady People",
          author_name: ["Mariana Enríquez"],
          first_publish_year: 2024,
          cover_i: 1,
          editions: {
            docs: [
              { key: "/books/OL5M", title: "Un lugar soleado para gente sombría", publisher: ["Anagrama"], cover_i: 2 },
            ],
          },
        },
      ],
    });
    expect(libro).toMatchObject({
      id: "ol:OL5M",
      olid: "OL9W",
      title: "Un lugar soleado para gente sombría",
      otrosTitulos: ["A Sunny Place for Shady People"],
      publisher: "Anagrama",
      coverUrl: "https://covers.openlibrary.org/b/id/2-M.jpg",
    });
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
          description: "<b>Una novela</b> de Blackie Books.",
        },
      ],
    });
    expect(libro).toEqual({
      publisher: null,
      pistas: "una novela de blackie books",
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

describe("parseInventaire", () => {
  it("toma el autor de la descripción y solo las tapas propias", () => {
    expect(
      parseInventaire({
        results: [
          { type: "works", uri: "wd:Q1", label: "Alas de sangre", description: "novel by Rebecca Yarros", image: "/img/entities/abc" },
          { type: "works", uri: "wd:Q2", label: "Odisea", description: "poema épico griego atribuido a Homero", image: "Odyssey.jpg" },
          { type: "works", uri: "inv:3", label: "Gioco Del Mondo (Rayuela) (Il)" },
          { type: "works", uri: "wd:Q4", label: "Rayuela", description: "novela de Julio Cortázar publicada en 1963" },
        ],
      }),
    ).toEqual([
      {
        id: "inv:wd:Q1",
        olid: null,
        title: "Alas de sangre",
        author: "Rebecca Yarros",
        year: null,
        coverUrl: "https://inventaire.io/img/entities/400x400/abc",
        publisher: null,
      },
      { id: "inv:wd:Q2", olid: null, title: "Odisea", author: null, year: null, coverUrl: null, publisher: null },
      { id: "inv:wd:Q4", olid: null, title: "Rayuela", author: "Julio Cortázar", year: null, coverUrl: null, publisher: null },
    ]);
  });

  it("lee las editoriales y tolera una respuesta rota", () => {
    expect(parseEditoriales({ results: [{ type: "publishers", label: "Blackie Books" }] })).toEqual([
      "Blackie Books",
    ]);
    expect(parseInventaire({ status: 400 })).toEqual([]);
  });
});

describe("separarEditorial", () => {
  it("entiende la palabra editorial", () => {
    expect(separarEditorial("La Odisea de la editorial Blackie Books")).toEqual({
      texto: "La Odisea de la editorial Blackie Books",
      libro: "La Odisea",
      editorial: "Blackie Books",
    });
  });

  it("reconoce una editorial conocida al final", () => {
    expect(
      separarEditorial("la odisea blackie books", ["Penguin Books", "Blackie Books"]),
    ).toMatchObject({ libro: "la odisea", editorial: "Blackie Books" });
    expect(separarEditorial("rayuela alfaguara", ["Alfaguara"])).toMatchObject({
      libro: "rayuela",
      editorial: "Alfaguara",
    });
  });

  it("no corta una editorial del medio ni deja la búsqueda vacía", () => {
    expect(separarEditorial("el planeta de los simios", ["Editorial Planeta"]).editorial).toBeNull();
    expect(separarEditorial("planeta", ["Editorial Planeta"]).editorial).toBeNull();
    expect(separarEditorial("la uruguaya", ["Ediciones de la Banda Oriental"]).editorial).toBeNull();
  });
});

describe("detectarEnResultados", () => {
  it("encuentra la editorial en la descripción de Apple", () => {
    const apple = r({ id: "apple:1", title: "ODISEA Liberada", author: "Homero", pistas: "la apuesta de blackie books por los clasicos" });
    expect(detectarEnResultados("la odisea blackie books", [apple])).toMatchObject({
      libro: "la odisea",
      editorial: "blackie books",
    });
  });

  it("encuentra la editorial en el dato de Open Library", () => {
    const ol = r({ id: "ol:1", title: "Alas de Sangre", author: "Rebecca Yarros", publisher: "Editorial Planeta, S. A." });
    expect(detectarEnResultados("alas de sangre planeta", [ol])).toMatchObject({
      libro: "alas de sangre",
      editorial: "planeta",
    });
  });

  it("no toma por editorial lo que es del título o del autor", () => {
    const simios = r({ id: "a", title: "El planeta de los simios", pistas: "el planeta de los simios" });
    const autora = r({ id: "b", title: "Nuestra parte de noche", author: "Mariana Enriquez", pistas: "mariana enriquez" });
    // Un ensayo nombra a Harari en la reseña, pero el libro de Harari también
    // vino: el apellido es del autor, no una editorial.
    const ensayo = r({ id: "c", title: "Sapiens, una lectura crítica", author: "Otro", pistas: "el libro de harari" });
    const libro = r({ id: "d", title: "Sapiens", author: "Yuval Noah Harari" });
    expect(detectarEnResultados("el planeta de los simios", [simios])).toBeNull();
    expect(detectarEnResultados("mariana enriquez", [autora])).toBeNull();
    expect(detectarEnResultados("sapiens harari", [ensayo, libro])).toBeNull();
  });

  it("compara la descripción por palabras enteras", () => {
    const apple = r({ id: "a", title: "Cuentos", author: "Ana", pistas: "un libro surrealista" });
    expect(detectarEnResultados("cuentos sur", [apple])).toBeNull();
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

  it("con dos palabras pide las dos", () => {
    expect(relevancia("alas de sangre", r({ id: "a", title: "Líneas de sangre" }))).toBe(0);
  });

  it("pone primero la edición de la editorial pedida", () => {
    const consulta = { texto: "la odisea blackie books", libro: "la odisea", editorial: "Blackie Books" };
    const blackie = r({ id: "a", title: "ODISEA Liberada", pistas: "de blackie books" });
    const otra = r({ id: "b", title: "La Odisea", publisher: "Vicens Vives" });
    expect(relevancia(consulta, blackie)).toBeGreaterThan(relevancia(consulta, otra));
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
        publisher: null,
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

  it("muestra la editorial que Apple nombra, con mayúsculas", () => {
    const consulta = { texto: "la odisea blackie books", libro: "la odisea", editorial: "blackie books" };
    const apple = [r({ id: "apple:1", title: "ODISEA Liberada", author: "Homero", pistas: "de blackie books" })];
    expect(combinarResultados(consulta, [apple])[0].publisher).toBe("Blackie Books");
  });

  it("no repite ids aunque la misma edición caiga en dos grupos", () => {
    const a = r({ id: "ol:OL1M", olid: "OL1W", title: "Noche", author: "Ana" });
    const b = r({ id: "ol:OL1M", olid: "OL1W", title: "Noche (edición)", author: "Ana Pérez" });
    expect(combinarResultados("noche", [[a], [b]]).map((x) => x.id)).toEqual(["ol:OL1M"]);
  });

  it("junta las ediciones sin autor con la que lo tiene", () => {
    const lista = [
      r({ id: "ol:1", title: "Rayuela", author: "Julio Cortázar" }),
      r({ id: "ol:2", title: "Rayuela" }),
      r({ id: "ol:3", title: "Rayuela - 1. ed." }),
    ];
    expect(combinarResultados("rayuela", [lista]).map((x) => [x.id, x.author])).toEqual([
      ["ol:1", "Julio Cortázar"],
    ]);
  });

  it("no junta un título sin autor si hay dos autores posibles", () => {
    const lista = [
      r({ id: "a", title: "La Odisea", author: "Homero" }),
      r({ id: "b", title: "La Odisea", author: "Sylvain Tesson" }),
      r({ id: "c", title: "La Odisea" }),
    ];
    expect(combinarResultados("la odisea", [lista])).toHaveLength(3);
  });

  it("respeta el límite", () => {
    const muchos = Array.from({ length: 20 }, (_, i) => r({ id: `a${i}`, title: `Noche ${i}` }));
    expect(combinarResultados("noche", [muchos], 5)).toHaveLength(5);
  });
});
