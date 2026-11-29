"use client";

import { useState } from "react";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, SheetActions } from "@/components/ui/sheet";
import { SelectPill } from "@/components/ui/select-pill";
import { ListGroup, ListRow } from "@/components/hubby/list";
import { PresenceList, Reveal } from "@/components/hubby/presence";
import { cn } from "@/lib/utils";
import type { CalendarCategory, CategoryStyle } from "@/lib/supabase/types";
import { contarFechas, type CategoryDraft, type Destino } from "./actions";
import {
  ESTILOS,
  MAX_NOMBRE,
  PALETA,
  describirCategoria,
  esDePaleta,
  pintura,
} from "./categorias";
import { Muestra } from "./muestra";

/** La lista de categorías: cada una abre su editor. */
export function CategoriasVista({
  error,
  categorias,
  onEditar,
  onAgregar,
}: {
  error: string | null;
  categorias: CalendarCategory[];
  onEditar: (categoria: CalendarCategory) => void;
  onAgregar: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 pt-2">
      <Reveal when={error} className="[--presence-gap:1rem]">
        {(mensaje) => (
          <p role="alert" className="text-footnote text-danger px-1">
            {mensaje}
          </p>
        )}
      </Reveal>
      <ListGroup footer="Los fines de semana se ven en gris siempre. Las categorías que no se trabajan suman sus días a ese gris.">
        <PresenceList items={categorias} getKey={(c) => c.id}>
          {(c, { last }) => (
            <ListRow
              asButton
              interactive
              last={last}
              onClick={() => onEditar(c)}
              leading={<Muestra categoria={c} />}
              label={<span className="font-semibold">{c.name}</span>}
              detail={describirCategoria(c)}
            />
          )}
        </PresenceList>
      </ListGroup>
      <Button variant="soft" onClick={onAgregar} className="self-center">
        <PlusIcon size={18} />
        Nueva categoría
      </Button>
    </div>
  );
}

/** El color de una categoría nueva: el primero de la paleta que nadie usa. */
function colorLibre(categorias: readonly CalendarCategory[]): string {
  const usados = new Set(categorias.map((c) => c.color));
  return PALETA.find((p) => !usados.has(p.value))?.value ?? PALETA[1].value;
}

export function CategoriaForm({
  categoria,
  categorias,
  onCancel,
  onSave,
  onDelete,
}: {
  /** null para una nueva. */
  categoria: CalendarCategory | null;
  categorias: CalendarCategory[];
  onCancel: () => void;
  onSave: (draft: CategoryDraft) => void;
  onDelete?: (destino: Destino) => void;
}) {
  const [nombre, setNombre] = useState(categoria?.name ?? "");
  const [color, setColor] = useState(() => categoria?.color ?? colorLibre(categorias));
  const [estilo, setEstilo] = useState<CategoryStyle>(categoria?.style ?? "solido");
  const [noLaborable, setNoLaborable] = useState(categoria?.no_laborable ?? false);
  const [feriados, setFeriados] = useState(categoria?.feriados_nacionales ?? false);

  // El último color propio que se eligió, para que volver a "otro" después de
  // probar uno de la paleta no lo pierda.
  const [propio, setPropio] = useState(() =>
    categoria && !esDePaleta(categoria.color) ? categoria.color : "#d4a017",
  );

  const limpio = nombre.trim().replace(/\s+/g, " ");
  const repetido = categorias.some(
    (c) => c.id !== categoria?.id && c.name.trim().toLowerCase() === limpio.toLowerCase(),
  );
  const puedeGuardar = Boolean(limpio) && limpio.length <= MAX_NOMBRE && !repetido;

  // Quién tiene hoy los feriados nacionales, si no es esta.
  const duenaFeriados = categorias.find((c) => c.feriados_nacionales && c.id !== categoria?.id);
  const estiloElegido = ESTILOS.find((e) => e.value === estilo) ?? ESTILOS[0];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!puedeGuardar) return;
        onSave({
          name: limpio,
          color,
          style: estilo,
          no_laborable: noLaborable,
          feriados_nacionales: feriados,
        });
      }}
      className="pt-2"
    >
      <div className="flex flex-col gap-5">
        <Field label="Nombre" htmlFor="categoria-nombre">
          <input
            id="categoria-nombre"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            maxLength={MAX_NOMBRE}
            data-autofocus
            autoFocus
            placeholder="Cumpleaños"
            autoComplete="off"
            aria-invalid={repetido || undefined}
            className="field"
          />
          <Reveal when={repetido && "Ya hay una categoría con ese nombre."} className="[--presence-gap:0.25rem]">
            {(mensaje) => (
              <p role="alert" className="text-footnote text-danger pt-1">
                {mensaje}
              </p>
            )}
          </Reveal>
        </Field>

        <VistaPrevia nombre={limpio || "Cumpleaños"} color={color} estilo={estilo} />

        <Field label="Color">
          <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2.5 pt-1">
            {PALETA.map((p) => (
              <label
                key={p.value}
                title={p.label}
                className={cn(
                  "relative grid size-9 cursor-pointer place-items-center rounded-full",
                  "transition-[box-shadow,scale] duration-200 ease-out active:scale-95",
                  "has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4",
                  color === p.value && "ring-ink ring-offset-card ring-2 ring-offset-2",
                )}
              >
                <input
                  type="radio"
                  name="color-categoria"
                  value={p.value}
                  aria-label={p.label}
                  checked={color === p.value}
                  onChange={() => setColor(p.value)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  data-estilo="solido"
                  style={pintura(p.value)}
                  className="cat size-full rounded-full border"
                />
              </label>
            ))}
            {/* Otro color: el selector del sistema, sobre una muestra hecha con
                la misma paleta. El input real va encima, transparente. */}
            <label
              title="Otro color"
              className={cn(
                "relative grid size-9 cursor-pointer place-items-center rounded-full",
                "transition-[box-shadow,scale] duration-200 ease-out active:scale-95",
                "has-[:focus-visible]:outline-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4",
                !esDePaleta(color) && "ring-ink ring-offset-card ring-2 ring-offset-2",
              )}
            >
              <span
                aria-hidden
                className="absolute inset-0 rounded-full transition-[background] duration-300"
                style={{
                  background: esDePaleta(color)
                    ? "conic-gradient(var(--paleta-rosa), var(--paleta-ocre), var(--paleta-salvia), var(--paleta-oceano), var(--paleta-indigo), var(--paleta-ciruela), var(--paleta-rosa))"
                    : color,
                }}
              />
              <input
                type="color"
                aria-label="Otro color"
                value={propio}
                onClick={() => setColor(propio)}
                onChange={(e) => {
                  const nuevo = e.target.value.toLowerCase();
                  setPropio(nuevo);
                  setColor(nuevo);
                }}
                className="absolute inset-0 size-full cursor-pointer rounded-full opacity-0"
              />
            </label>
          </div>
        </Field>

        <Field label="Estilo">
          <div role="radiogroup" aria-label="Estilo" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ESTILOS.map((e) => (
              <Opcion
                key={e.value}
                name="estilo-categoria"
                elegido={e.value === estilo}
                onElegir={() => setEstilo(e.value)}
              >
                <Muestra categoria={{ color, style: e.value }} />
                {e.label}
              </Opcion>
            ))}
          </div>
          <p key={estilo} className="text-footnote text-ink-soft pt-1 animate-[fade_0.3s_var(--ease-out-kit)_both]">
            {estiloElegido.ayuda}
          </p>
        </Field>

        <div className="flex flex-col gap-3">
          <Opcional
            checked={noLaborable}
            onChange={setNoLaborable}
            titulo="No se trabaja"
            ayuda="Pinta de gris los días que toca, como un fin de semana."
          />
          <Opcional
            checked={feriados}
            onChange={setFeriados}
            titulo="Los feriados nacionales usan esta"
            ayuda={
              duenaFeriados
                ? feriados
                  ? `Toman su color y dejan de usar el de “${duenaFeriados.name}”.`
                  : `Hoy usan el color de “${duenaFeriados.name}”.`
                : "Toman su color. Igual cuentan siempre como días que no se trabajan."
            }
          />
        </div>

        {categoria && onDelete && (
          <Borrar categoria={categoria} otras={categorias.filter((c) => c.id !== categoria.id)} onDelete={onDelete} />
        )}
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

/**
 * Cómo va a verse en la planilla, con el nombre que se está escribiendo: con
 * un color propio es la única forma de saber si se lee bien antes de guardar.
 */
function VistaPrevia({ nombre, color, estilo }: { nombre: string; color: string; estilo: CategoryStyle }) {
  const enNumero = estilo === "numero";
  return (
    <div aria-hidden className="bg-sand flex items-center gap-3 rounded-lg px-4 py-3">
      <div className="bg-card border-line grid h-8 w-full max-w-60 grid-cols-[2rem_1.25rem_1fr] items-center overflow-hidden rounded-md border">
        <span
          data-estilo={enNumero ? "numero" : undefined}
          style={enNumero ? pintura(color) : undefined}
          className={cn(
            "col-span-2 grid h-full grid-cols-subgrid items-center transition-colors duration-300",
            enNumero ? "cat" : "text-ink",
          )}
        >
          <span className="cifra text-center text-[0.75rem]">24</span>
          <span className={cn("text-[0.6875rem] font-semibold", !enNumero && "text-ink-faint")}>J</span>
        </span>
        {enNumero ? (
          <span className="text-micro text-ink-soft truncate px-1.5">{nombre}</span>
        ) : (
          <span
            data-estilo={estilo}
            style={pintura(color)}
            className={cn(
              "cat mx-1 truncate rounded-[5px] border px-1.5 py-0.5",
              "text-micro font-semibold",
              "transition-[background-color,border-color,color] duration-300",
            )}
          >
            {nombre}
          </span>
        )}
      </div>
    </div>
  );
}

/** Una opción de un grupo de radios con forma de tarjeta, como las del formulario de fechas. */
export function Opcion({
  name,
  elegido,
  onElegir,
  children,
}: {
  name: string;
  elegido: boolean;
  onElegir: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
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
      <input type="radio" name={name} checked={elegido} onChange={onElegir} className="sr-only" />
      {children}
    </label>
  );
}

function Opcional({
  checked,
  onChange,
  titulo,
  ayuda,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  titulo: string;
  ayuda: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <Checkbox checked={checked} onCheckedChange={onChange} className="mt-px" />
      <span className="flex min-w-0 flex-col">
        <span className="text-subhead text-ink font-semibold">{titulo}</span>
        <span key={ayuda} className="text-footnote text-ink-soft animate-[fade_0.3s_var(--ease-out-kit)_both]">
          {ayuda}
        </span>
      </span>
    </label>
  );
}

/**
 * Borrar una categoría. Antes de confirmar se cuentan sus fechas -de todos los
 * años, no solo del que se ve-: si tiene, se elige si pasan a otra o se van con
 * ella. Si no tiene, alcanza con confirmar.
 */
function Borrar({
  categoria,
  otras,
  onDelete,
}: {
  categoria: CalendarCategory;
  otras: CalendarCategory[];
  onDelete: (destino: Destino) => void;
}) {
  const [estado, setEstado] = useState<
    { tipo: "inicio" } | { tipo: "contando" } | { tipo: "confirmar"; fechas: number } | { tipo: "error"; mensaje: string }
  >({ tipo: "inicio" });
  const [queHacer, setQueHacer] = useState<"mover" | "borrar">("mover");
  const [moverA, setMoverA] = useState(otras[0]?.id ?? "");

  if (otras.length === 0) {
    return (
      <p className="text-footnote text-ink-soft">
        Es la única categoría: tiene que quedar al menos una para poder cargar fechas.
      </p>
    );
  }

  async function pedir() {
    setEstado({ tipo: "contando" });
    const res = await contarFechas(categoria.id);
    setEstado(
      res.error !== undefined || res.fechas === undefined
        ? { tipo: "error", mensaje: res.error ?? "No se pudieron contar sus fechas." }
        : { tipo: "confirmar", fechas: res.fechas },
    );
  }

  if (estado.tipo !== "confirmar") {
    return (
      <div className="flex flex-col items-start gap-1">
        <Button
          type="button"
          variant="destructive"
          onClick={pedir}
          disabled={estado.tipo === "contando"}
          className="-ml-3"
        >
          Borrar categoría
        </Button>
        {estado.tipo === "error" && (
          <p role="alert" className="text-footnote text-danger animate-[fade_0.3s_var(--ease-out-kit)_both]">
            {estado.mensaje}
          </p>
        )}
      </div>
    );
  }

  const { fechas } = estado;
  const destino: Destino =
    fechas === 0 ? { tipo: "vacia" } : queHacer === "mover" ? { tipo: "mover", a: moverA } : { tipo: "borrar" };
  const elegida = otras.find((c) => c.id === moverA) ?? otras[0];

  return (
    <div
      role="alert"
      className="bg-danger-wash flex flex-col gap-3 rounded-lg p-4 animate-[rise_0.3s_var(--ease-out-kit)_both]"
    >
      <p className="text-footnote text-ink">
        {fechas === 0
          ? `Se borra “${categoria.name}”. No tiene fechas cargadas.`
          : `“${categoria.name}” tiene ${fechas} ${fechas === 1 ? "fecha" : "fechas"}, contando todos los años. ¿Qué hacemos con ${fechas === 1 ? "ella" : "ellas"}?`}
      </p>

      {fechas > 0 && (
        <div className="flex flex-col gap-2">
          <div role="radiogroup" aria-label="Qué pasa con sus fechas" className="grid grid-cols-2 gap-2">
            <Opcion name="destino-fechas" elegido={queHacer === "mover"} onElegir={() => setQueHacer("mover")}>
              Pasarlas a otra
            </Opcion>
            <Opcion name="destino-fechas" elegido={queHacer === "borrar"} onElegir={() => setQueHacer("borrar")}>
              Borrarlas también
            </Opcion>
          </div>
          {queHacer === "mover" && (
            <div className="flex items-center gap-2 animate-[fade_0.3s_var(--ease-out-kit)_both]">
              <span className="text-footnote text-ink-soft">Pasan a</span>
              <Muestra categoria={elegida} />
              <SelectPill
                label="Categoría a la que pasan sus fechas"
                display={elegida.name}
                value={elegida.id}
                options={otras.map((c) => ({ value: c.id, label: c.name }))}
                onChange={setMoverA}
                className="min-w-0"
              />
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="quiet" onClick={() => setEstado({ tipo: "inicio" })}>
          No, dejarla
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => onDelete(destino.tipo === "mover" ? { tipo: "mover", a: elegida.id } : destino)}
          className="bg-danger text-paper hover:bg-danger hover:brightness-95"
        >
          <TrashIcon size={16} />
          Sí, borrar
        </Button>
      </div>
    </div>
  );
}
