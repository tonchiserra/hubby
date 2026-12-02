"use client";

import { useCallback, useState } from "react";
import { abrirMes, anchoParaLeer, pesoParaAncho, sangria } from "./ancho";
import type { Mes } from "./grilla";

export type Ancho = {
  mes: number;
  /** Los `fr` de su columna, con las demás en 1. Puede ser 1: entra sin crecer. */
  peso: number;
  /** Dónde empieza cada barra con el mes abierto, por `key`. */
  izquierdas: Record<string, number>;
} | null;

/**
 * Cuánto más ancho tendría que ser este texto para verse entero. 0 si ya se ve.
 * En la compu todo lo que se corta es de una línea (`truncate`), y para eso el
 * navegador ya sabe la respuesta: `scrollWidth` es el ancho del texto completo.
 */
const faltaPara = (el: HTMLElement) =>
  el.scrollWidth > el.clientWidth ? el.scrollWidth - el.clientWidth : 0;

/**
 * Lo que mide el nombre entero de una barra, con el relleno de su renglón. Con
 * un `Range`, que da el ancho del texto aunque esté cortado y con decimales:
 * `scrollWidth` redondea, y medio píxel de menos ya trae el "…" de vuelta.
 */
function anchoDelNombre(el: HTMLElement): number {
  const rango = document.createRange();
  rango.selectNodeContents(el);
  const texto = Math.ceil(rango.getBoundingClientRect().width);
  const renglon = el.parentElement;
  if (!renglon) return texto;
  const s = getComputedStyle(renglon);
  return texto + Number.parseFloat(s.paddingLeft) + Number.parseFloat(s.paddingRight);
}

/**
 * El mes que se abre al pasar el mouse en la compu, para leer todo lo que
 * tiene: se ensancha para mostrar los nombres que la columna corta con "…", y
 * lo de adentro se corre a un costado para dejar leer lo de afuera que tapa.
 * Devuelve qué mes, con qué peso y dónde va cada barra; las columnas las arma
 * el que pinta la grilla, con `columnas()`.
 *
 * Se mide al entrar, una vez: mientras el mes crece el texto se va mostrando
 * solo, y medir de nuevo a mitad de camino daría otro número. Si no hay nada
 * cortado ni tapado, el año queda en reposo: todas las columnas iguales.
 *
 * `pausado` frena todo mientras se marca un rango arrastrando: que las
 * columnas se muevan debajo del mouse correría el día al que se está llegando.
 */
export function useEnsanchar(pausado: React.RefObject<boolean>) {
  const [ancho, setAncho] = useState<Ancho>(null);

  const entrar = useCallback(
    (mes: Mes, columna: HTMLElement) => {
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
      const anchoColumna = columna.getBoundingClientRect().width;

      // Lo cortado en los días: el nombre de un feriado sin barra encima.
      let falta = 0;
      for (const el of columna.querySelectorAll<HTMLElement>("[data-recorte]")) {
        falta = Math.max(falta, faltaPara(el));
      }

      // Las barras: lo que mide cada nombre entero y cuánta capa hace falta
      // para leerlos todos, los tapados incluidos, ya corridos.
      const nombres = new Map<string, number>();
      for (const el of columna.querySelectorAll<HTMLElement>("[data-nombre]")) {
        nombres.set(el.dataset.nombre!, anchoDelNombre(el));
      }
      const capa = columna.querySelector<HTMLElement>("[data-capa]");
      // El número y la inicial, a la izquierda de la capa: no cambian.
      const fuera = capa ? anchoColumna - capa.getBoundingClientRect().width : 0;
      const paraBarras = fuera + anchoParaLeer(mes.barras, nombres, abrirMes(mes.barras, nombres));

      // Un par de píxeles de más: los anchos que da el navegador vienen
      // redondeados y el "…" no se va por medio píxel.
      const objetivo = Math.max(falta > 0 ? anchoColumna + falta : 0, paraBarras) + 2;
      const peso = pesoParaAncho(objetivo, disponible, cuantas);

      // Con el ancho al que va a llegar, no el de ahora: si viene de otro mes
      // abierto, esta columna todavía se está ensanchando.
      const final = (disponible * peso) / (peso + cuantas - 1);
      const izquierdas = abrirMes(mes.barras, nombres, final - fuera);
      const seCorre = mes.barras.some((b) => izquierdas[b.key] !== sangria(b.carril));

      setAncho(peso > 1 || seCorre ? { mes: mes.mes, peso, izquierdas } : null);
    },
    [pausado],
  );

  const salir = useCallback(() => {
    if (!pausado.current) setAncho(null);
  }, [pausado]);

  return { ancho, entrar, salir };
}
