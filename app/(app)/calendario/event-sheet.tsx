"use client";

import { useState } from "react";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Field, Sheet, SheetActions } from "@/components/ui/sheet";
import { ListGroup, ListRow } from "@/components/hubby/list";
import { cn } from "@/lib/utils";
import type { CalendarEvent, EventKind } from "@/lib/supabase/types";
import type { EventDraft } from "./actions";
import {
  capitalizar,
  describirRango,
  diaSemana,
  diasEntre,
  duracion,
  esFechaValida,
  fechaLarga,
  sumarDias,
} from "./fechas";
import { ESTILO, ETIQUETA, TIPOS } from "./tipos";

/**
 * Qué muestra la hoja. Es una sola hoja que cambia de contenido, y no una hoja
 * por cosa: pasar del día a editar uno de sus planes no cierra una y abre otra
 * con su fondo parpadeando en el medio.
 */
export type Vista =
  | { tipo: "dia"; fecha: string }
  | { tipo: "nuevo"; desde: string; hasta: string; volver?: string }
  | { tipo: "editar"; evento: CalendarEvent; volver?: string };

export function EventSheet({
  vista,
  anio,
  eventosDelDia,
  feriadosDelDia,
  onVista,
  onClose,
  onCreate,
  onSave,
  onDelete,
}: {
  vista: Vista | null;
  anio: number;
  eventosDelDia: (fecha: string) => CalendarEvent[];
  feriadosDelDia: (fecha: string) => string[];
  onVista: (vista: Vista) => void;
  onClose: () => void;
  onCreate: (draft: EventDraft) => void;
  onSave: (id: string, draft: EventDraft) => void;
  onDelete: (id: string) => void;
}) {
  // La hoja se queda con lo último que mostró mientras se cierra: así se va
  // con su contenido en vez de vaciarse antes de terminar de bajar.
  const [ultima, setUltima] = useState(vista);
  if (vista && vista !== ultima) setUltima(vista);
  const v = vista ?? ultima;

  const volverODejar = (fecha?: string) =>
    fecha && eventosDelDia(fecha).length > 0 ? onVista({ tipo: "dia", fecha }) : onClose();

  let titulo = "Nueva fecha";
  let descripcion: string | undefined;
  if (v?.tipo === "dia") {
    titulo = capitalizar(fechaLarga(v.fecha, anio));
    descripcion = describirDia(v.fecha, feriadosDelDia(v.fecha));
  } else if (v?.tipo === "editar") {
    titulo = "Editar fecha";
  } else if (v?.tipo === "nuevo") {
    // Al crear desde un día, lo que ya es ese día -un feriado- se cuenta arriba:
    // es justo lo que se mira antes de anotar algo.
    descripcion =
      v.desde === v.hasta
        ? [capitalizar(fechaLarga(v.desde, anio)), describirDia(v.desde, feriadosDelDia(v.desde))]
            .filter(Boolean)
            .join(" · ")
        : undefined;
  }

  return (
    <Sheet open={vista !== null} onOpenChange={(open) => !open && onClose()} title={titulo} description={descripcion}>
      {v && (
        // Con `key` por vista: al pasar del día al editor el contenido entra
        // en vez de cambiar de golpe.
        <div key={claveDe(v)} className="animate-[fade_0.3s_var(--ease-out-kit)_both]">
          {v.tipo === "dia" ? (
            <DiaVista
              anio={anio}
              eventos={eventosDelDia(v.fecha)}
              onEditar={(evento) => onVista({ tipo: "editar", evento, volver: v.fecha })}
              onAgregar={() =>
                onVista({ tipo: "nuevo", desde: v.fecha, hasta: v.fecha, volver: v.fecha })
              }
            />
          ) : (
            <Formulario
              evento={v.tipo === "editar" ? v.evento : null}
              desdeInicial={v.tipo === "editar" ? v.evento.starts_on : v.desde}
              hastaInicial={v.tipo === "editar" ? v.evento.ends_on : v.hasta}
              onCancel={() => volverODejar(v.volver)}
              onSave={(draft) => {
                if (v.tipo === "editar") onSave(v.evento.id, draft);
                else onCreate(draft);
                onClose();
              }}
              onDelete={
                v.tipo === "editar"
                  ? () => {
                      onDelete(v.evento.id);
                      onClose();
                    }
                  : undefined
              }
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

const claveDe = (v: Vista) =>
  v.tipo === "dia" ? `dia-${v.fecha}` : v.tipo === "editar" ? `editar-${v.evento.id}` : `nuevo-${v.desde}-${v.hasta}`;

/** "Feriado: Navidad" o "Fin de semana". Nada si es un día común. */
function describirDia(fecha: string, feriados: string[]): string | undefined {
  if (feriados.length > 0) return `Feriado: ${feriados.join(" · ")}`;
  const dow = diaSemana(fecha);
  if (dow === 0 || dow === 6) return "Fin de semana";
  return undefined;
}

function DiaVista({
  anio,
  eventos,
  onEditar,
  onAgregar,
}: {
  anio: number;
  eventos: CalendarEvent[];
  onEditar: (evento: CalendarEvent) => void;
  onAgregar: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 pt-2">
      <ListGroup>
        {eventos.map((e, i) => (
          <ListRow
            key={e.id}
            asButton
            interactive
            last={i === eventos.length - 1}
            onClick={() => onEditar(e)}
            leading={<Muestra kind={e.kind} />}
            label={<span className="font-semibold">{e.title}</span>}
            detail={
              e.starts_on === e.ends_on
                ? ETIQUETA[e.kind]
                : `${ETIQUETA[e.kind]} · ${describirRango(e.starts_on, e.ends_on, anio)} · ${duracion(e.starts_on, e.ends_on)}`
            }
          />
        ))}
      </ListGroup>
      <Button variant="soft" onClick={onAgregar} className="self-center">
        <PlusIcon size={18} />
        Agregar otra fecha
      </Button>
    </div>
  );
}

/** La muestra de un tipo: la misma pieza que la barra, en chico. */
export function Muestra({ kind, className }: { kind: EventKind; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block h-5 w-3 shrink-0 rounded-[4px] border transition-colors duration-300",
        ESTILO[kind],
        className,
      )}
    />
  );
}

function Formulario({
  evento,
  desdeInicial,
  hastaInicial,
  onCancel,
  onSave,
  onDelete,
}: {
  evento: CalendarEvent | null;
  desdeInicial: string;
  hastaInicial: string;
  onCancel: () => void;
  onSave: (draft: EventDraft) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(evento?.title ?? "");
  const [kind, setKind] = useState<EventKind>(evento?.kind ?? "confirmado");
  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);
  const [confirmando, setConfirmando] = useState(false);

  const limpio = title.trim();
  const fechasValidas = esFechaValida(desde) && esFechaValida(hasta);
  const rangoValido = fechasValidas && hasta >= desde && diasEntre(desde, hasta) <= 366;
  const puedeGuardar = Boolean(limpio) && rangoValido;
  const tipo = TIPOS.find((t) => t.value === kind) ?? TIPOS[0];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!puedeGuardar) return;
        onSave({ title: limpio, kind, starts_on: desde, ends_on: hasta });
      }}
      className="pt-2"
    >
      <div className="flex flex-col gap-5">
        <Field label="Qué es" htmlFor="fecha-titulo">
          <input
            id="fecha-titulo"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            // data-autofocus lo usa la hoja al abrirse; autoFocus, cuando el
            // formulario aparece adentro de una hoja ya abierta, desde el día.
            data-autofocus
            autoFocus
            placeholder={tipo.ejemplo}
            autoComplete="off"
            className="field"
          />
        </Field>

        <Field label="Tipo">
          <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TIPOS.map((t) => {
              const elegido = t.value === kind;
              return (
                <label
                  key={t.value}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 select-none",
                    "text-footnote font-semibold",
                    "transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out active:scale-[0.98]",
                    "has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2",
                    elegido
                      ? "border-accent bg-accent-wash/50 text-ink shadow-[inset_0_0_0_1px_var(--accent)]"
                      : "border-line text-ink-soft hover:border-line-strong hover:text-ink",
                  )}
                >
                  <input
                    type="radio"
                    name="tipo-fecha"
                    value={t.value}
                    checked={elegido}
                    onChange={() => setKind(t.value)}
                    className="sr-only"
                  />
                  <Muestra kind={t.value} />
                  {t.label}
                </label>
              );
            })}
          </div>
          {/* Con `key`: la explicación nueva entra, no aparece de golpe. */}
          <p key={kind} className="text-footnote text-ink-soft pt-1 animate-[fade_0.3s_var(--ease-out-kit)_both]">
            {tipo.ayuda}
          </p>
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Desde" htmlFor="fecha-desde">
            <input
              id="fecha-desde"
              type="date"
              value={desde}
              required
              onChange={(e) => {
                const nuevo = e.target.value;
                // Mover el comienzo arrastra el final y conserva la duración,
                // como en cualquier calendario: correr un viaje de 6 días una
                // semana no debería obligar a tocar las dos fechas.
                if (esFechaValida(nuevo) && esFechaValida(desde) && esFechaValida(hasta)) {
                  setHasta(sumarDias(hasta, diasEntre(desde, nuevo)));
                }
                setDesde(nuevo);
              }}
              className="field cifra"
            />
          </Field>
          <Field label="Hasta" htmlFor="fecha-hasta">
            <input
              id="fecha-hasta"
              type="date"
              value={hasta}
              min={desde}
              required
              aria-invalid={(fechasValidas && hasta < desde) || undefined}
              onChange={(e) => setHasta(e.target.value)}
              className="field cifra"
            />
          </Field>
        </div>

        <p className="text-footnote text-ink-soft -mt-2" aria-live="polite">
          {!fechasValidas
            ? "Completá las dos fechas."
            : hasta < desde
              ? "Termina antes de empezar."
              : !rangoValido
                ? "Dura más de un año: revisá las fechas."
                : `${duracion(desde, hasta)} · ${describirRango(desde, hasta)}`}
        </p>

        {onDelete &&
          (confirmando ? (
            <div
              role="alert"
              className="bg-danger-wash flex flex-col gap-3 rounded-lg p-4 animate-[rise_0.3s_var(--ease-out-kit)_both]"
            >
              <p className="text-footnote text-ink">
                Se borra “{evento?.title}” del calendario. No se puede deshacer.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="quiet" onClick={() => setConfirmando(false)}>
                  No, dejarla
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={onDelete}
                  className="bg-danger text-paper hover:bg-danger hover:brightness-95"
                >
                  <TrashIcon size={16} />
                  Sí, borrar
                </Button>
              </div>
            </div>
          ) : (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setConfirmando(true)}
              className="-ml-3 self-start"
            >
              Borrar fecha
            </Button>
          ))}
      </div>

      <SheetActions>
        <Button type="button" variant="soft" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!puedeGuardar}>
          Guardar
        </Button>
      </SheetActions>
    </form>
  );
}
