"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { CaretLeftIcon, CaretRightIcon, PlusIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { SelectPill } from "@/components/ui/select-pill";
import { PresenceList, Reveal } from "@/components/hubby/presence";
import { cn } from "@/lib/utils";
import { NAVEGAR } from "@/lib/transition-names";
import type { CalendarCategory, CalendarEvent } from "@/lib/supabase/types";
import {
  addCategory,
  addEvent,
  deleteCategory,
  deleteEvent,
  updateCategory,
  updateEvent,
  type CategoryDraft,
  type Destino,
  type EventDraft,
} from "./actions";
import { columnas } from "./ancho";
import { EventSheet, type Vista } from "./event-sheet";
import { MESES, capitalizar, diasDelMes, fecha, partes, sumarDias } from "./fechas";
import { armarAnio, delDia, type Feriado } from "./grilla";
import { MonthColumn, tramoSeleccionado } from "./month-column";
import { Muestra } from "./muestra";
import { useEnsanchar } from "./use-ensanchar";

/**
 * Las fechas y las categorías van en un solo estado optimista: borrar una
 * categoría mueve o borra sus fechas, y las dos cosas se tienen que ver en el
 * mismo cuadro.
 */
type Estado = { eventos: CalendarEvent[]; categorias: CalendarCategory[] };

type Patch =
  | { tipo: "alta"; evento: CalendarEvent }
  | { tipo: "guardar"; id: string; draft: EventDraft }
  | { tipo: "borrar"; id: string }
  | { tipo: "alta-categoria"; categoria: CalendarCategory }
  | { tipo: "guardar-categoria"; id: string; draft: CategoryDraft }
  | { tipo: "borrar-categoria"; id: string; destino: Destino };

/** Los feriados nacionales los reclama una sola: marcar una suelta las demás. */
function reclamarFeriados(categorias: CalendarCategory[], id: string, reclama: boolean) {
  if (!reclama) return categorias;
  return categorias.map((c) =>
    c.id !== id && c.feriados_nacionales ? { ...c, feriados_nacionales: false } : c,
  );
}

function aplicar(estado: Estado, patch: Patch): Estado {
  const { eventos, categorias } = estado;
  switch (patch.tipo) {
    case "alta":
      return { ...estado, eventos: [...eventos, patch.evento] };
    case "guardar":
      return {
        ...estado,
        eventos: eventos.map((e) => (e.id === patch.id ? { ...e, ...patch.draft } : e)),
      };
    case "borrar":
      return { ...estado, eventos: eventos.filter((e) => e.id !== patch.id) };
    case "alta-categoria": {
      const { categoria } = patch;
      return {
        ...estado,
        categorias: [
          ...reclamarFeriados(categorias, categoria.id, categoria.feriados_nacionales),
          categoria,
        ],
      };
    }
    case "guardar-categoria":
      return {
        ...estado,
        categorias: reclamarFeriados(categorias, patch.id, patch.draft.feriados_nacionales).map(
          (c) => (c.id === patch.id ? { ...c, ...patch.draft } : c),
        ),
      };
    case "borrar-categoria": {
      const { id, destino } = patch;
      return {
        categorias: categorias.filter((c) => c.id !== id),
        eventos:
          destino.tipo === "mover"
            ? eventos.map((e) => (e.category_id === id ? { ...e, category_id: destino.a } : e))
            : destino.tipo === "borrar"
              ? eventos.filter((e) => e.category_id !== id)
              : eventos,
      };
    }
  }
}

const OPCIONES_MES = MESES.map((nombre, i) => ({ value: String(i), label: capitalizar(nombre) }));

/** El mismo día en otro mes, recortado si el mes no llega: 31 de marzo → 30 de abril. */
function mismoDiaEn(f: string, salto: number): string {
  const [y, m, d] = partes(f);
  const total = y * 12 + (m - 1) + salto;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fecha(ny, nm, Math.min(d, diasDelMes(ny, nm)));
}

export function Calendario({
  anio,
  hoy,
  eventos,
  categorias,
  feriados,
  feriadosOk,
  mesInicial,
}: {
  anio: number;
  /** Lo calcula el servidor en la zona de la app: el reloj del navegador no manda. */
  hoy: string;
  eventos: CalendarEvent[];
  categorias: CalendarCategory[];
  feriados: Feriado[];
  feriadosOk: boolean;
  /** 0 a 11: el mes que se ve primero en el teléfono. */
  mesInicial: number;
}) {
  // Memorizado: un objeto nuevo en cada render rearmaría el año entero.
  const base = useMemo(() => ({ eventos, categorias }), [eventos, categorias]);
  const [shown, addPatch] = useOptimistic(base, aplicar);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista | null>(null);

  const anioHoy = Number(hoy.slice(0, 4));
  const mesHoy = Number(hoy.slice(5, 7)) - 1;
  const primeroDe = (m: number) =>
    anio === anioHoy && m === mesHoy ? hoy : fecha(anio, m + 1, 1);

  // El mes que se ve en el teléfono y hacia dónde se avanzó, para que el que
  // entra llegue desde ese lado.
  const [mes, setMesSolo] = useState(mesInicial);
  const [dir, setDir] = useState<"prev" | "next">("next");
  // El único día que recibe el Tab: con 365 botones, el resto se recorre con
  // las flechas, como en una planilla.
  const [foco, setFoco] = useState(() => primeroDe(mesInicial));

  function irAMes(m: number) {
    if (m === mes) return;
    setDir(m > mes ? "next" : "prev");
    setMesSolo(m);
    setFoco(primeroDe(m));
  }

  const meses = useMemo(
    () => armarAnio({ anio, eventos: shown.eventos, categorias: shown.categorias, feriados, hoy }),
    [anio, shown, feriados, hoy],
  );

  const run = (patch: Patch, action: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      setError(null);
      addPatch(patch);
      const res = await action();
      if (res?.error) setError(res.error);
    });

  const eventosDelDia = useCallback((f: string) => delDia(f, shown.eventos), [shown.eventos]);
  const feriadosDelDia = (f: string) => {
    const [, m, d] = partes(f);
    if (!f.startsWith(`${anio}-`)) return [];
    return (meses[m - 1]?.dias[d - 1]?.marcas ?? []).map((x) => `${x.rotulo}: ${x.titulo}`);
  };

  // Estable aunque cambien los eventos: las columnas y las filas están
  // memorizadas, y una función nueva en cada guardado las volvería a pintar a
  // todas. Lee los eventos de una ref, que en un handler siempre está al día.
  const eventosActuales = useRef(shown.eventos);
  useEffect(() => {
    eventosActuales.current = shown.eventos;
  });
  const abrirDia = useCallback((f: string) => {
    setFoco(f);
    // Un día vacío va directo a anotar: mostrarle una lista vacía con un botón
    // sería un toque de más para lo que se vino a hacer.
    setVista(
      delDia(f, eventosActuales.current).length > 0
        ? { tipo: "dia", fecha: f }
        : { tipo: "nuevo", desde: f, hasta: f },
    );
  }, []);

  // --- Marcar un rango arrastrando, como en la planilla -------------------
  // Solo con mouse: en el teléfono arrastrar es scrollear.
  const [rango, setRango] = useState<{ ancla: string; hasta: string } | null>(null);
  const arrastrando = useRef(false);
  const empezarRango = useCallback((f: string, e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    arrastrando.current = true;
    setRango({ ancla: f, hasta: f });
  }, []);
  const extenderRango = useCallback((f: string) => {
    if (arrastrando.current) setRango((r) => (r ? { ...r, hasta: f } : r));
  }, []);

  // --- El mes que se abre para leer lo cortado y lo tapado -------------
  const { ancho, entrar, salir } = useEnsanchar(arrastrando);

  const seleccion = rango
    ? rango.ancla <= rango.hasta
      ? { desde: rango.ancla, hasta: rango.hasta }
      : { desde: rango.hasta, hasta: rango.ancla }
    : null;

  // El último rango, para soltar con el que se ve y no con el de la vez que
  // se suscribió el listener.
  const ultimoRango = useRef(seleccion);
  useEffect(() => {
    ultimoRango.current = seleccion;
  });

  const marcando = rango !== null;
  useEffect(() => {
    if (!marcando) return;
    const soltar = () => {
      arrastrando.current = false;
      setRango(null);
      const s = ultimoRango.current;
      // Un rango de un solo día es un clic, y de eso se encarga el botón.
      if (s && s.desde !== s.hasta) {
        setVista({ tipo: "nuevo", desde: s.desde, hasta: s.hasta });
      }
    };
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
    return () => {
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
    };
  }, [marcando]);

  // --- Teclado: flechas como en una planilla ------------------------------
  function teclado(e: React.KeyboardEvent) {
    const actual = (e.target as HTMLElement).dataset?.fecha;
    if (!actual) return;
    const destino =
      e.key === "ArrowDown"
        ? sumarDias(actual, 1)
        : e.key === "ArrowUp"
          ? sumarDias(actual, -1)
          : e.key === "ArrowRight"
            ? mismoDiaEn(actual, 1)
            : e.key === "ArrowLeft"
              ? mismoDiaEn(actual, -1)
              : null;
    if (!destino) return;
    e.preventDefault();
    if (!destino.startsWith(`${anio}-`)) return;

    const m = partes(destino)[1] - 1;
    if (m !== mes) {
      setDir(m > mes ? "next" : "prev");
      setMesSolo(m);
    }
    setFoco(destino);
    // El botón puede estar en un mes que recién se hace visible: se enfoca
    // después de pintar.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-fecha="${destino}"]`)?.focus(),
    );
  }

  // --- Deslizar de costado cambia de mes en el teléfono -------------------
  const toque = useRef<{ x: number; y: number } | null>(null);

  const mesAnterior = mes > 0 ? () => irAMes(mes - 1) : null;
  const mesSiguiente = mes < 11 ? () => irAMes(mes + 1) : null;

  const enHoy = anio === anioHoy && mes === mesHoy;

  return (
    <div className="flex flex-col gap-4">
      {/* --- Barra de herramientas ------------------------------------- */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {/* Teléfono: un mes por vez. En las puntas, el botón cruza al año
              de al lado. */}
          <div className="flex min-w-0 items-center gap-1.5 md:hidden">
            <Paso
              direccion="prev"
              label="Mes anterior"
              onClick={mesAnterior ?? undefined}
              href={mesAnterior ? undefined : `/calendario?year=${anio - 1}&month=12`}
            />
            <SelectPill
              label="Mes"
              display={`${capitalizar(MESES[mes])} ${anio}`}
              value={String(mes)}
              options={OPCIONES_MES}
              onChange={(v) => irAMes(Number(v))}
              className="min-w-0"
            />
            <Paso
              direccion="next"
              label="Mes siguiente"
              onClick={mesSiguiente ?? undefined}
              href={mesSiguiente ? undefined : `/calendario?year=${anio + 1}&month=1`}
            />
          </div>

          {/* Escritorio: el año entero, como la planilla. */}
          <div className="hidden items-center gap-1.5 md:flex">
            <Paso direccion="prev" label={`Ver ${anio - 1}`} href={`/calendario?year=${anio - 1}`} />
            <span className="cifra text-title2 px-1.5">{anio}</span>
            <Paso direccion="next" label={`Ver ${anio + 1}`} href={`/calendario?year=${anio + 1}`} />
          </div>

          {/* "Hoy" vuelve al mes de hoy; en otro año, al año de hoy. Se va
              con una transición en vez de desaparecer. */}
          {anio !== anioHoy ? (
            <Button asChild variant="quiet" size="sm">
              <Link href="/calendario" transitionTypes={NAVEGAR}>
                Hoy
              </Link>
            </Button>
          ) : (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => irAMes(mesHoy)}
              tabIndex={enHoy ? -1 : undefined}
              aria-hidden={enHoy || undefined}
              className={cn(
                "transition-[opacity,scale] duration-300 md:hidden",
                enHoy && "pointer-events-none scale-90 opacity-0",
              )}
            >
              Hoy
            </Button>
          )}
        </div>

        <Button
          onClick={() => setVista({ tipo: "nuevo", desde: foco, hasta: foco })}
          className="max-sm:px-3.5"
        >
          <PlusIcon size={18} />
          <span className="max-sm:sr-only">Agregar</span>
        </Button>
      </div>

      <Leyenda categorias={shown.categorias} onEditar={() => setVista({ tipo: "categorias" })} />

      <Reveal when={error} className="[--presence-gap:1rem]">
        {(mensaje) => (
          <p role="alert" className="text-footnote text-danger px-1">
            {mensaje}
          </p>
        )}
      </Reveal>

      {(!feriadosOk || feriados.length === 0) && (
        <p className="text-footnote text-ink-soft bg-sand rounded-lg px-4 py-3">
          {feriadosOk
            ? `Todavía no se publicaron los feriados nacionales de ${anio}. Los que cargues vos se ven igual.`
            : "No se pudieron traer los feriados nacionales. Los que cargaste vos se ven igual."}
        </p>
      )}

      {/* --- La planilla ------------------------------------------------- */}
      {/* En dos semestres. Con 6 + 6 cada uno es su propia grilla, así el mes
          que se ensancha mueve solo su fila; con los doce en fila los
          semestres desaparecen (`contents`) y la grilla es esta. Las columnas
          son siempre fr, para que ensanchar sea una transición. */}
      <div
        data-dir={dir}
        onKeyDown={teclado}
        onTouchStart={(e) => {
          const t = e.touches[0];
          toque.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const inicio = toque.current;
          toque.current = null;
          if (!inicio) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - inicio.x;
          const dy = t.clientY - inicio.y;
          // Un gesto claramente de costado: el vertical es para scrollear.
          if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          if (dx < 0) mesSiguiente?.();
          else mesAnterior?.();
        }}
        style={{ "--cols-anio": columnas(0, 12, ancho) } as React.CSSProperties}
        className={cn(
          "flex flex-col gap-2 select-none",
          "min-[87.5rem]:grid min-[87.5rem]:grid-cols-(--cols-anio) min-[87.5rem]:items-start",
          "transition-[grid-template-columns] duration-(--t-panel) ease-out",
          // Las medidas de la columna: tocable en el teléfono, densa como la
          // planilla en la compu.
          "[--fila:2.75rem] [--letra:1.5rem] [--lh:1.125rem] [--num:2.75rem]",
          "md:[--fila:1.375rem] md:[--letra:0.875rem] md:[--lh:0.875rem] md:[--num:1.5rem]",
        )}
      >
        {[0, 6].map((desde) => (
          <div
            key={desde}
            style={{ "--cols-mitad": columnas(desde, 6, ancho) } as React.CSSProperties}
            className={cn(
              "contents md:grid md:grid-cols-(--cols-mitad) md:items-start md:gap-2 min-[87.5rem]:contents",
              "transition-[grid-template-columns] duration-(--t-panel) ease-out",
            )}
          >
            {meses.slice(desde, desde + 6).map((m) => (
              <MonthColumn
                key={m.mes}
                mes={m}
                activo={m.mes === mes}
                actual={anio === anioHoy && m.mes === mesHoy}
                foco={foco.slice(5, 7) === m.dias[0].fecha.slice(5, 7) ? foco : null}
                tramo={tramoSeleccionado(m, seleccion)}
                abierto={ancho?.mes === m.mes ? ancho.izquierdas : null}
                onDia={abrirDia}
                onPointerDownDia={empezarRango}
                onPointerEnterDia={extenderRango}
                onEntrar={entrar}
                onSalir={salir}
              />
            ))}
          </div>
        ))}
      </div>

      <p className="text-footnote text-ink-faint px-1">
        <span className="md:hidden">Tocá un día para anotar algo. Deslizá de costado para cambiar de mes.</span>
        <span className="hidden md:inline">
          Hacé clic en un día para anotar algo, o arrastrá sobre varios para marcar un rango.
        </span>
      </p>

      <EventSheet
        vista={vista}
        anio={anio}
        error={error}
        categorias={shown.categorias}
        eventosDelDia={eventosDelDia}
        feriadosDelDia={feriadosDelDia}
        onVista={setVista}
        onClose={() => setVista(null)}
        onCreate={(draft) => {
          // El id nace acá para que la barra optimista y la fila guardada
          // sean la misma y no salga una para entrar la otra.
          const id = crypto.randomUUID();
          const ahora = new Date().toISOString();
          run(
            {
              tipo: "alta",
              evento: { id, user_id: "", created_at: ahora, updated_at: ahora, ...draft },
            },
            () => addEvent(id, draft),
          );
        }}
        onSave={(id, draft) => run({ tipo: "guardar", id, draft }, () => updateEvent(id, draft))}
        onDelete={(id) => run({ tipo: "borrar", id }, () => deleteEvent(id))}
        onCreateCategory={(draft) => {
          const id = crypto.randomUUID();
          const ahora = new Date().toISOString();
          // Al final de la lista.
          const position = Math.max(-1, ...shown.categorias.map((c) => c.position)) + 1;
          run(
            {
              tipo: "alta-categoria",
              categoria: { id, user_id: "", created_at: ahora, updated_at: ahora, position, ...draft },
            },
            () => addCategory(id, draft, position),
          );
        }}
        onSaveCategory={(id, draft) =>
          run({ tipo: "guardar-categoria", id, draft }, () => updateCategory(id, draft))
        }
        onDeleteCategory={(id, destino) =>
          run({ tipo: "borrar-categoria", id, destino }, () => deleteCategory(id, destino))
        }
      />
    </div>
  );
}

/**
 * Las flechas de la barra. Un link cuando cambia de año -es otra página, con
 * su transición- y un botón cuando solo cambia el mes que se ve.
 */
function Paso({
  direccion,
  label,
  onClick,
  href,
}: {
  direccion: "prev" | "next";
  label: string;
  onClick?: () => void;
  href?: string;
}) {
  const icono =
    direccion === "prev" ? <CaretLeftIcon size={18} /> : <CaretRightIcon size={18} />;
  const clases = cn(
    "bg-sand text-ink hover:bg-sand-deep grid size-10 shrink-0 place-items-center rounded-full",
    "transition-[background-color,scale] duration-200 ease-out active:scale-95",
  );

  if (href) {
    return (
      <Link href={href} transitionTypes={NAVEGAR} aria-label={label} className={clases}>
        {icono}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={label} className={clases}>
      {icono}
    </button>
  );
}

/**
 * La leyenda de la planilla: las categorías, con las mismas piezas que la
 * grilla, y el gris, que no es una categoría: es lo que se pinta solo en los
 * fines de semana, los feriados y lo que no se trabaja. Desde acá se editan.
 */
function Leyenda({
  categorias,
  onEditar,
}: {
  categorias: CalendarCategory[];
  onEditar: () => void;
}) {
  return (
    <div className="text-footnote text-ink-soft flex flex-wrap items-center gap-x-4 gap-y-2 px-1">
      <PresenceList items={categorias} getKey={(c) => c.id}>
        {(c) => (
          <span className="flex items-center gap-2">
            <Muestra categoria={c} conNumero className="h-3.5 w-5" />
            {c.name}
          </span>
        )}
      </PresenceList>
      <span className="flex items-center gap-2">
        <span aria-hidden className="bg-sand border-line block h-3.5 w-5 rounded-[4px] border" />
        No se trabaja
      </span>
      <Button variant="quiet" size="sm" onClick={onEditar} className="-ml-2">
        Editar categorías
      </Button>
    </div>
  );
}
