"use client";

import { useState } from "react";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Field, Sheet, SheetActions } from "@/components/ui/sheet";
import { ListGroup, ListRow } from "@/components/hubby/list";
import type { CalendarCategory, CalendarEvent } from "@/lib/supabase/types";
import type { CategoryDraft, Destino, EventDraft } from "./actions";
import { CategoriaForm, CategoriasVista, Opcion } from "./category-sheet";
import { SIN_CATEGORIA, describirCategoria } from "./categorias";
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
import { categoriaDe } from "./grilla";
import { Muestra } from "./muestra";

/**
 * Qué muestra la hoja. Es una sola hoja que cambia de contenido, y no una hoja
 * por cosa: pasar del día a editar uno de sus planes no cierra una y abre otra
 * con su fondo parpadeando en el medio.
 */
export type Vista =
  | { tipo: "dia"; fecha: string }
  | { tipo: "nuevo"; desde: string; hasta: string; volver?: string }
  | { tipo: "editar"; evento: CalendarEvent; volver?: string }
  | { tipo: "categorias" }
  /** `categoria` null es una nueva. */
  | { tipo: "categoria"; categoria: CalendarCategory | null };

export function EventSheet({
  vista,
  anio,
  error,
  categorias,
  eventosDelDia,
  feriadosDelDia,
  onVista,
  onClose,
  onCreate,
  onSave,
  onDelete,
  onCreateCategory,
  onSaveCategory,
  onDeleteCategory,
}: {
  vista: Vista | null;
  anio: number;
  /**
   * El último error de guardado. La pantalla también lo muestra, pero detrás
   * de la hoja: el editor de categorías se queda abierto después de guardar.
   */
  error: string | null;
  categorias: CalendarCategory[];
  eventosDelDia: (fecha: string) => CalendarEvent[];
  /** "Feriado: Navidad", "Cumpleaños: Mamá": lo que va en el número del día. */
  feriadosDelDia: (fecha: string) => string[];
  onVista: (vista: Vista) => void;
  onClose: () => void;
  onCreate: (draft: EventDraft) => void;
  onSave: (id: string, draft: EventDraft) => void;
  onDelete: (id: string) => void;
  onCreateCategory: (draft: CategoryDraft) => void;
  onSaveCategory: (id: string, draft: CategoryDraft) => void;
  onDeleteCategory: (id: string, destino: Destino) => void;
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
  } else if (v?.tipo === "categorias") {
    titulo = "Categorías";
    descripcion = "Qué es cada fecha y cómo se ve en la planilla.";
  } else if (v?.tipo === "categoria") {
    titulo = v.categoria ? "Editar categoría" : "Nueva categoría";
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
          {v.tipo === "categorias" ? (
            <CategoriasVista
              error={error}
              categorias={categorias}
              onEditar={(categoria) => onVista({ tipo: "categoria", categoria })}
              onAgregar={() => onVista({ tipo: "categoria", categoria: null })}
            />
          ) : v.tipo === "categoria" ? (
            <CategoriaForm
              categoria={v.categoria}
              categorias={categorias}
              onCancel={() => onVista({ tipo: "categorias" })}
              onSave={(draft) => {
                if (v.categoria) onSaveCategory(v.categoria.id, draft);
                else onCreateCategory(draft);
                onVista({ tipo: "categorias" });
              }}
              onDelete={
                v.categoria
                  ? (destino) => {
                      onDeleteCategory(v.categoria!.id, destino);
                      onVista({ tipo: "categorias" });
                    }
                  : undefined
              }
            />
          ) : v.tipo === "dia" ? (
            <DiaVista
              anio={anio}
              categorias={categorias}
              eventos={eventosDelDia(v.fecha)}
              onEditar={(evento) => onVista({ tipo: "editar", evento, volver: v.fecha })}
              onAgregar={() =>
                onVista({ tipo: "nuevo", desde: v.fecha, hasta: v.fecha, volver: v.fecha })
              }
            />
          ) : (
            <Formulario
              categorias={categorias}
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

function claveDe(v: Vista): string {
  switch (v.tipo) {
    case "dia":
      return `dia-${v.fecha}`;
    case "editar":
      return `editar-${v.evento.id}`;
    case "nuevo":
      return `nuevo-${v.desde}-${v.hasta}`;
    case "categorias":
      return "categorias";
    case "categoria":
      return `categoria-${v.categoria?.id ?? "nueva"}`;
  }
}

/** "Feriado: Navidad" o "Fin de semana". Nada si es un día común. */
function describirDia(fecha: string, marcas: string[]): string | undefined {
  if (marcas.length > 0) return marcas.join(" · ");
  const dow = diaSemana(fecha);
  if (dow === 0 || dow === 6) return "Fin de semana";
  return undefined;
}

function DiaVista({
  anio,
  categorias,
  eventos,
  onEditar,
  onAgregar,
}: {
  anio: number;
  categorias: CalendarCategory[];
  eventos: CalendarEvent[];
  onEditar: (evento: CalendarEvent) => void;
  onAgregar: () => void;
}) {
  const categoria = categoriaDe(categorias);
  return (
    <div className="flex flex-col gap-4 pt-2">
      <ListGroup>
        {eventos.map((e, i) => {
          const c = categoria(e);
          return (
            <ListRow
              key={e.id}
              asButton
              interactive
              last={i === eventos.length - 1}
              onClick={() => onEditar(e)}
              leading={<Muestra categoria={c} />}
              label={<span className="font-semibold">{e.title}</span>}
              detail={
                e.starts_on === e.ends_on
                  ? c.name
                  : `${c.name} · ${describirRango(e.starts_on, e.ends_on, anio)} · ${duracion(e.starts_on, e.ends_on)}`
              }
            />
          );
        })}
      </ListGroup>
      <Button variant="soft" onClick={onAgregar} className="self-center">
        <PlusIcon size={18} />
        Agregar otra fecha
      </Button>
    </div>
  );
}

function Formulario({
  categorias,
  evento,
  desdeInicial,
  hastaInicial,
  onCancel,
  onSave,
  onDelete,
}: {
  categorias: CalendarCategory[];
  evento: CalendarEvent | null;
  desdeInicial: string;
  hastaInicial: string;
  onCancel: () => void;
  onSave: (draft: EventDraft) => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(evento?.title ?? "");
  // Una fecha nueva arranca en la primera categoría: la de arriba de la lista.
  const [categoriaId, setCategoriaId] = useState(evento?.category_id ?? categorias[0]?.id ?? "");
  const [desde, setDesde] = useState(desdeInicial);
  const [hasta, setHasta] = useState(hastaInicial);
  const [confirmando, setConfirmando] = useState(false);

  const limpio = title.trim();
  const fechasValidas = esFechaValida(desde) && esFechaValida(hasta);
  const rangoValido = fechasValidas && hasta >= desde && diasEntre(desde, hasta) <= 366;
  // La categoría puede haberse borrado mientras el formulario estaba abierto.
  const categoria = categorias.find((c) => c.id === categoriaId);
  const puedeGuardar = Boolean(limpio) && rangoValido && categoria !== undefined;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!puedeGuardar) return;
        onSave({ title: limpio, category_id: categoriaId, starts_on: desde, ends_on: hasta });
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
            placeholder="Bariloche"
            autoComplete="off"
            className="field"
          />
        </Field>

        <Field label="Categoría">
          <div role="radiogroup" aria-label="Categoría" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {categorias.map((c) => (
              <Opcion
                key={c.id}
                name="categoria-fecha"
                elegido={c.id === categoriaId}
                onElegir={() => setCategoriaId(c.id)}
              >
                <Muestra categoria={c} />
                <span className="min-w-0 truncate">{c.name}</span>
              </Opcion>
            ))}
          </div>
          {/* Con `key`: la explicación nueva entra, no aparece de golpe. Dice
              lo que la muestra no: si el día pasa a no laborable. */}
          <p key={categoriaId} className="text-footnote text-ink-soft pt-1 animate-[fade_0.3s_var(--ease-out-kit)_both]">
            {describirCategoria(categoria ?? SIN_CATEGORIA)}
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
