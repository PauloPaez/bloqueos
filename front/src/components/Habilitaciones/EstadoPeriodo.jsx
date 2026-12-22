import { LockKeyhole } from 'lucide-react';

const EstadoPeriodo = ({ cerrado, activo = true }) => {
  if (activo === false) {
    return (
      <span className="hab-estado hab-estado-inactivo">
        {cerrado && <LockKeyhole size={12} aria-hidden="true" />}
        {cerrado ? 'Cerrado · Inactivo' : 'Inactivo'}
      </span>
    );
  }

  if (cerrado) {
    return (
      <span className="hab-estado hab-estado-cerrado">
        <LockKeyhole size={12} aria-hidden="true" />
        Cerrado
      </span>
    );
  }

  return (
    <span className="hab-estado hab-estado-abierto">
      Abierto
    </span>
  );
};

export default EstadoPeriodo;
