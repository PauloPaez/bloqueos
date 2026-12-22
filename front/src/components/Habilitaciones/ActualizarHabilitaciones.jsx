import { useCallback, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Modal } from 'react-bootstrap';
import { resetModulo, setModuloState } from '../../store/appSlice';
import EditarHabilitaciones from './EditarHabilitaciones';
import ListarHabilitaciones from './ListarHabilitaciones';
import './Habilitaciones.css';

const ActualizarHabilitaciones = () => {
  const dispatch = useDispatch();
  const panelEdicionRef = useRef(null);
  const [cambiosSinGuardar, setCambiosSinGuardar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [accionPendiente, setAccionPendiente] = useState(null);

  const protegerCambios = useCallback(
    (accion) => {
      if (ocupado) return;
      if (cambiosSinGuardar) {
        setAccionPendiente(() => accion);
      } else {
        accion();
      }
    },
    [cambiosSinGuardar, ocupado],
  );

  const handleSeleccionarFila = useCallback(
    (fila) => {
      if (fila) {
        dispatch(setModuloState({
          modulo: 'habilitaciones',
          nuevosDatos: { datos: fila, estadoEdicion: true },
        }));
      } else {
        dispatch(resetModulo({ modulo: 'habilitaciones' }));
      }

      panelEdicionRef.current?.focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 991px)').matches) {
        panelEdicionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [dispatch],
  );

  const confirmarDescarte = () => {
    const accion = accionPendiente;
    setAccionPendiente(null);
    setCambiosSinGuardar(false);
    accion?.();
  };

  return (
    <main className="hab-pagina">
      <div className="hab-layout">
        <EditarHabilitaciones
          panelRef={panelEdicionRef}
          protegerCambios={protegerCambios}
          onCambiosSinGuardar={setCambiosSinGuardar}
          onOcupadoChange={setOcupado}
        />
        <ListarHabilitaciones
          claveFiltro="habilitaciones:actualizar"
          editable
          protegerCambios={protegerCambios}
          onSeleccionarFila={handleSeleccionarFila}
          ocupado={ocupado}
        />
      </div>

      <Modal
        show={Boolean(accionPendiente)}
        onHide={() => setAccionPendiente(null)}
        centered
        contentClassName="hab-modal-content"
        aria-labelledby="hab-descartar-titulo"
      >
        <Modal.Body className="hab-modal-body">
          <h3 id="hab-descartar-titulo" className="hab-modal-title">
            ¿Descartar los cambios?
          </h3>
          <p className="hab-modal-description">
            Los cambios que no guardaste se perderán.
          </p>
          <div className="hab-modal-footer">
            <button
              type="button"
              className="btn btn-outline-dark hab-btn-outline"
              onClick={() => setAccionPendiente(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-dark hab-btn-primary"
              onClick={confirmarDescarte}
            >
              Descartar cambios
            </button>
          </div>
        </Modal.Body>
      </Modal>
    </main>
  );
};

export default ActualizarHabilitaciones;
