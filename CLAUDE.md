# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

hubby es una app personal (un solo usuario, sin equipos ni compartir) de Next.js 16
App Router + Supabase. El `README.md` documenta el producto y el deploy; acá está lo
operativo y las trampas que no se ven leyendo un archivo suelto.

## Comandos

El proyecto usa **pnpm**. Nunca `npm install`.

| Comando         | Qué hace                                                     |
| --------------- | ------------------------------------------------------------ |
| `pnpm dev`      | Servidor de desarrollo                                       |
| `pnpm build`    | Build de producción                                          |
| `pnpm test`     | Vitest, una sola corrida                                     |
| `pnpm lint`     | ESLint                                                       |
| `pnpm db:link`  | Asocia el repo al proyecto Supabase (una sola vez): `Hubby SP` |
| `pnpm db:push`  | Aplica las migraciones de `supabase/migrations/`             |
| `pnpm db:types` | Vuelca el esquema real en `lib/supabase/types.generated.ts`  |

Un test solo: `pnpm exec vitest run lib/modules/tasks-reset.test.ts`, o por nombre con
`pnpm exec vitest run -t "buildGrocerySummary"`.

`vitest.config.mts` solo incluye `lib/**/*.test.ts` — entorno node, sin DOM. Los tests
de las funciones puras de módulos que viven en `app/(app)/<slug>/summary.ts` van igual
en `lib/modules/`, importando por alias `@/`. Un `*.test.ts` dentro de `app/` no lo
corre nadie.

## Arquitectura

### Registro de módulos

`lib/modules/registry.ts` es la única fuente de verdad: el panel y la navegación se
derivan de ese array. El `id` de cada módulo es el nombre de su tabla en singular
(`grocery_item` → `grocery_items`).

**Las dos separaciones que no se pueden romper:**

1. **`registry.ts` es client-safe, `summaries.ts` es `server-only`.** El registry lo
   consume código de cliente; meterle un import de servidor arrastra `next/headers` al
   bundle del navegador y el build falla. Los resúmenes se registran aparte, indexados
   por `id`, en `lib/modules/summaries.ts`.

2. **Un módulo caído no se lleva la home.** El panel junta los resúmenes con
   `Promise.all`, que rechaza entero apenas uno falla — y sin home no hay navegación,
   porque no hay toolbar ni sidebar. Cada resumen pasa por `resumenAislado()`
   ([lib/modules/safe-summary.ts](lib/modules/safe-summary.ts)): la tarjeta se degrada a
   "No se pudo cargar" con urgencia 0 y el error queda en el log del servidor.

### Anatomía de un módulo

Los cinco módulos siguen la misma forma en `app/(app)/<slug>/`:

| Archivo        | Qué es                                                            |
| -------------- | ----------------------------------------------------------------- |
| `page.tsx`     | Server Component: lee y arma el encabezado                        |
| `queries.ts`   | Lecturas. `server-only`, sin filtrar por `user_id`                |
| `actions.ts`   | Server Actions de escritura, cada una con su `revalidatePath`     |
| `summary.ts`   | `build*Summary()` puro + `get*Summary()` que consulta             |
| `loading.tsx`  | Esqueleto con la misma silueta que la pantalla real               |
| `<nombre>.tsx` | Client Component con la interacción (`pantry`, `library`, …)      |

Las reglas de negocio se sacan a funciones puras (los `build*Summary`, `reset.ts` de
tareas) y se testean sin base de datos. `getGrocerySummary` es el modelo a copiar:
`count: "exact"` + `limit` en una sola ida y vuelta.

Toda escritura revalida `/` además de su propia ruta: el panel muestra sus contadores.

Agregar un módulo: migración → tipos en `lib/supabase/types.ts` → entrada en
`registry.ts` → carpeta en `app/(app)/` → alta en `summaries.ts` → test de la función
pura en `lib/modules/`. Mergear sin correr `pnpm db:push` es la forma conocida de dejar
la tarjeta en "No se pudo cargar".

### Datos y sesión

- **RLS es la seguridad, no el código.** Nunca filtrar por `user_id` en las consultas:
  la política de dueño ya lo hace en la base. Repetirlo da la falsa impresión contraria.
- **Todo archivo que consulte la base lleva `import "server-only";` como primera línea.**
- `lib/supabase/types.ts` está escrito a mano y es el que importa la app (incluye alias
  como `GroceryItem`, `Book`, `Wish`, `BookStatus` que el CLI no genera). `pnpm db:types`
  escribe `types.generated.ts`, que sirve para comparar contra el esquema real y **no**
  reemplaza al otro.
- Sin credenciales de Supabase la app no rompe: `lib/supabase/config.ts` lo detecta y
  `app/(app)/layout.tsx` redirige a `/setup`.
- Una migración por cambio en `supabase/migrations/`. Cada tabla de módulo repite la
  convención del init: `user_id uuid not null default auth.uid()` con `on delete cascade`,
  RLS con política de dueño para `authenticated`, índice que cubra el acceso real de la
  pantalla, trigger `set_updated_at`, e índice único sobre `lower(trim(nombre))` donde no
  se quieran repetidos.
- **Toda tabla nueva lleva `grant select, insert, update, delete … to authenticated`** (y
  toda función que se llame por RPC, su `grant execute`). Las versiones nuevas de Supabase
  ya no los dan por defecto: sin el grant, RLS deja pasar y PostgREST igual responde
  "permission denied", y la tarjeta queda en "No se pudo cargar". `calendar_events` fue
  la primera tabla creada en "Hubby SP" después de la mudanza.

### Infraestructura

Desde 2026-11-21 la base vive en **São Paulo** (`Hubby SP`, ref `kiidscaeqefurjnlesbf`,
`sa-east-1`) y las funciones de Vercel están fijadas al lado con `vercel.json`
(`regions: ["gru1"]`). Antes estaban en Montreal y Virginia, y cada consulta desde Argentina
tardaba ~220ms; ahora ~60ms. El proyecto viejo (`qbpntzkijavryptbxxwd`, `ca-central-1`) quedó
pausado como respaldo. La base y las funciones tienen que quedar en la misma región.

El servidor lee la sesión con `getClaims()` (`lib/supabase/server.ts` y `proxy.ts`), nunca con
`getUser()`: el proyecto firma con ES256 y los claims se verifican localmente, sin ir al servidor
de Auth.

### Calendario

- Los feriados nacionales no se guardan: `app/(app)/calendario/feriados.ts` los pide a
  ArgentinaDatos con `next: { revalidate }` de una semana y un timeout de 3 s, porque el
  panel espera todos los resúmenes y un servicio colgado no puede dejar la home en blanco.
  Si falla, el calendario se ve sin ellos y lo avisa. Un 404 es un año sin decretar, no
  una falla.
- La lógica de la planilla es pura y está en `grilla.ts` (qué día es no laborable, en qué
  carril va cada barra, cuánto texto entra) y `fechas.ts`. Las fechas son texto
  `YYYY-MM-DD` y las cuentas pasan por `Date.UTC`, nunca por la hora local del navegador.
- **Las categorías son datos, no código** (`calendar_categories`): nombre, color (una clave de
  la paleta o un hex), estilo (`solido`, `punteado`, `contorno`, `texto`, `numero`), si no se
  trabaja y si la usan los feriados nacionales (una sola, por índice único: la app suelta la
  anterior antes de marcar la nueva). Cómo se pinta lo resuelve `.cat` + `data-estilo` en
  `globals.css` a partir de `--cat`, que arma `pintura()` en `categorias.ts`; a un color propio
  se le corrige el texto con `light-dark()` para que pase AA en los dos temas. Una fecha apunta a
  su categoría con una foránea compuesta `(category_id, user_id)` y sin cascada: borrar una
  categoría con fechas falla, así que la app primero las mueve o las borra.
- En la compu, el mes se abre al pasar el mouse (`use-ensanchar.ts`, cuentas en `ancho.ts`): se
  ensancha para los nombres cortados con "…" y lo de adentro se corre a un costado para que se lea
  lo de afuera que tapaba. Las barras se ubican con `left` en px desde `sangria()`; no tocar sus
  medidas a mano, que el mes abierto cuenta con ellas. La grilla va en dos semestres: con 6 + 6
  cada uno es su grilla y se mueve solo su fila; con 12 en fila son `display: contents`. Las
  columnas son siempre `minmax(0, Nfr)` para que `grid-template-columns` interpole.
- El `id` de un evento nuevo lo genera el cliente: así la barra optimista y la fila que
  vuelve de la base son la misma y no sale una para entrar la otra.
- Son 365 botones: `MonthColumn` y cada fila están memorizadas y las filas se comparan por
  valor. Pasarles una función nueva o un objeto nuevo en cada render vuelve a pintar el año
  entero (en dev, ~250 ms por guardado).
- Los breakpoints arbitrarios van en `rem` (`min-[87.5rem]:`), no en `px`: Tailwind ordena
  por valor dentro de cada unidad y una regla en px quedaba antes que `md:` y perdía.

### Trabajo diferido (tareas)

El reinicio de las listas no lo corre ningún proceso de fondo: se calcula al leer, en
`app/(app)/tareas/queries.ts`, con las reglas puras de `reset.ts`. "Qué día es hoy acá"
vive en `lib/fecha.ts` (`hoyLocal`), compartido con el calendario. Al aplicarlo, primero
se destildan las tareas y **después** se mueve `last_reset_on` — al revés se pierde el
reinicio hasta la vuelta siguiente, que en una lista anual es un año. Se guarda la fecha
que tocaba, no la de hoy. Las fechas se manejan como texto `YYYY-MM-DD` (son fechas de
calendario, no instantes) y en la zona `America/Argentina/Buenos_Aires`.

## Sistema visual

Desde 2026-11 hubby usa el **UI Kit de COSRX AR** (Innovate, `~/Desktop/Innovate/cosrx-theme`), igual
que Platita: ver `docs/plans/2026-11-21-rediseno-cosrx-design.md`. Antes de tocar el look, leer
también `docs/plans/2026-08-01-ui-color-pertenencia-design.md`: hay tres rediseños rechazados y la
regla de color sigue vigente.

- **La regla:** el color no marca urgencia, marca pertenencia. El acento (salvia `#4a7a5b`, el lugar
  que el kit le da al amarillo) va en los detalles: íconos, marcas, focos, el contador. Lo que
  reclama atención se distingue por relleno, sólido contra lavado. Hay un solo acento para toda la
  app.
- **UI clara, sin bloques negros ni de color.** Fondo blanco, bloques en gris producto (`--sand`),
  tarjetas blancas con borde de 10px. El negro del kit es solo para texto. El rojo del kit es solo
  para lo destructivo.
- **Forma:** píldoras para lo que se toca (botones, buscadores, segmentados, chips); etiquetas de
  4px.
- **Tipografía:** Hanken Grotesk (texto) y Mona Sans (`display-tight` para titulares expandidos,
  `cifra` para números importantes en bold). Son reemplazos libres: Maison Neue y Piek son licencia
  del cliente y no se usan.
- **Rótulos:** `eyebrow` (versalitas con el punto del acento). Nunca el formato `[/ … /]`.
- **Formularios:** el campo del kit es `field` (subrayado, la línea del acento crece al enfocar).
  Se editan en una `Sheet` (`components/ui/sheet.tsx`): `<dialog>` nativo, abajo en el teléfono y
  modal desde 760px. Un campo con `data-autofocus` recibe el foco al abrir.
- Los tokens están en `app/globals.css`, con los nombres semánticos de antes (`paper`, `card`,
  `sand`, `ink`, `accent`, `danger`…). El oscuro redefine solo esa capa. No hardcodear colores.

Dos reglas que el código da por sentadas:

- **Todo ícono va adentro de un `IconChip`.** Las excepciones están enumeradas con su motivo en
  `lib/design/icon-usage.test.ts`, indexadas por `ruta:NombreDelIcono`. Un ícono suelto nuevo hace
  fallar el test hasta que se lo envuelve o se lo justifica ahí. Los íconos son SVG propios en
  `components/ui/icons.tsx`, con los nombres que tenían en Phosphor.
- **Todo cambio de estado se anima**, con CSS y las curvas de `app/globals.css`
  (`--ease-out-kit`, `--ease-spring-kit`, `--t-*`). No hay librería de animación:
  - Filas y bloques que entran y salen: `PresenceList` y `Reveal`
    (`components/hubby/presence.tsx`). Un bloque suelto dentro de un `flex gap-*` declara ese gap
    con `[--presence-gap:…]` para no dejar un salto al irse.
  - Grillas (la de Libros): `PresenceGrid` (`components/hubby/presence-grid.tsx`). Lo que se va
    sale del flujo y se desvanece en su lugar; lo que se mueve se anima con FLIP sobre `translate`.
    `translate` es del FLIP y `transform` del arrastre: ninguno de los dos va a mano en una celda.
  - Reordenar arrastrando, en lista o en grilla: `useReorder` (`components/hubby/use-reorder.ts`).
    Mide contra un contenedor `relative`, como el de `PresenceGrid`.
  - Páginas: `<ViewTransition default="page">` en `app/(app)/layout.tsx`. Lo que no es navegación
    (el tema) pasa por `withViewTransition`.
  - Con `prefers-reduced-motion` las animaciones duran 0,01ms en vez de desaparecer, para que
    `animationend` siga llegando y las filas que salen se desmonten.

Clases con `cn()` de `lib/utils.ts`, no `twMerge` pelado: la escala tipográfica del
`@theme` está registrada ahí y sin eso tailwind-merge confunde `text-headline` con
`text-primary` y descarta una de las dos.

## Trampas conocidas

- **`proxy.ts`, no `middleware.ts`.** En Next 16 el archivo se llama así y exporta
  `proxy`. Adentro, **no meter nada entre `createServerClient()` y `getUser()`**:
  cualquier `await` en el medio desincroniza el refresh del token y produce logouts
  aleatorios. Y devolver `supabaseResponse` tal cual — recrearlo descarta las cookies
  recién refrescadas.
- **`next.config.ts` fija `turbopack.root` con `process.cwd()`, no `import.meta.url`.**
  Next compila ese archivo a una ruta temporal. `vitest.config.mts` hace lo opuesto (usa
  `import.meta.url`) porque Vite lo carga desde su ubicación real: son casos inversos a
  propósito, están comentados en ambos archivos.
- **`vitest.config.mts` aliasea `server-only` a `node_modules/server-only/empty.js`.** Sin
  eso, cualquier test que alcance un archivo de servidor revienta al importarlo.
- Las transiciones de página usan el `<ViewTransition>` de React con
  `experimental.viewTransition` en `next.config.ts` (tipos en `types/react-canary.d.ts`), como
  Platita. Reemplaza al `startViewTransition` a mano, que solo animaba las tarjetas del panel. La
  `<ViewTransition>` tiene que estar en el layout, que persiste: adentro de una página se remonta y
  no anima. **Anima solo las transiciones de tipo `navegar`** (`NAVEGAR` en
  `lib/transition-names.ts`), así que todo `<Link>` que cambia de pantalla lleva
  `transitionTypes={NAVEGAR}`. Con `default="page"` a secas también se disparaba en cada
  revalidación de una Server Action: marcar un producto hacía salir y entrar la pantalla entera. El título compartido de cada módulo (`moduleTitleTransition`) tiene que ser único en la
  pantalla.
- **`experimental.appNewScrollHandler` no se saca.** Con el manejador de scroll de siempre, al
  navegar Next busca el primer elemento del segmento nuevo y encuentra la metadata que React subió
  al `<head>` (`<title>`, `<meta>`, `<script>`). La descarta por invisible y deja el scroll de la
  navegación pendiente, y lo aplica la revalidación siguiente: marcar un producto después de entrar
  desde el panel mandaba la pantalla arriba de todo. El código de Next remite a esta opción para
  este caso.
- `useOptimistic` actualiza en el carril síncrono, y las `<ViewTransition>` de React solo se
  activan con transiciones. Por eso las filas no animan con React: animan con `PresenceList`.
- `app/(app)/layout.tsx` lleva `export const dynamic = "force-dynamic"`: todo lo que
  cuelga de ahí depende de la sesión y sin eso el build intenta prerenderizarlo y falla.

## Convenciones

- El texto de interfaz va en **español rioplatense** (voseo): "tocá", "deslizá", "agregá".
- Comentarios y documentación también en español. Los comentarios explican *por qué*, no
  *qué* — mirar los existentes antes de escribir uno.
- Commits en español, en imperativo, **sin tildes en el mensaje**, con prefijo tipo
  `feat(modulo):` / `fix(ui):` / `docs:`.
- Los mensajes de error de Supabase no se muestran crudos en pantalla (filtran nombres de
  tablas y columnas): van al log del servidor y al usuario le llega algo accionable. Ver
  `describe()` en `app/(app)/supermercado/actions.ts`, que nombra explícitamente el caso
  de esquema desactualizado.
