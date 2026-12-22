// Fechas de calendario sin hora: evita convertir a UTC y desplazar el día en Argentina.
export const formatearFecha = (fecha) => {
  if (!fecha) return '';
  const [anio, mes, dia] = String(fecha).split('T')[0].split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : '';
};

export const convertirFecha = (texto) => {
  const coincidencia = String(texto ?? '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!coincidencia) return '';

  const [, dia, mes, anio] = coincidencia;
  const fecha = new Date(`${anio}-${mes}-${dia}T00:00:00`);
  if (
    fecha.getFullYear() !== Number(anio) ||
    fecha.getMonth() + 1 !== Number(mes) ||
    fecha.getDate() !== Number(dia)
  ) {
    return '';
  }

  return `${anio}-${mes}-${dia}`;
};

export const formatearEntradaFecha = (texto) => {
  const digitos = String(texto ?? '').replace(/\D/g, '').slice(0, 8);
  return [digitos.slice(0, 2), digitos.slice(2, 4), digitos.slice(4)]
    .filter(Boolean)
    .join('/');
};

export const hoyEnArgentina = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
