// Fechas de calendario sin hora: evita convertir a UTC y desplazar el día en Argentina.
export const formatearFecha = (fecha) => {
  if (!fecha) return '';
  const [anio, mes, dia] = String(fecha).split('T')[0].split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : '';
};

export const hoyEnArgentina = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
