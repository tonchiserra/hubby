# Módulo Calendario

**Fecha:** 2026-11-29
**Estado:** implementado, sin commitear

## Qué se pidió

Pasar a hubby la planilla "Calendario 2026" de Google Sheets: no una agenda del día a día
como Google Calendar, sino el año de un vistazo para ver fechas importantes, feriados y
marcar vacaciones o posibles vacaciones. Con el diseño del resto de la app.

## Cómo era la planilla

Doce columnas, una por mes, y 31 filas, una por día: número, inicial del día (D L M M J V S)
y una celda de texto. La leyenda tenía cuatro colores:

| Planilla | Qué era | En hubby |
|---|---|---|
| Rosa en el número | Feriado | El número y la inicial en el lavado del acento. Los nacionales vienen solos; los demás (24 y 31 de diciembre) son eventos `feriado` |
| Verde | Confirmado | Barra sólida del acento, texto blanco |
| Amarillo | Posible | Barra lavada con borde punteado |
| Azul | IG-Day | `libre` ("Día libre"): barra blanca con contorno del acento |
| Texto gris chico, sin color | "Inicio Black Friday" | `nota`: barra de papel con borde gris |
| Gris claro en la celda | Fin de semana | El gris producto del kit: "no se trabaja" |
| Gris oscuro | Días que ya pasaron | Número apagado y barras en lavado, sin bloques oscuros |

La regla de color de hubby se mantiene: un solo acento, y el estado lo dice el relleno
(sólido, lavado, contorno, papel), no un color distinto por tipo. El rojo sigue reservado para
lo destructivo, por eso el feriado no es rosa.

## Decisiones

- **El gris es "no se trabaja"**: fin de semana, feriado o día libre. Así un fin de semana largo
  se ve como un bloque, que es lo que se busca en la planilla al pensar vacaciones.
- **Un evento es un rango de días** (`starts_on`, `ends_on`, inclusivos) y se dibuja como una
  barra vertical que ocupa sus filas, con el nombre una sola vez y no repetido en cada día.
- **Los planes que se pisan se anidan.** En la planilla "Viña del Mar" borraba un día de
  "Santiago Chile". Acá lo que empieza antes (o, si empiezan juntos, lo más largo) va afuera y
  lo demás adentro: "Vacaciones Chile" › "Santiago Chile" › "Viña del Mar". Los carriles se
  asignan para todo el año, así una barra no cambia de profundidad al cruzar de mes.
- **Feriados nacionales automáticos** desde ArgentinaDatos (`/v1/feriados/{año}`), con caché
  de una semana y timeout de 3 s. Incluyen trasladables y puentes, que es lo que más trabajo
  daba cargar a mano.
- **Tres tamaños**: en el teléfono, un mes por vez con filas tocables de 44 px (flechas,
  selector de mes y deslizar de costado); desde 768 px, seis columnas por fila; desde 1400 px,
  los doce meses en una fila, como la planilla, saliéndose del ancho común de la app.
- **Se interactúa con el día.** Tocar un día vacío abre el formulario; uno con planes abre la
  lista del día. Con el mouse se arrastra sobre varios días para marcar un rango, como al
  seleccionar celdas. Con teclado, las flechas recorren la grilla y hay un solo Tab.
- **Panel:** reclama lo que pasa esta semana (hoy y seis días más), feriados incluidos, y es el
  único módulo que muestra los próximos tres aunque no reclame nada.

## Lo que apareció en el camino

Al levantar el repo contra una Supabase local nueva, todas las tarjetas del panel daban
"permission denied". Las versiones nuevas de Supabase ya no le dan select/insert/update/delete
a `authenticated` sobre las tablas que crea una migración. En "Hubby SP" las tablas existentes
conservan los permisos del volcado de la mudanza, pero `calendar_events` es la primera tabla
nueva desde entonces, así que su migración los da explícitos, y
`20261129110000_permisos_explicitos.sql` hace lo mismo con las tablas y funciones anteriores
(en producción no cambia nada; sirve para que el repo levante en un proyecto nuevo).

## Pendiente

- Aplicar las dos migraciones en producción: `pnpm db:push`.
