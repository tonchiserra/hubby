/**
 * Las cuentas del mes que se ensancha al pasar el mouse en la compu: qué peso
 * le toca a su columna para tener el ancho que piden sus nombres cortados con
 * "…", y dónde se corre cada barra para que se lea lo que tapa. Puras, para
 * probarlas sin pantalla; medir el texto lo hace `use-ensanchar.ts`.
 */

/**
 * Lo más angosto que pueden quedar los otros meses mientras uno se ensancha,
 * como parte de su ancho normal. Un nombre de 120 letras no puede aplastar el
 * resto del año: el mes crece hasta acá y el nombre sigue cortado.
 */
const MINIMO_DE_LOS_OTROS = 0.6;

/**
 * El peso -los `fr` de su columna, con las demás en 1- que le da a un mes el
 * ancho `objetivo` en una fila de `columnas` meses que reparten `disponible`
 * (el ancho de la fila sin los huecos). 1 si no necesita crecer.
 *
 * Con peso `p` el mes mide disponible · p / (p + columnas - 1); se despeja p.
 */
export function pesoParaAncho(objetivo: number, disponible: number, columnas: number): number {
  if (columnas < 2 || disponible <= 0) return 1;
  const normal = disponible / columnas;
  const maximo = disponible - MINIMO_DE_LOS_OTROS * normal * (columnas - 1);
  const ancho = Math.min(objetivo, maximo);
  if (ancho <= normal) return 1;
  return (ancho * (columnas - 1)) / (disponible - ancho);
}

/**
 * Las columnas de una fila de meses, para `grid-template-columns`: todas en 1
 * menos la que se ensancha. Siempre `minmax(0, Nfr)`, también en reposo, para
 * que el navegador pueda interpolar de una a otra y el cambio sea una
 * transición y no un salto.
 */
export function columnas(
  desde: number,
  cuantas: number,
  ancho: { mes: number; peso: number } | null,
): string {
  return Array.from({ length: cuantas }, (_, i) => {
    const peso = ancho && ancho.mes === desde + i ? Number(ancho.peso.toFixed(3)) : 1;
    return `minmax(0,${peso}fr)`;
  }).join(" ");
}

/*
 * El mes abierto. En reposo, lo que se pisa se anida: la barra de adentro se
 * mete unos píxeles por carril y tapa el nombre de la de afuera en los días que
 * comparten. Al pasar el mouse el mes se abre: la de adentro se corre a la
 * derecha lo justo para que el nombre de la de afuera se lea a su izquierda, y
 * un día con dos fechas dice las dos.
 *
 * Todo en píxeles desde el borde izquierdo de la capa de las barras.
 */

/** Lo que se separa del borde del mes la barra de afuera. */
export const ORILLA = 3;
/** Lo que se mete cada carril más hacia adentro, en reposo. */
export const PASO_CARRIL = 5;
/** Pasado este carril ya no se mete más: no queda lugar para leer. */
export const CARRIL_MAXIMO = 3;
/** El borde de una barra, de cada lado. */
export const BORDE = 1;

/** Cuánto se separa una barra de cada costado del mes, en reposo. */
export const sangria = (carril: number) =>
  ORILLA + PASO_CARRIL * Math.min(carril, CARRIL_MAXIMO);

/** Lo que hace falta saber de una barra para acomodarla. */
export type Plano = { key: string; fila: number; dias: number; carril: number };

const sePisan = (a: Plano, b: Plano) => a.fila < b.fila + b.dias && b.fila < a.fila + a.dias;

/**
 * Dónde empieza cada barra con el mes abierto: después del nombre de cada una
 * de afuera con la que comparte algún día. `nombres` es lo que mide cada
 * nombre entero con su relleno, que de su lado derecho hace de separación.
 *
 * `capa` es el ancho que va a tener la capa cuando el mes termine de abrirse.
 * Si todo entra, cada barra va donde pide. Si no -el mes no crece más allá de
 * lo que deja el resto del año-, un nombre de afuera larguísimo no puede dejar
 * sin lugar al de adentro: cada carril arranca, como mucho, donde le deja una
 * parte igual a cada uno -la mitad con dos, un tercio con tres-, y lo que no
 * entra se corta con "…". Sin `capa`, lo que pidan los nombres: sirve para
 * saber cuánto ensanchar.
 */
export function abrirMes(
  barras: readonly Plano[],
  nombres: ReadonlyMap<string, number>,
  capa = Number.POSITIVE_INFINITY,
): Record<string, number> {
  const pedido = correr(barras, nombres, Number.POSITIVE_INFINITY);
  if (anchoParaLeer(barras, nombres, pedido) <= capa) return pedido;
  return correr(barras, nombres, capa);
}

function correr(
  barras: readonly Plano[],
  nombres: ReadonlyMap<string, number>,
  capa: number,
): Record<string, number> {
  const izquierda: Record<string, number> = {};
  // Primero lo de afuera: lo de adentro se ubica contra eso.
  const orden = [...barras].sort((a, b) => a.carril - b.carril || a.fila - b.fila);

  for (const b of orden) {
    const minimo = sangria(b.carril);
    let x = minimo;
    for (const afuera of orden) {
      if (afuera.carril >= b.carril || !sePisan(afuera, b)) continue;
      x = Math.max(x, izquierda[afuera.key] + BORDE + (nombres.get(afuera.key) ?? 0));
    }
    // Lo de afuera de todo no tiene a quién dejarle lugar.
    const c = Math.min(b.carril, CARRIL_MAXIMO);
    izquierda[b.key] =
      c === 0 || capa === Number.POSITIVE_INFINITY
        ? x
        : Math.min(x, Math.max(minimo, (capa * c) / (c + 1)));
  }

  return izquierda;
}

/**
 * El ancho de capa que hace falta para leer todos los nombres enteros con las
 * barras en `izquierda`: el de adentro termina donde termina su barra.
 */
export function anchoParaLeer(
  barras: readonly Plano[],
  nombres: ReadonlyMap<string, number>,
  izquierda: Readonly<Record<string, number>>,
): number {
  let ancho = 0;
  for (const b of barras) {
    const x = izquierda[b.key] ?? sangria(b.carril);
    ancho = Math.max(ancho, x + 2 * BORDE + (nombres.get(b.key) ?? 0) + sangria(b.carril));
  }
  return ancho;
}

/**
 * Cuánto lugar le queda al nombre de una barra en cada día que le tapa una de
 * adentro, con el mes abierto: hasta donde empieza la de adentro. Por fila,
 * contando desde la primera de la barra, y medido desde su borde de adentro.
 */
export function lugarAlCostado(
  barra: Plano,
  barras: readonly Plano[],
  izquierda: Readonly<Record<string, number>>,
): Map<number, number> {
  const lugar = new Map<number, number>();
  const desde = izquierda[barra.key] ?? sangria(barra.carril);

  for (const adentro of barras) {
    if (adentro.carril <= barra.carril || !sePisan(adentro, barra)) continue;
    const hasta = (izquierda[adentro.key] ?? sangria(adentro.carril)) - desde - BORDE;
    const primera = Math.max(adentro.fila, barra.fila);
    const ultima = Math.min(adentro.fila + adentro.dias, barra.fila + barra.dias);
    for (let f = primera; f < ultima; f++) {
      const i = f - barra.fila;
      lugar.set(i, Math.min(lugar.get(i) ?? hasta, hasta));
    }
  }

  return lugar;
}
