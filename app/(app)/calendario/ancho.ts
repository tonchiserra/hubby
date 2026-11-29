/**
 * Las cuentas del mes que se ensancha al pasar el mouse en la compu: cuánto
 * lugar necesita un nombre cortado con "…" para verse entero, y qué peso le
 * toca a su columna para tener ese ancho. Puras, para probarlas sin pantalla;
 * medir el texto lo hace `calendar.tsx`.
 */

/**
 * Cuántas líneas ocupa un texto con este ancho, cortando entre palabras como
 * el navegador: cada palabra entra en la línea si queda lugar y si no baja.
 */
function lineasCon(palabras: readonly number[], espacio: number, ancho: number): number {
  let lineas = 1;
  let usado = 0;
  for (const p of palabras) {
    if (usado === 0) usado = p;
    else if (usado + espacio + p <= ancho) usado += espacio + p;
    else {
      lineas++;
      usado = p;
    }
  }
  return lineas;
}

/**
 * El ancho mínimo en que las palabras entran en `lineas` renglones sin partir
 * ninguna. Una barra de dos días tiene dos renglones para su nombre: no hace
 * falta llevarlo a una sola línea, alcanza con que la última no quede cortada.
 *
 * Búsqueda binaria entre la palabra más larga (menos no se puede sin partirla)
 * y todo en una línea (más no hace falta).
 */
export function anchoParaLineas(
  palabras: readonly number[],
  espacio: number,
  lineas: number,
): number {
  if (palabras.length === 0) return 0;
  let bajo = Math.max(...palabras);
  let alto = palabras.reduce((a, b) => a + b, 0) + espacio * (palabras.length - 1);
  if (lineasCon(palabras, espacio, bajo) <= lineas) return bajo;
  for (let i = 0; i < 24 && alto - bajo > 0.25; i++) {
    const medio = (bajo + alto) / 2;
    if (lineasCon(palabras, espacio, medio) <= lineas) alto = medio;
    else bajo = medio;
  }
  return alto;
}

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
