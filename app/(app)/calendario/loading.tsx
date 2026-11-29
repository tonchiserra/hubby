import { PageHeader } from "@/components/hubby/page-header";
import { moduleTitleTransition } from "@/lib/transition-names";

/**
 * Esqueleto con la silueta de la planilla: la barra, la leyenda y las
 * columnas de los meses. Hace que la ruta commitee al instante, que es lo que
 * permite que la view transition anime enseguida en vez de esperar la consulta.
 */
export default function Loading() {
  return (
    <div className="flex flex-col gap-6 min-[87.5rem]:mx-[calc((100%-min(100vw-4rem,100rem))/2)]">
      <PageHeader
        back={{ href: "/" }}
        transitionName={moduleTitleTransition("calendario")}
        title="Calendario"
        subtitle="Cargando…"
      />
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <div className="skeleton size-10 rounded-full" />
            <div className="skeleton h-10 w-40 rounded-full md:w-20" />
            <div className="skeleton size-10 rounded-full" />
          </div>
          <div className="skeleton h-11 w-12 rounded-full sm:w-28" />
        </div>
        <div className="skeleton h-4 w-3/4 rounded" />
        <div className="grid items-start gap-2 md:grid-cols-6 min-[87.5rem]:grid-cols-12">
          {Array.from({ length: 12 }, (_, i) => (
            <div
              key={i}
              className={`bg-card border-line overflow-hidden rounded-lg border ${i > 0 ? "max-md:hidden" : ""}`}
            >
              <div className="hairline-b flex h-10 items-center px-3 md:h-8 md:px-2.5">
                <div className="skeleton h-3.5 w-16 rounded" />
              </div>
              <div className="flex flex-col">
                {Array.from({ length: 31 }, (_, d) => (
                  <div
                    key={d}
                    className="border-line/70 flex h-11 items-center gap-3 border-t px-3 first:border-t-0 md:h-[1.375rem] md:gap-1.5 md:px-1"
                  >
                    <div className="skeleton size-5 rounded-full md:size-3" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
