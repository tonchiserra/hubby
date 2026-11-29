"use client";

import { useCallback, useState } from "react";
import { anchoParaLineas, pesoParaAncho } from "./ancho";

export type Ancho = { mes: number; peso: number } | null;

let lienzo: CanvasRenderingContext2D | null | undefined;
const medidor = () => (lienzo ??= document.createElement("canvas").getContext("2d"));

/**
 * Cuánto más ancho tendría que ser este texto para verse entero. 0 si ya se ve.
 *
 * El de una línea (`truncate`) lo dice el navegador: `scrollWidth` es el ancho
 * del texto completo. El de varias (`line-clamp`) no: ahí se miden las palabras
 * y se busca el ancho en que entran en los renglones que tiene.
 */
function faltaPara(el: HTMLElement): number {
  const estilo = getComputedStyle(el);
  const lineas = Number.parseInt(estilo.webkitLineClamp, 10);

  if (!(lineas > 1)) return el.scrollWidth > el.clientWidth ? el.scrollWidth - el.clientWidth : 0;
  if (el.scrollHeight <= el.clientHeight + 1) return 0;

  const ctx = medidor();
  if (!ctx) return 0;
  ctx.font = `${estilo.fontStyle} ${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`;
  const palabras = (el.textContent ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => ctx.measureText(p).width);
  const necesario = anchoParaLineas(palabras, ctx.measureText(" ").width, lineas);
  return Math.max(0, necesario - el.clientWidth);
}

/**
 * El mes que se ensancha al pasar el mouse en la compu, para leer los nombres
 * que la columna corta con "…". Devuelve qué mes y con qué peso; las columnas
 * las arma el que pinta la grilla, con `columnas()`.
 *
 * Se mide al entrar, una vez: mientras el mes crece el texto se va mostrando
 * solo, y medir de nuevo a mitad de camino daría otro número. Si no hay nada
 * cortado, el año queda en reposo: todas las columnas iguales.
 *
 * `pausado` frena todo mientras se marca un rango arrastrando: que las
 * columnas se muevan debajo del mouse correría el día al que se está llegando.
 */
export function useEnsanchar(pausado: React.RefObject<boolean>) {
  const [ancho, setAncho] = useState<Ancho>(null);

  const entrar = useCallback(
    (mes: number, columna: HTMLElement) => {
      if (pausado.current) return;

      // Con 6 + 6 cada semestre es su propia grilla: se ensancha solo la fila
      // del mes. Con los doce en fila, los semestres son `display: contents` y
      // la grilla es la de afuera. En el teléfono no hay grilla.
      const mitad = columna.parentElement;
      if (!mitad) return;
      const enMitad = getComputedStyle(mitad).display === "grid";
      const fila = enMitad ? mitad : mitad.parentElement;
      if (!fila) return;
      const estiloFila = getComputedStyle(fila);
      if (estiloFila.display !== "grid") return;

      const cuantas = enMitad ? 6 : 12;
      const hueco = Number.parseFloat(estiloFila.columnGap) || 0;
      const disponible = fila.clientWidth - hueco * (cuantas - 1);

      let falta = 0;
      for (const el of columna.querySelectorAll<HTMLElement>("[data-recorte]")) {
        falta = Math.max(falta, faltaPara(el));
      }
      if (falta <= 0) {
        setAncho(null);
        return;
      }

      // Un par de píxeles de más: los anchos que da el navegador vienen
      // redondeados y el "…" no se va por medio píxel.
      const objetivo = columna.getBoundingClientRect().width + falta + 2;
      const peso = pesoParaAncho(objetivo, disponible, cuantas);
      setAncho(peso > 1 ? { mes, peso } : null);
    },
    [pausado],
  );

  const salir = useCallback(() => {
    if (!pausado.current) setAncho(null);
  }, [pausado]);

  return { ancho, entrar, salir };
}
