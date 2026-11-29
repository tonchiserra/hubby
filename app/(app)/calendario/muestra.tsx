import { cn } from "@/lib/utils";
import { pintura, type Categoria } from "./categorias";

/**
 * La muestra de una categoría: la misma pieza que la barra, en chico. Una "en
 * el número" es el lavado de la casilla del número, y en la leyenda lleva un
 * número adentro para que se entienda dónde va.
 */
export function Muestra({
  categoria,
  conNumero,
  className,
}: {
  categoria: Pick<Categoria, "color" | "style">;
  conNumero?: boolean;
  className?: string;
}) {
  const numero = conNumero && categoria.style === "numero";
  return (
    <span
      aria-hidden
      data-estilo={categoria.style}
      style={pintura(categoria.color)}
      className={cn(
        "cat block h-5 w-3 shrink-0 rounded-[4px] border",
        "transition-[background-color,border-color,color] duration-300",
        numero && "cifra grid place-items-center text-[0.5625rem] leading-none",
        className,
      )}
    >
      {numero ? "24" : null}
    </span>
  );
}
