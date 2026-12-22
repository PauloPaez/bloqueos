export const formularioCampos = [
  { name: "rol", label: "Área", placeholder: "Ej. Educacion", type: "text" },
  { name: "periodo", label: "Período", placeholder: "Período", type: "periodo" },
  { name: "fecha_pago", label: "Fecha de pago", placeholder: "dd/mm/aaaa", type: "date" },
  { name: "fecha_cierre", label: "Fecha de cierre", placeholder: "dd/mm/aaaa", type: "date" },
  { name: "hora_cierre", label: "Hora de cierre", placeholder: "HH:MM", type: "time" },
  // { name: "cerrado", label: "Período cerrado", placeholder: "Cerrado", type: "checkbox" },
  { name: "login", label: "Login", placeholder: "no_visible", type: "text" },
  { name: "empresa", label: "Empresa", placeholder: "no_visible", type: "text" },
  // El estado activo dejó de editarse con un checkbox: se desactiva mediante "Eliminar carga del período".
  { name: "activo", label: "Activo", placeholder: "no_visible", type: "checkbox" },
];
