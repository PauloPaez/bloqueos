// Debe mantenerse sincronizado con PERIODOS en back/utils/padrones/periodos.py.
export const PERIODOS = [
  { clave: 'ENERO', etiqueta: 'Enero' },
  { clave: 'FEBRERO', etiqueta: 'Febrero' },
  { clave: 'MARZO', etiqueta: 'Marzo' },
  { clave: 'ABRIL', etiqueta: 'Abril' },
  { clave: 'MAYO', etiqueta: 'Mayo' },
  { clave: 'JUNIO', etiqueta: 'Junio' },
  { clave: 'AGUI1S', etiqueta: '1° Aguinaldo (AGUI1S)' },
  { clave: 'JULIO', etiqueta: 'Julio' },
  { clave: 'AGOSTO', etiqueta: 'Agosto' },
  { clave: 'SETIEMBRE', etiqueta: 'Septiembre' },
  { clave: 'OCTUBRE', etiqueta: 'Octubre' },
  { clave: 'NOVIEMBRE', etiqueta: 'Noviembre' },
  { clave: 'DICIEMBRE', etiqueta: 'Diciembre' },
  { clave: 'AGUI2S', etiqueta: '2° Aguinaldo (AGUI2S)' },
];

const ETIQUETA_POR_CLAVE = Object.fromEntries(
  PERIODOS.map(({ clave, etiqueta }) => [clave, etiqueta])
);

export const esClavePeriodoValida = (clave) => Object.hasOwn(ETIQUETA_POR_CLAVE, clave);

export const separarPeriodo = (periodo) => {
  if (typeof periodo !== 'string') return null;
  const valor = periodo.trim().toUpperCase();
  if (valor.length < 3 || !/^\d{2}$/.test(valor.slice(-2))) return null;
  const claveCruda = valor.slice(0, -2);
  const clave = claveCruda === 'SEPTIEMBRE' ? 'SETIEMBRE' : claveCruda;
  if (!esClavePeriodoValida(clave)) return null;
  return { clave, anio: `20${valor.slice(-2)}` };
};

export const nombrePeriodo = (periodo) => {
  const partes = separarPeriodo(periodo);
  if (!partes) return periodo;
  return `${ETIQUETA_POR_CLAVE[partes.clave]} ${partes.anio}`;
};
