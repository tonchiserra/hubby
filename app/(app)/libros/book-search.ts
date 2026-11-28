/**
 * Búsqueda de libros en varios catálogos a la vez, directo desde el navegador.
 *
 * Ninguno alcanza solo:
 *
 * - **Open Library** tiene el fondo más grande y sabe de ediciones: con
 *   `lang=es` devuelve la edición en castellano, con su editorial y su portada.
 *   Es la única que permite filtrar por editorial.
 * - **Apple Books** tiene lo recién salido. Se le pregunta a dos tiendas: la de
 *   España (el catálogo más grande en castellano, y trae los títulos en inglés)
 *   y la de México (las ediciones latinoamericanas que España no tiene, como
 *   "La uruguaya"). No dice la editorial, pero casi siempre la nombra en la
 *   descripción.
 * - **Inventaire** es un catálogo abierto sobre Wikidata: encuentra la obra por
 *   su título en castellano aunque Open Library la tenga en inglés, y sirve de
 *   diccionario de editoriales para entender "la odisea blackie books".
 *
 * Todas se piden en paralelo; si la búsqueda nombra una editorial, sale una
 * segunda consulta a Open Library filtrada por ella. Después se descartan los
 * repetidos y se ordena por cuánto se parece cada resultado a lo escrito.
 *
 * Se descartaron: Google Books, que sin API key comparte una cuota anónima que
 * hoy está en cero (responde 429 a todo); Hardcover e ISBNdb, que piden token o
 * son pagas; todostuslibros.com, que tiene las editoriales españolas pero
 * prohíbe `/busquedas` en su robots.txt; y Goodreads, que no tiene API pública
 * y prohíbe el acceso automatizado en sus términos. Las que quedan mandan
 * `access-control-allow-origin: *` y no piden clave.
 *
 * Son dependencias externas, así que están tratadas como algo que puede
 * fallar: nunca lanza, si una se cae alcanza con las otras, y devolver vacío es
 * un resultado válido que la pantalla maneja. La carga manual siempre está.
 */

import { norm } from "./grid";

const TIMEOUT_MS = 6000;
/**
 * Inventaire suele contestar en menos de un segundo, pero a veces tarda tres.
 * Es la fuente que menos aporta: no se la espera más que esto.
 */
const TIMEOUT_INVENTAIRE_MS = 2500;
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
  publisher: string | null;
};

/**
 * Un resultado mientras se ordena. Lleva lo que sirve para puntuarlo pero no
 * se muestra: los otros títulos con que se conoce la obra y el texto libre
 * donde puede aparecer la editorial.
 */
export type Candidato = BookResult & {
  otrosTitulos?: string[];
  pistas?: string;
};

/** Lo que se busca, con la editorial separada si se la nombró. */
export type Consulta = {
  /** Lo escrito tal cual. */
  texto: string;
  /** Lo escrito sin la editorial: título, autor o los dos. */
  libro: string;
  editorial: string | null;
};

// ─── Lectura de cada fuente ──────────────────────────────────────────────────

type OpenLibraryEdition = {
  key?: string;
  title?: string;
  publisher?: string[];
  cover_i?: number;
};

type OpenLibraryDoc = {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  editions?: { docs?: OpenLibraryEdition[] };
};

const portadaOpenLibrary = (id: number | undefined) =>
  id ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : null;

/**
 * Cada obra viene con la edición que mejor coincide con la búsqueda (y con el
 * idioma pedido). Se muestra esa —su título, su editorial, su portada— porque
 * es la que buscaste; el título de la obra queda como alternativa para puntuar.
 */
export function parseOpenLibrary(data: unknown): Candidato[] {
  const docs = (data as { docs?: OpenLibraryDoc[] } | null)?.docs;
  if (!Array.isArray(docs)) return [];
  return docs
    .filter((d): d is OpenLibraryDoc & { key: string; title: string } =>
      Boolean(d?.key && d.title),
    )
    .map((d) => {
      const olid = d.key.replace("/works/", "");
      const edicion = d.editions?.docs?.[0];
      const titulo = edicion?.title?.trim() || d.title.trim();
      return {
        // Dos ediciones de la misma obra pueden llegar de dos consultas: el id
        // de la edición es lo que las distingue.
        id: `ol:${edicion?.key?.replace("/books/", "") ?? olid}`,
        olid,
        title: titulo,
        otrosTitulos: titulo === d.title.trim() ? undefined : [d.title.trim()],
        author: d.author_name?.[0]?.trim() || null,
        year: d.first_publish_year ?? null,
        coverUrl: portadaOpenLibrary(edicion?.cover_i) ?? portadaOpenLibrary(d.cover_i),
        publisher: edicion?.publisher?.[0]?.trim() || null,
      };
    });
}

type AppleBook = {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
  description?: string;
};

export function parseAppleBooks(data: unknown): Candidato[] {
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
        publisher: null,
        // "La decidida apuesta de Blackie Books por…": la editorial no viene en
        // un campo, pero casi siempre está nombrada acá.
        // Guardado como palabras sueltas separadas por un espacio, para poder
        // comparar con límites de palabra: "sur" no tiene que encontrar
        // "surrealista".
        pistas: r.description ? palabras(r.description.replace(/<[^>]*>/g, " ")).join(" ") : undefined,
      };
    });
}

type InventaireResult = {
  type?: string;
  uri?: string;
  label?: string;
  description?: string;
  image?: string;
};

const resultadosInventaire = (data: unknown): InventaireResult[] => {
  const results = (data as { results?: InventaireResult[] } | null)?.results;
  return Array.isArray(results) ? results : [];
};

/**
 * Inventaire no da el autor como dato: lo trae en la descripción de Wikidata,
 * "novela de Sally Rooney", "short story collection by Mariana Enríquez".
 * Se toma solo si lo que sigue a "de/by/por" empieza en mayúscula, para no
 * confundir "novela de 2019" con un autor.
 */
const AUTOR_EN_DESCRIPCION = /\b(?:de|by|por)\s+(\p{Lu}[^,;()]*)/u;

/** Partículas que pueden ir en minúscula dentro de un nombre. */
const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "van", "von", "da", "di", "du", "le"]);

/**
 * "Julio Cortázar publicada en 1963" → "Julio Cortázar": el nombre termina en
 * la primera palabra en minúscula que no sea una partícula ("de", "von"…).
 */
function autorDeDescripcion(descripcion: string | undefined): string | null {
  const resto = descripcion?.match(AUTOR_EN_DESCRIPCION)?.[1];
  if (!resto) return null;
  const nombre: string[] = [];
  for (const p of resto.split(/\s+/)) {
    if (/^\p{Lu}/u.test(p) || PARTICULAS.has(p)) nombre.push(p);
    else break;
  }
  while (nombre.length && PARTICULAS.has(nombre.at(-1)!)) nombre.pop();
  return nombre.join(" ") || null;
}

export function parseInventaire(data: unknown): Candidato[] {
  return resultadosInventaire(data)
    // Solo las obras de Wikidata ("wd:"). Las cargadas a mano en Inventaire
    // ("inv:") son ediciones sueltas con el título como vino: "Gioco Del
    // Mondo (Rayuela) (Il)", sin autor.
    .filter((r): r is InventaireResult & { uri: string; label: string } =>
      Boolean(r?.type === "works" && r.uri?.startsWith("wd:") && r.label),
    )
    .map((r) => {
      const autor = autorDeDescripcion(r.description);
      return {
        id: `inv:${r.uri}`,
        olid: null,
        title: r.label.trim(),
        author: autor?.split(/\s+(?:and|y)\s+/)[0]?.trim() || null,
        year: null,
        // Las que empiezan con /img/ son tapas subidas a Inventaire. Las otras
        // son archivos de Wikimedia Commons, que para una obra suelen ser un
        // retrato o un cuadro, no la portada.
        coverUrl: r.image?.startsWith("/img/entities/")
          ? `https://inventaire.io/img/entities/400x400/${r.image.slice("/img/entities/".length)}`
          : null,
        publisher: null,
      };
    });
}

/** Los nombres de editorial que devolvió Inventaire, en su orden. */
export function parseEditoriales(data: unknown): string[] {
  return resultadosInventaire(data)
    .filter((r) => r?.type === "publishers" && r.label)
    .map((r) => r.label!.trim());
}

// ─── La consulta ─────────────────────────────────────────────────────────────

function palabras(s: string) {
  return norm(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Si la frase aparece en las pistas como palabras enteras. */
const nombra = (pistas: string | undefined, frase: string) =>
  Boolean(pistas && frase && ` ${pistas} `.includes(` ${frase} `));

/**
 * Si alguna palabra de la editorial es del título o del autor de algún
 * resultado. Se mira en **todos**: alcanza con que un ensayo sobre Harari lo
 * nombre en la reseña para que "sapiens harari" parezca pedir la editorial
 * Harari, pero el libro de Harari también está en los resultados, con su
 * apellido en el autor.
 */
const esDelLibro = (firma: string[], candidatos: Candidato[]) =>
  candidatos.some((r) =>
    palabras(`${r.title} ${r.author ?? ""}`).some((p) => firma.includes(p)),
  );

/**
 * Artículos y preposiciones: no dicen qué libro buscás. Sin sacarlos, "nuestra
 * parte de noche" daba por medio parecido a "De noche, bajo el puente de
 * piedra" solo por el "de".
 */
const VACIAS = new Set(
  "a al con de del el en la las lo los para por un una unos unas y o the of and an to in on for".split(" "),
);

/**
 * Lo que tienen en el nombre casi todas las editoriales. No sirve para
 * reconocer a ninguna: "Penguin Books" no tiene que coincidir con "la odisea
 * blackie books" por el "books".
 */
const GENERICAS = new Set(
  "editorial editoriales ediciones edicions edicoes editions editores editora editorial ed books book libros libro press publishing publishers publisher verlag sa sl grupo group inc ltd co".split(" "),
);

/** Las palabras que identifican a una editorial: "Blackie Books" → blackie. */
export const firmaEditorial = (nombre: string) =>
  palabras(nombre).filter((p) => !VACIAS.has(p) && !GENERICAS.has(p));

/** "la odisea, editorial Blackie Books" o "la odisea ed. Blackie Books". */
const EDITORIAL_EXPLICITA = /^(.*?)[\s,]+(?:de\s+la\s+)?(?:editorial|ed\.)\s+(.+)$/i;

/**
 * Separa la editorial de la búsqueda, si la hay.
 *
 * Con la palabra "editorial" es directo. Sin ella, se prueba cada editorial
 * que Inventaire encontró para el texto y se la acepta solo si todas sus
 * palabras propias están **al final** de lo escrito: "rayuela alfaguara" sí,
 * pero "el planeta de los simios" no se vuelve una búsqueda en Planeta. Y
 * tiene que quedar algo del libro: "planeta" a secas se busca como título.
 */
export function separarEditorial(texto: string, editoriales: string[] = []): Consulta {
  const limpio = texto.trim().replace(/\s+/g, " ");

  const explicita = limpio.match(EDITORIAL_EXPLICITA);
  if (explicita && palabras(explicita[1]).length > 0 && firmaEditorial(explicita[2]).length > 0) {
    return { texto: limpio, libro: explicita[1].trim(), editorial: explicita[2].trim() };
  }

  const todas = palabras(limpio);
  for (const nombre of editoriales) {
    const firma = firmaEditorial(nombre);
    if (firma.length === 0) continue;
    const suyas = new Set([...palabras(nombre), ...VACIAS, ...GENERICAS]);

    let corte = todas.length;
    while (corte > 0 && suyas.has(todas[corte - 1])) corte--;
    const cola = new Set(todas.slice(corte));
    const resto = todas.slice(0, corte);

    if (firma.every((p) => cola.has(p)) && resto.some((p) => !VACIAS.has(p))) {
      return { texto: limpio, libro: resto.join(" "), editorial: nombre };
    }
  }

  return { texto: limpio, libro: limpio, editorial: null };
}

/**
 * Reconoce la editorial por lo que devolvieron los catálogos, cuando
 * Inventaire no la conoce o no llegó a tiempo.
 *
 * Se prueban las últimas palabras de lo escrito (hasta tres) como editorial: se
 * aceptan si algún resultado es de esa editorial —por el dato de Open Library
 * o porque Apple la nombra en la descripción—, el resto de la búsqueda
 * coincide con su título, y esas palabras **no** están en el título ni en el
 * autor de ningún resultado. Lo último es lo que impide que "el planeta de los simios" se lea como
 * "el planeta de los", editorial Simios, por un libro que nombra a los simios
 * en la reseña; o que "mariana enriquez" busque a Mariana en la editorial
 * Enríquez, porque Apple repite el apellido en cada descripción.
 */
export function detectarEnResultados(texto: string, candidatos: Candidato[]): Consulta | null {
  const limpio = texto.trim().replace(/\s+/g, " ");
  const tokens = limpio.split(" ");

  for (let k = Math.min(3, tokens.length - 1); k >= 1; k--) {
    const cola = tokens.slice(-k).join(" ");
    const libro = tokens.slice(0, -k).join(" ");
    const firma = firmaEditorial(cola);
    if (firma.length === 0 || !palabras(libro).some((p) => !VACIAS.has(p))) continue;

    if (esDelLibro(firma, candidatos)) continue;

    const frase = palabras(cola).join(" ");
    const consulta: Consulta = { texto: limpio, libro, editorial: cola };
    const hay = candidatos.some((r) => {
      const deEsa =
        (r.publisher !== null && firma.every((p) => palabras(r.publisher!).includes(p))) ||
        nombra(r.pistas, frase);
      return deEsa && puntajeTitulo(consulta, r.title, r.author) > 0;
    });
    if (hay) return consulta;
  }
  return null;
}

// ─── Puntaje y mezcla ────────────────────────────────────────────────────────

/**
 * El título sin lo de entre paréntesis ("(Empíreo 1)", "(edición ilustrada)")
 * ni la marca de edición del final ("Rayuela - 1. ed.").
 */
const tituloBase = (t: string) =>
  norm(t.replace(/\s*[([].*?[)\]]\s*/g, " "))
    .replace(/\s*[-–:,]?\s*\d+\s*[aª.º]?\s*ed(icion)?\.?\s*$/, "")
    .trim();

/** Apellido normalizado: "Mariana Enríquez" y "Mariana Enriquez" son la misma. */
const apellido = (a: string | null) => (a ? (palabras(a).at(-1) ?? "") : "");

const clave = (r: BookResult) => `${tituloBase(r.title)}|${apellido(r.author)}`;

/** Resúmenes y guías de lectura: Apple los vende como libros y tapan al real. */
const DERIVADO = /\b(resumen|summary|analisis|analysis|guia de estudio|study guide)\b/;

/**
 * La editorial tal como se escribió en el buscador va a la lista: "blackie
 * books" se muestra "Blackie Books". Las palabras cortas quedan en minúscula
 * ("Ediciones de la Flor"); lo que ya traía mayúsculas no se toca.
 */
const nombrePropio = (s: string) =>
  s
    .split(" ")
    .map((p, i) =>
      p !== p.toLowerCase() || (i > 0 && VACIAS.has(norm(p)))
        ? p
        : p.charAt(0).toUpperCase() + p.slice(1),
    )
    .join(" ");

/** Si el resultado es de la editorial buscada, por el dato o por la descripción. */
function esDeLaEditorial(editorial: string, r: Candidato): boolean {
  const firma = firmaEditorial(editorial);
  if (firma.length === 0) return false;
  const enDato = r.publisher ? new Set(palabras(r.publisher)) : null;
  if (enDato && firma.every((p) => enDato.has(p))) return true;
  return nombra(r.pistas, firma.join(" "));
}

function puntajeTitulo(consulta: Consulta, titulo: string, autor: string | null): number {
  const todas = palabras(consulta.libro);
  const llenas = todas.filter((p) => !VACIAS.has(p));
  const buscadas = llenas.length > 0 ? llenas : todas;
  if (buscadas.length === 0) return 0;

  const texto = new Set([...palabras(titulo), ...palabras(autor ?? "")]);
  const encontradas = buscadas.filter((p) => texto.has(p)).length;
  // Más de la mitad, redondeando para arriba: con dos palabras tienen que
  // estar las dos. Con la mitad justa, "alas de sangre" traía "Líneas de
  // sangre" solo por "sangre".
  if (encontradas < Math.ceil(buscadas.length * 0.6)) return 0;
  const cubiertas = encontradas / buscadas.length;

  // Contra lo buscado sin editorial y contra lo escrito entero: si se tomó por
  // editorial una palabra que era del título, el título exacto igual gana.
  const exactos = [todas.join(" "), palabras(consulta.texto).join(" ")];
  const completo = palabras(titulo).join(" ");
  const base = palabras(tituloBase(titulo)).join(" ");
  const bonus = exactos.some((q) => completo === q || base === q)
    ? 1.5
    : exactos.some((q) => completo.startsWith(q))
      ? 0.75
      : 0;
  const castigo = DERIVADO.test(completo) ? 0.75 : 0;

  return Math.max(cubiertas + bonus - castigo, 0.01);
}

/**
 * Cuánto se parece un resultado a lo buscado, de 0 a ~4,5.
 *
 * La base es qué parte de las palabras que importan aparece en el título o el
 * autor; si no pasa de la mitad, es 0 y el resultado se descarta. Encima,
 * premio si el título es lo buscado o empieza por ahí, premio si es de la
 * editorial pedida, y castigo si es un resumen de otro libro. Se toma el mejor
 * de los títulos con que se conoce la obra.
 */
export function relevancia(consulta: Consulta | string, r: Candidato): number {
  const c = typeof consulta === "string" ? separarEditorial(consulta) : consulta;
  const titulo = Math.max(
    ...[r.title, ...(r.otrosTitulos ?? [])].map((t) => puntajeTitulo(c, t, r.author)),
  );
  if (titulo === 0) return 0;
  // Si nombraste la editorial, la edición de esa editorial va primero aunque
  // otra tenga el título más parecido: "ODISEA Liberada" de Blackie Books
  // antes que "La Odisea" de cualquier otra.
  return titulo + (c.editorial && esDeLaEditorial(c.editorial, r) ? 2 : 0);
}

/**
 * Une las listas de cada fuente en una sola.
 *
 * Un mismo libro llega de varias con distinto título o sin tilde: se agrupa
 * por título sin paréntesis + apellido, y queda la versión que mejor coincide
 * con lo buscado (la edición en castellano si buscaste en castellano, la de la
 * editorial si la nombraste). Lo que le falte —portada, año, editorial— lo
 * completan las otras. El año de Open Library gana porque es el de la primera
 * edición; Apple da el de la edición que vende.
 *
 * Lo que no tiene ni la mitad de las palabras buscadas se descarta: es el
 * ruido de Apple ("Legumbres" para "un lugar soleado…").
 */
export function combinarResultados(
  consulta: Consulta | string,
  listas: Candidato[][],
  limite = RESULTADOS,
): BookResult[] {
  const c = typeof consulta === "string" ? separarEditorial(consulta) : consulta;
  type Grupo = { mejor: Candidato; puntaje: number; orden: number; todos: Candidato[] };
  const grupos = new Map<string, Grupo>();

  // Se intercalan las fuentes para que, a igual puntaje, el orden propio de
  // cada catálogo siga pesando y ninguna tape a las otras.
  const largo = Math.max(0, ...listas.map((l) => l.length));
  let orden = 0;
  for (let i = 0; i < largo; i++) {
    for (const lista of listas) {
      const r = lista[i];
      if (!r) continue;
      const puntaje = relevancia(c, r);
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

  // Open Library devuelve muchas ediciones sin autor: "Rayuela" sola es la
  // misma que "Rayuela" de Cortázar, siempre que no haya dos autores con ese
  // título (la Odisea de Homero y la de Tesson no se mezclan).
  for (const [k, g] of grupos) {
    const [titulo, autor] = k.split("|");
    if (autor) continue;
    const conAutor = [...grupos].filter(([o]) => o !== k && o.split("|")[0] === titulo && o.split("|")[1]);
    if (conAutor.length !== 1) continue;
    const destino = conAutor[0][1];
    destino.todos.push(...g.todos);
    if (g.puntaje > destino.puntaje) {
      destino.mejor = { ...g.mejor, author: destino.mejor.author };
      destino.puntaje = g.puntaje;
    }
    destino.orden = Math.min(destino.orden, g.orden);
    grupos.delete(k);
  }

  const vistos = new Set<string>();
  return [...grupos.values()]
    .sort((a, b) => b.puntaje - a.puntaje || a.orden - b.orden)
    .map(({ mejor, todos }): BookResult => {
      const ol = todos.find((r) => r.olid);
      const editorial =
        mejor.publisher ??
        // Apple nombra la editorial en la descripción: si es la buscada, se
        // muestra, que es justo lo que confirma que es esa edición.
        (c.editorial && esDeLaEditorial(c.editorial, mejor) ? nombrePropio(c.editorial) : null);
      return {
        id: mejor.id,
        olid: mejor.olid ?? ol?.olid ?? null,
        title: mejor.title,
        author: mejor.author ?? todos.find((r) => r.author)?.author ?? null,
        year: ol?.year ?? mejor.year ?? todos.find((r) => r.year)?.year ?? null,
        // Una tapa de otra edición es mejor que ninguna: en la grilla, un libro
        // sin portada es un rectángulo con el título.
        coverUrl: mejor.coverUrl ?? todos.find((r) => r.coverUrl)?.coverUrl ?? null,
        publisher: editorial,
      };
    })
    // El mismo resultado puede caer en dos grupos (la misma edición con título
    // distinto en cada consulta): la lista no puede repetir keys.
    .filter((r) => !vistos.has(r.id) && Boolean(vistos.add(r.id)))
    .slice(0, limite);
}

// ─── Red ─────────────────────────────────────────────────────────────────────

async function pedir(
  url: URL,
  signal?: AbortSignal,
  ms = TIMEOUT_MS,
): Promise<unknown> {
  try {
    const timeout = AbortSignal.timeout(ms);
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
  // Elige, de cada obra, la edición en castellano si existe.
  url.searchParams.set("lang", "es");
  // Pedir solo los campos que se usan: la respuesta completa es enorme y es
  // buena parte de por qué la consulta tarda.
  url.searchParams.set(
    "fields",
    "key,title,author_name,first_publish_year,cover_i,editions,editions.key,editions.title,editions.publisher,editions.cover_i",
  );
  return url;
}

/**
 * Open Library filtra por editorial a nivel edición. Se busca por las palabras
 * propias del nombre ("blackie", no "Blackie Books") porque el campo se carga
 * a mano y la misma editorial aparece como "Planeta", "Editorial Planeta" o
 * "Editorial Planeta, S. A.".
 */
const urlOpenLibraryEditorial = (libro: string, editorial: string) =>
  urlOpenLibrary(
    // Sin artículos: con el filtro puesto, "la odisea" no encuentra nada y
    // "odisea" sí.
    `${palabras(libro).filter((p) => !VACIAS.has(p)).join(" ") || libro} publisher:"${firmaEditorial(editorial).join(" ")}"`,
  );

function urlAppleBooks(q: string, pais: "ES" | "MX") {
  const url = new URL("https://itunes.apple.com/search");
  url.searchParams.set("term", q);
  url.searchParams.set("media", "ebook");
  url.searchParams.set("limit", String(POR_FUENTE));
  url.searchParams.set("country", pais);
  return url;
}

function urlInventaire(q: string, tipo: "works" | "publishers") {
  const url = new URL("https://inventaire.io/api/search");
  url.searchParams.set("types", tipo);
  url.searchParams.set("search", q);
  url.searchParams.set("lang", "es");
  url.searchParams.set("limit", String(tipo === "works" ? POR_FUENTE : 5));
  return url;
}

/** Lo que dé la promesa si llega antes de `ms`; si no, `porDefecto`. */
function aTiempo<T>(promesa: Promise<T>, ms: number, porDefecto: T): Promise<T> {
  return Promise.race([
    promesa,
    new Promise<T>((resolve) => setTimeout(() => resolve(porDefecto), ms)),
  ]);
}

/** Lo que se espera a Inventaire una vez que llegaron las fuentes rápidas. */
const GRACIA_INVENTAIRE_MS = 300;

export async function searchBooks(
  query: string,
  signal?: AbortSignal,
): Promise<BookResult[]> {
  const q = query.trim().replace(/\s+/g, " ");
  if (q.length < 3) return [];

  // Con "editorial" escrito no hace falta adivinar: la consulta filtrada sale
  // junto con las demás.
  const explicita = separarEditorial(q);
  const conEditorial = (c: Consulta) =>
    c.editorial
      ? pedir(urlOpenLibraryEditorial(c.libro, c.editorial), signal).then(parseOpenLibrary)
      : Promise.resolve([]);

  const { libro } = explicita;
  // A Apple España se le pregunta con la editorial incluida: busca también en
  // la descripción, que es donde la nombra. México va sin ella, por si eso
  // deja afuera la edición que sí tiene.
  const conTodo = explicita.editorial ? `${libro} ${explicita.editorial}` : q;

  // Inventaire sale a la par, pero no se lo espera: es la fuente más lenta y
  // la que menos aporta.
  const obras = pedir(urlInventaire(libro, "works"), signal, TIMEOUT_INVENTAIRE_MS).then(
    parseInventaire,
  );
  const editoriales = explicita.editorial
    ? Promise.resolve([])
    : pedir(urlInventaire(q, "publishers"), signal, TIMEOUT_INVENTAIRE_MS).then(parseEditoriales);

  const [filtrada, ol, appleES, appleMX] = await Promise.all([
    conEditorial(explicita),
    pedir(urlOpenLibrary(libro), signal).then(parseOpenLibrary),
    pedir(urlAppleBooks(conTodo, "ES"), signal).then(parseAppleBooks),
    pedir(urlAppleBooks(libro, "MX"), signal).then(parseAppleBooks),
  ]);
  const [inventaire, nombres] = await Promise.all([
    aTiempo(obras, GRACIA_INVENTAIRE_MS, []),
    aTiempo(editoriales, GRACIA_INVENTAIRE_MS, []),
  ]);

  // Sin "editorial" escrito, se la busca primero en el diccionario de
  // Inventaire y, si no, en lo que devolvieron los catálogos.
  let consulta = explicita;
  if (!explicita.editorial) {
    const porNombre = separarEditorial(q, nombres);
    const candidatos = [...ol, ...appleES, ...appleMX];
    // La misma guarda que con lo que devolvieron los catálogos: si existe una
    // editorial "Ediciones del Mar", "el viejo y el mar" sigue siendo un título.
    consulta =
      porNombre.editorial && !esDelLibro(firmaEditorial(porNombre.editorial), candidatos)
      ? porNombre
      : (detectarEnResultados(q, candidatos) ?? explicita);
  }

  // La editorial se reconoció recién ahora: segunda vuelta, solo a Open
  // Library, que es la única que filtra por ella.
  const deLaEditorial =
    !explicita.editorial && consulta.editorial ? await conEditorial(consulta) : filtrada;

  return combinarResultados(consulta, [deLaEditorial, ol, appleES, appleMX, inventaire]);
}
