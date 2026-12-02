"use client";

import { memo, useState } from "react";
import { merge, type Entry } from "@/components/hubby/presence";
import { cn } from "@/lib/utils";
import { capitalizar, fechaLarga } from "./fechas";
import { pintura } from "./categorias";
import { CARRIL_MAXIMO, lugarAlCostado, sangria } from "./ancho";
import type { Barra, Dia, Mes } from "./grilla";

/**
 * Una columna de la planilla: el mes de arriba abajo, un día por fila, con su
 * número y su inicial a la izquierda y los planes como barras verticales.
 *
 * Las medidas salen de variables que define el contenedor (`--fila`, `--num`,
 * `--letra`, `--lh`): la misma columna es la fila de 22px de la vista anual en
 * la compu y la de 44px, tocable, del mes suelto en el teléfono.
 *
 * Las barras van en una capa aparte, encima de los días y sin eventos de
 * puntero: tocar una barra es tocar el día que tiene abajo. Así hay una sola
 * forma de abrir algo -el día- y arrastrar para marcar un rango funciona
 * también por encima de lo ya cargado.
 */
/**
 * Memorizada, igual que cada fila: son 365 botones, y marcar un rango con el
 * mouse cambia el estado en cada día que se cruza. Sin esto se volvía a
 * pintar el año entero por cada fila; así se pinta solo el mes del rango.
 * Por eso el padre le pasa `foco` y `tramo` solo si caen en este mes.
 *
 * Avisa cuando el mouse entra y sale para que el padre la abra: ensanchar es
 * cosa de la grilla, no de la columna, y para saber cuánto hay que medirla
 * entera. Abierta, recibe dónde va cada barra en `abierto`.
 */
export const MonthColumn = memo(function MonthColumn({
  mes,
  activo,
  actual,
  foco,
  tramo,
  abierto,
  onDia,
  onPointerDownDia,
  onPointerEnterDia,
  onEntrar,
  onSalir,
}: {
  mes: Mes;
  /** Es el mes que se ve en el teléfono. */
  activo: boolean;
  /** Es el mes de hoy. */
  actual: boolean;
  /** La fecha que recibe el Tab, si es de este mes: hay una sola en la grilla. */
  foco: string | null;
  /** Las filas de este mes que caen en el rango que se marca con el mouse. */
  tramo: Tramo | null;
  /**
   * El mouse está encima: dónde empieza cada barra, ya corrida para que se
   * lea lo que tapa. Null en reposo.
   */
  abierto: Readonly<Record<string, number>> | null;
  onDia: (fecha: string) => void;
  onPointerDownDia: (fecha: string, e: React.PointerEvent) => void;
  onPointerEnterDia: (fecha: string) => void;
  /** El mouse entró al mes: le pasa la columna para que se mida. */
  onEntrar: (mes: Mes, columna: HTMLElement) => void;
  onSalir: () => void;
}) {
  const [barras, quitarBarra] = useBarrasConSalida(mes.barras);

  return (
    <section
      data-activo={activo || undefined}
      data-abierto={abierto ? "" : undefined}
      aria-label={`${mes.nombre}${actual ? ", el mes de hoy" : ""}`}
      // Solo el mouse: en el teléfono un toque también "entra", y ahí se ve un
      // mes por vez a todo el ancho.
      onPointerEnter={(e) => e.pointerType === "mouse" && onEntrar(mes, e.currentTarget)}
      onPointerLeave={(e) => e.pointerType === "mouse" && onSalir()}
      className={cn(
        "mes bg-card border-line overflow-hidden rounded-lg border",
        // En el teléfono se ve un mes por vez.
        "max-md:[&:not([data-activo])]:hidden",
      )}
    >
      <h2
        className={cn(
          "hairline-b flex h-10 items-center gap-2 px-3 md:h-8 md:px-2.5",
          "text-subhead md:text-footnote display-tight font-semibold",
          actual ? "text-accent" : "text-ink",
        )}
      >
        {mes.nombre}
      </h2>

      <div className="relative" style={{ height: `calc(var(--fila) * ${mes.dias.length})` }}>
        {mes.dias.map((dia) => (
          <DiaFila
            key={dia.fecha}
            dia={dia}
            tabbable={dia.fecha === foco}
            onDia={onDia}
            onPointerDownDia={onPointerDownDia}
            onPointerEnterDia={onPointerEnterDia}
          />
        ))}

        <div
          aria-hidden
          data-capa
          className="pointer-events-none absolute inset-y-0 right-0 left-[calc(var(--num)+var(--letra))]"
        >
          {barras.map((e) => (
            <BarraVertical
              key={e.key}
              barra={e.item}
              izquierda={abierto?.[e.key] ?? sangria(e.item.carril)}
              lugar={abierto ? lugarAlCostado(e.item, mes.barras, abierto) : null}
              entrando={e.entering}
              saliendo={e.leaving}
              onSalio={quitarBarra}
            />
          ))}

          {/* El rango que se está marcando va encima de todo: es lo que se
              está por crear, y tiene que leerse aunque pase sobre un viaje. */}
          {tramo && (
            <div
              className={cn(
                "bg-accent/12 ring-accent absolute inset-x-0.5 rounded-md ring-2 ring-inset",
                "transition-[top,height] duration-150 ease-out",
              )}
              style={{
                top: `calc(var(--fila) * ${tramo.fila})`,
                height: `calc(var(--fila) * ${tramo.dias})`,
              }}
            />
          )}
        </div>
      </div>
    </section>
  );
});

export type Tramo = { fila: number; dias: number };

/** Qué filas de este mes caen en el rango que se está marcando. */
export function tramoSeleccionado(
  mes: Mes,
  seleccion: { desde: string; hasta: string } | null,
): Tramo | null {
  if (!seleccion) return null;
  const dentro = mes.dias.filter(
    (d) => d.fecha >= seleccion.desde && d.fecha <= seleccion.hasta,
  );
  if (dentro.length === 0) return null;
  return { fila: dentro[0].dia - 1, dias: dentro.length };
}

/**
 * La fila de un día. Es un botón entero: tocarla abre el día. El gris de fondo
 * es "no se trabaja" -fin de semana, feriado o algo de una categoría que no se
 * trabaja-, y por eso un fin de semana largo se ve como un solo bloque, que es
 * lo que se busca en la planilla al pensar vacaciones.
 */
type DiaFilaProps = {
  dia: Dia;
  tabbable: boolean;
  onDia: (fecha: string) => void;
  onPointerDownDia: (fecha: string, e: React.PointerEvent) => void;
  onPointerEnterDia: (fecha: string) => void;
};

const DiaFila = memo(function DiaFila({
  dia,
  tabbable,
  onDia,
  onPointerDownDia,
  onPointerEnterDia,
}: DiaFilaProps) {
  const marcado = dia.numero !== null;
  const descripcion = [
    capitalizar(fechaLarga(dia.fecha)),
    ...(dia.hoy ? ["hoy"] : []),
    ...dia.marcas.map((m) => `${m.rotulo.toLowerCase()}: ${m.titulo}`),
    ...dia.titulos,
  ].join(" · ");

  return (
    <button
      type="button"
      data-fecha={dia.fecha}
      tabIndex={tabbable ? 0 : -1}
      aria-label={descripcion}
      title={descripcion}
      onClick={() => onDia(dia.fecha)}
      onPointerDown={(e) => onPointerDownDia(dia.fecha, e)}
      onPointerEnter={() => onPointerEnterDia(dia.fecha)}
      className={cn(
        "group/dia absolute inset-x-0 grid h-(--fila) grid-cols-[var(--num)_var(--letra)_1fr] text-left",
        "transition-colors duration-300 ease-out",
        "focus-visible:z-10 focus-visible:-outline-offset-2",
        dia.noLaborable ? "bg-sand hover:bg-sand-deep" : "bg-card hover:bg-sand/70",
        // La línea entre días, salvo después del último del mes.
        dia.dia > 1 && "border-line/70 border-t",
      )}
      style={{ top: `calc(var(--fila) * ${dia.dia - 1})` }}
    >
      {/* El número y la inicial. El feriado se marca acá, como la casilla
          rosa de la planilla, pero con el lavado del color de su categoría:
          el rojo es solo para lo destructivo. */}
      <span
        data-estilo={marcado ? "numero" : undefined}
        style={marcado ? pintura(dia.numero!) : undefined}
        className={cn(
          "col-span-2 grid grid-cols-subgrid items-center transition-colors duration-300",
          marcado && "cat",
        )}
      >
        <span className="grid place-items-center">
          <span
            className={cn(
              "cifra grid size-7 place-items-center rounded-full md:size-[1.125rem]",
              "text-subhead md:text-[0.6875rem]",
              "transition-[background-color,color] duration-300",
              // Marcado, el número toma el color de la casilla, que pone `.cat`.
              dia.hoy
                ? "bg-accent text-accent-ink"
                : marcado
                  ? null
                  : dia.pasado
                    ? "text-ink-faint font-medium"
                    : "text-ink",
            )}
          >
            {dia.dia}
          </span>
        </span>
        <span
          className={cn(
            "text-footnote md:text-[0.625rem] font-semibold",
            marcado ? null : dia.pasado ? "text-ink-faint/70" : "text-ink-faint",
          )}
        >
          {dia.letra}
        </span>
      </span>

      {/* El nombre del feriado, en el lugar de las barras. Si hay un plan ese
          día no se escribe: la barra lo taparía, y el número lavado ya dice
          que es feriado. */}
      <span className="flex min-w-0 items-center px-2 md:px-1.5">
        {marcado && dia.titulos.length === 0 && (
          <span
            data-recorte
            className={cn(
              "text-footnote md:text-micro truncate",
              dia.pasado ? "text-ink-faint" : "text-ink-soft",
            )}
          >
            {dia.marcas.map((m) => m.titulo).join(" · ")}
          </span>
        )}
      </span>
    </button>
  );
}, mismaFila);

/**
 * Cada cambio en los eventos rearma el año y todos los días son objetos
 * nuevos. Se comparan por lo que muestran, no por identidad: así guardar un
 * plan vuelve a pintar los días que tocó y no los 365.
 */
function mismaFila(a: DiaFilaProps, b: DiaFilaProps): boolean {
  return (
    a.tabbable === b.tabbable &&
    a.onDia === b.onDia &&
    a.onPointerDownDia === b.onPointerDownDia &&
    a.onPointerEnterDia === b.onPointerEnterDia &&
    a.dia.fecha === b.dia.fecha &&
    a.dia.noLaborable === b.dia.noLaborable &&
    a.dia.hoy === b.dia.hoy &&
    a.dia.pasado === b.dia.pasado &&
    a.dia.numero === b.dia.numero &&
    a.dia.marcas.map((m) => `${m.rotulo}\t${m.titulo}`).join("\n") ===
      b.dia.marcas.map((m) => `${m.rotulo}\t${m.titulo}`).join("\n") &&
    a.dia.titulos.join("\n") === b.dia.titulos.join("\n")
  );
}

/**
 * La barra de un evento dentro del mes. Ocupa sus filas enteras, se mete hacia
 * adentro según su carril y no se redondea del lado por el que sigue en otro
 * mes: el viaje del 28 de diciembre al 3 de enero se ve cortado al borde, no
 * terminado.
 *
 * El nombre va en cada día, como en cada celda de la planilla: un viaje de
 * diez días dice "Bariloche" diez veces, y cualquier día que se mire dice qué
 * es sin subir a buscar el comienzo.
 *
 * En los días que le tapa una de adentro el nombre también está, pero no se
 * ve: aparece cuando el mes se abre y la de adentro se corre a un costado.
 */
function BarraVertical({
  barra,
  izquierda,
  lugar,
  entrando,
  saliendo,
  onSalio,
}: {
  barra: Barra;
  /** Dónde empieza: su sangría en reposo, corrida con el mes abierto. */
  izquierda: number;
  /** Con el mes abierto, el ancho del nombre en cada día que tapa una de adentro. */
  lugar: Map<number, number> | null;
  entrando: boolean;
  saliendo: boolean;
  onSalio: (key: string) => void;
}) {
  const { key, evento, estilo, color, fila, dias, sigueArriba, sigueAbajo } = barra;
  const carril = Math.min(barra.carril, CARRIL_MAXIMO);
  const aLaVista = new Set(barra.conTexto);
  // Un respiro arriba y abajo para que dos planes seguidos no se peguen, y uno
  // más por carril para que lo de adentro se lea como de adentro.
  const margen = 2 + carril;
  const arriba = sigueArriba ? 0 : margen;
  const abajo = sigueAbajo ? 0 : margen;
  // Los renglones se ubican contra la fila de la grilla, no contra la barra,
  // que arranca un poco más abajo (el respiro) y dentro de su borde.
  const corrimiento = arriba + (sigueArriba ? 0 : 1);

  return (
    <div
      // El color y el relleno los pone `.cat` según el estilo de la categoría
      // (globals.css), igual que en la leyenda y en las listas.
      data-estilo={estilo}
      data-pasada={barra.pasada || undefined}
      className={cn(
        "barra cat absolute overflow-hidden rounded-md border md:rounded-[5px]",
        "text-footnote md:text-micro leading-(--lh) font-semibold",
        sigueArriba && "rounded-t-none border-t-0",
        sigueAbajo && "rounded-b-none border-b-0",
        // Lo que está adentro de otra barra lleva un filo del color de la
        // tarjeta, para despegarse de la de afuera aunque sean del mismo tipo.
        carril > 0 && "shadow-[0_0_0_1.5px_var(--card)]",
      )}
      data-enter={entrando || undefined}
      data-leaving={saliendo || undefined}
      onAnimationEnd={(e) => {
        if (saliendo && e.target === e.currentTarget) onSalio(barra.key);
      }}
      style={{
        ...pintura(color),
        top: `calc(var(--fila) * ${fila} + ${arriba}px)`,
        height: `calc(var(--fila) * ${dias} - ${arriba + abajo}px)`,
        left: `${izquierda}px`,
        right: `${sangria(carril)}px`,
      }}
    >
      {Array.from({ length: dias }, (_, i) => {
        const tapado = !aLaVista.has(i);
        const ancho = tapado ? lugar?.get(i) : undefined;
        return (
          <span
            key={i}
            data-tapado={tapado || undefined}
            className="absolute inset-x-0 flex h-(--fila) items-center px-2.5 md:px-1.5"
            style={{
              top: `calc(var(--fila) * ${i} - ${corrimiento}px)`,
              // Termina donde empieza la de adentro: si el mes no llegó a
              // abrirse lo suficiente, se corta con "…" y no por debajo.
              ...(ancho !== undefined && { right: "auto", width: `${ancho}px` }),
            }}
          >
            <span
              // El padre mide el primero para saber cuánto abrir el mes al
              // pasar el mouse. En la compu, una línea por día; en el teléfono
              // la fila es más alta y entran dos.
              data-nombre={i === 0 ? key : undefined}
              className="min-w-0 flex-1 truncate max-md:line-clamp-2 max-md:whitespace-normal max-md:break-words"
            >
              {evento.title}
            </span>
          </span>
        );
      })}
    </div>
  );
}

/**
 * Las barras del mes, más las que se están yendo. Es la misma regla que
 * `PresenceList` -lo que sale de los datos se queda hasta terminar de irse-,
 * con la diferencia de que acá no hay altura que colapsar: cada barra está
 * puesta en su lugar con top y height.
 */
function useBarrasConSalida(barras: Barra[]) {
  const [previas, setPrevias] = useState(barras);
  const [entradas, setEntradas] = useState<Entry<Barra>[]>(() =>
    barras.map((b) => ({ key: b.key, item: b, leaving: false, entering: false })),
  );

  if (barras !== previas) {
    setPrevias(barras);
    setEntradas(merge(entradas, barras, (b) => b.key));
  }

  const quitar = (key: string) =>
    setEntradas((todas) => todas.filter((e) => !(e.key === key && e.leaving)));

  return [entradas, quitar] as const;
}
