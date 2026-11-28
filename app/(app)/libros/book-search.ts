/**
 * Búsqueda de libros en dos catálogos a la vez, directo desde el navegador.
 *
 * Open Library sola se quedaba corta: indexa la obra por su título original
 * ("A Sunny Place for Shady People" en vez de "Un lugar soleado para gente
 * sombría") y tarda en sumar novedades. Apple Books tiene las ediciones en
 * castellano y lo recién salido, pero ordena raro y mezcla resúmenes y libros
 * que no tienen nada que ver. Juntas se cubren: se piden las dos en paralelo,
 * se descartan los repetidos y se ordena todo por cuánto se parece a lo que
 * escribiste.
 *
 * Se descartaron: Google Books, que sin API key comparte una cuota anónima que
 * hoy está en cero (responde 429 a todo), y Hardcover o ISBNdb, que piden
 * token o son pagas. Las dos que quedan mandan `access-control-allow-origin: *`
 * y no piden clave.
 *
 * Son dependencias externas, así que están tratadas como algo que puede
 * fallar: nunca lanza, si una se cae alcanza con la otra, y devolver vacío es
 * un resultado válido que la pantalla maneja. La carga manual siempre está.
 */

import { norm } from "./grid";

const TIMEOUT_MS = 6000;
const POR_FUENTE = 10;
const RESULTADOS = 10;

export type BookResult = {
  /** Único entre fuentes: la lista lo usa de key. */
  id: string;
  /** Solo los de Open Library tienen; es lo que se guarda en `books.olid`. */
  olid: string | null;
  title: string;
  author: string | null;
  year: number | null;
  coverUrl: string | null;
};

type OpenLibraryDoc = {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
};

type AppleBook = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
};

export function parseOpenLibrary(data: unknown): BookResult[] {
  const docs = (data as { docs?: OpenLibraryDoc[] } | null)?.docs;
  if (!Array.isArray(docs)) return [];
  return docs
    .filter((d): d is OpenLibraryDoc & { key: string; title: string } =>
      Boolean(d?.key && d.title),
    )
    .map((d) => {
      const olid = d.key.replace("/works/", "");
      return {
        id: `ol:${olid}`,
        olid,
        title: d.title.trim(),
        author: d.author_name?.[0]?.trim() || null,
        year: d.first_publish_year ?? null,
        coverUrl: d.cover_i
          ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`
          : null,
      };
    });
}

export function parseAppleBooks(data: unknown): BookResult[] {
  const results = (data as { results?: AppleBook[] } | null)?.results;
  if (!Array.isArray(results)) return [];
  return results
    .filter((r): r is AppleBook & { trackId: number; trackName: string } =>
      Boolean(r?.trackId && r.trackName),
    )
    .map((r) => {
      const year = Number(r.releaseDate?.slice(0, 4));
      return {
        id: `apple:${r.trackId}`,
        olid: null,
        title: r.trackName.trim(),
        // "Becky Chambers & Alexander Páez García": el segundo suele ser el
        // traductor, y el campo es de un solo autor.
        author: r.artistName?.split(/\s+&\s+|,\s*/)[0]?.trim() || null,
        year: Number.isFinite(year) && year > 0 ? year : null,
        // La URL trae el tamaño en el nombre: 100px se ve borroso en la grilla.
        coverUrl: r.artworkUrl100?.replace(/\/\d+x\d+bb\./, "/600x600bb.") ?? null,
      };
    });
}

const palabras = (s: string) => norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** El título sin lo de entre paréntesis: "(Empíreo 1)", "(edición ilustrada)". */
const tituloBase = (t: string) => norm(t.replace(/\s*[([].*?[)\]]\s*/g, " "));

/** Apellido normalizado: "Mariana Enríquez" y "Mariana Enriquez" son la misma. */
const apellido = (a: string | null) => (a ? (palabras(a).at(-1) ?? "") : "");

const clave = (r: BookResult) => `${tituloBase(r.title)}|${apellido(r.author)}`;

/**
 * Artículos y preposiciones: no dicen qué libro buscás. Sin sacarlos, "nuestra
 * parte de noche" daba por medio parecido a "De noche, bajo el puente de
 * piedra" solo por el "de".
 */
const VACIAS = new Set(
  "a al con de del el en la las lo los para por un una unos unas y o the of and an to in on for".split(" "),
);

/** Resúmenes y guías de lectura: Apple los vende como libros y tapan al real. */
const DERIVADO = /\b(resumen|summary|analisis|analysis|guia de estudio|study guide)\b/;

/**
 * Cuánto se parece un resultado a lo escrito, de 0 a ~2,5.
 *
 * La base es qué parte de las palabras buscadas que importan aparece en el
 * título o el autor; si no llega a la mitad, es 0 y el resultado se descarta.
 * Encima, premio si el título es lo buscado o empieza por ahí, y castigo si es
 * un resumen de otro libro.
 */
export function relevancia(query: string, r: BookResult): number {
  const todas = palabras(query);
  const llenas = todas.filter((p) => !VACIAS.has(p));
  const buscadas = llenas.length > 0 ? llenas : todas;
  if (buscadas.length === 0) return 0;

  const texto = new Set([...palabras(r.title), ...palabras(r.author ?? "")]);
  const cubiertas = buscadas.filter((p) => texto.has(p)).length / buscadas.length;
  if (cubiertas < 0.5) return 0;

  const q = todas.join(" ");
  const titulo = palabras(r.title).join(" ");
  const base = palabras(tituloBase(r.title)).join(" ");
  const bonus = titulo === q || base === q ? 1.5 : titulo.startsWith(q) ? 0.75 : 0;
  const castigo = DERIVADO.test(titulo) ? 0.75 : 0;

  return Math.max(cubiertas + bonus - castigo, 0.01);
}

/**
 * Une las listas de cada fuente en una sola.
 *
 * Un mismo libro llega de las dos con distinto título o sin tilde: se agrupa
 * por título sin paréntesis + apellido, y queda la versión que mejor coincide
 * con lo buscado (la edición en castellano si buscaste en castellano). Lo que
 * le falte —portada, año— lo completa la otra. El año de Open Library gana
 * porque es el de la primera edición; Apple da el de la edición que vende.
 *
 * Lo que no tiene ni la mitad de las palabras buscadas se descarta: es el
 * ruido de Apple ("Legumbres" para "un lugar soleado…").
 */
export function combinarResultados(
  query: string,
  listas: BookResult[][],
  limite = RESULTADOS,
): BookResult[] {
  type Grupo = { mejor: BookResult; puntaje: number; orden: number; todos: BookResult[] };
  const grupos = new Map<string, Grupo>();

  // Se intercalan las fuentes para que, a igual puntaje, el orden propio de
  // cada catálogo siga pesando y ninguna tape a la otra.
  const largo = Math.max(0, ...listas.map((l) => l.length));
  let orden = 0;
  for (let i = 0; i < largo; i++) {
    for (const lista of listas) {
      const r = lista[i];
      if (!r) continue;
      const puntaje = relevancia(query, r);
      if (puntaje === 0) continue;
      const k = clave(r);
      const g = grupos.get(k);
      if (!g) {
        grupos.set(k, { mejor: r, puntaje, orden: orden++, todos: [r] });
      } else {
        g.todos.push(r);
        if (puntaje > g.puntaje) {
          g.mejor = r;
          g.puntaje = puntaje;
        }
      }
    }
  }

  return [...grupos.values()]
    .sort((a, b) => b.puntaje - a.puntaje || a.orden - b.orden)
    .slice(0, limite)
    .map(({ mejor, todos }) => {
      const ol = todos.find((r) => r.olid);
      return {
        ...mejor,
        olid: mejor.olid ?? ol?.olid ?? null,
        year: ol?.year ?? mejor.year ?? todos.find((r) => r.year)?.year ?? null,
        coverUrl: mejor.coverUrl ?? todos.find((r) => r.coverUrl)?.coverUrl ?? null,
      };
    });
}

async function pedir(url: URL, signal?: AbortSignal): Promise<unknown> {
  try {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const res = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    // Abortada, timeout, red caída o JSON inesperado.
    return null;
  }
}

function urlOpenLibrary(q: string) {
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", q);
  url.searchParams.set("limit", String(POR_FUENTE));
  // Pedir solo los campos que se usan: la respuesta completa es enorme y es
  // buena parte de por qué la consulta tarda.
  url.searchParams.set("fields", "key,title,author_name,first_publish_year,cover_i");
  return url;
}

function urlAppleBooks(q: string) {
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", q);
  url.searchParams.set("media", "ebook");
  url.searchParams.set("limit", String(POR_FUENTE));
  // La tienda de España es la que más catálogo en castellano tiene, y trae
  // también los títulos en inglés. La de Argentina devuelve bastante menos.
  url.searchParams.set("country", "ES");
  return url;
}

export async function searchBooks(
  query: string,
  signal?: AbortSignal,
): Promise<BookResult[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const [ol, apple] = await Promise.all([
    pedir(urlOpenLibrary(q), signal).then(parseOpenLibrary),
    pedir(urlAppleBooks(q), signal).then(parseAppleBooks),
  ]);

  return combinarResultados(q, [ol, apple]);
}
