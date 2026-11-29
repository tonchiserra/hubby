import { PageHeader } from "@/components/hubby/page-header";
import { hoyLocal } from "@/lib/fecha";
import { moduleTitleTransition } from "@/lib/transition-names";
import { Calendario } from "./calendar";
import { getFeriados } from "./feriados";
import { getCategorias, getEvents } from "./queries";

export const metadata = { title: "Calendario" };

/** Un año fuera de esto es un parámetro roto, no un año que alguien quiera ver. */
const ANIO_MIN = 2000;
const ANIO_MAX = 2100;

function entero(valor: string | undefined, min: number, max: number): number | null {
  if (!valor || !/^\d+$/.test(valor)) return null;
  const n = Number(valor);
  return n >= min && n <= max ? n : null;
}

const plural = (n: number, singular: string, plural: string) =>
  `${n} ${n === 1 ? singular : plural}`;

export default async function CalendarioPage({
  searchParams,
}: {
  // `year` y no `anio`: la URL se ve en la barra, y sin eñe se lee mal.
  // `month` para no mezclar idiomas en la misma URL.
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const params = await searchParams;
  const hoy = hoyLocal(new Date());
  const anioHoy = Number(hoy.slice(0, 4));
  const anio = entero(params.year, ANIO_MIN, ANIO_MAX) ?? anioHoy;

  // Las lecturas en paralelo: no dependen una de la otra, y los feriados casi
  // siempre salen del caché.
  const [eventos, categorias, { feriados, ok }] = await Promise.all([
    getEvents(anio),
    getCategorias(),
    getFeriados(anio),
  ]);

  // El mes que se ve primero en el teléfono: el pedido, el de hoy o enero.
  const mesPedido = entero(params.month, 1, 12);
  const mesInicial =
    mesPedido !== null ? mesPedido - 1 : anio === anioHoy ? Number(hoy.slice(5, 7)) - 1 : 0;

  return (
    // Desde 1400px la planilla entera entra a lo ancho, como en la hoja de
    // cálculo: la página se sale del ancho común de hubby para mostrar los doce
    // meses en una fila en vez de partirlos en dos.
    //
    // El corte va en rem (87.5rem = 1400px) y no en px: Tailwind ordena los
    // breakpoints por valor dentro de cada unidad, y con px la regla quedaba
    // antes que la de `md:` y perdía contra ella.
    <div className="flex flex-col gap-6 min-[87.5rem]:mx-[calc((100%-min(100vw-4rem,100rem))/2)]">
      <PageHeader
        back={{ href: "/" }}
        transitionName={moduleTitleTransition("calendario")}
        title="Calendario"
        subtitle={
          eventos.length === 0
            ? `${anio} · ${plural(feriados.length, "feriado", "feriados")}`
            : `${anio} · ${plural(eventos.length, "fecha", "fechas")} · ${plural(feriados.length, "feriado", "feriados")}`
        }
      />
      {/* Con `key` por año: al cambiar de año el calendario arranca de nuevo
          -el mes, el foco- en vez de arrastrar el estado del año anterior. */}
      <Calendario
        key={anio}
        anio={anio}
        hoy={hoy}
        eventos={eventos}
        categorias={categorias}
        feriados={feriados}
        feriadosOk={ok}
        mesInicial={mesInicial}
      />
    </div>
  );
}
