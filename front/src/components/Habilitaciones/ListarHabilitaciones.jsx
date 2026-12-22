import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { ChevronRight, SearchX } from 'lucide-react';
import { usePostHabilitacionesByFieldMutation } from '../../store/apiSlice';
import { resetModulo, setModuloState } from '../../store/appSlice';
import useFiltroListado from '../../hooks/useFiltroListado';
import FiltroHabilitaciones from './FiltroHabilitaciones';
import { convertirMesANumero } from '../../common/meses';
import { WS_BASE_URL } from '../../config/api';
import { formularioCampos } from './FormularioListar';
import { formatearFecha } from './fechas';
import EstadoPeriodo from './EstadoPeriodo';
import '../../common/tables.css';
import './Habilitaciones.css';

const transformarFiltro = (filtro) => {
  const resultado = { ...filtro };
  if (resultado.mes && typeof resultado.mes === 'string') {
    const numeroMes = convertirMesANumero(resultado.mes);
    if (numeroMes) resultado.mes = numeroMes;
  }
  return resultado;
};

// editable: true en ActualizarHabilitaciones (donde existe el panel izquierdo).
const ListarHabilitaciones = ({
  claveFiltro = 'habilitaciones:listar',
  editable = false,
  protegerCambios = (accion) => accion(),
  onSeleccionarFila,
  ocupado = false,
}) => {
  const dispatch = useDispatch();
  const {
    filtro: filtroListado,
    filtroGuardado,
    guardarFiltro,
    resetearFiltro,
  } = useFiltroListado(claveFiltro, { limpiarAlDesmontar: true });
  const [postHabilitaciones] = usePostHabilitacionesByFieldMutation();
  const [datos, setDatos] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const user = useSelector((state) => state.acceso.user);
  const filaSeleccionada = useSelector((state) => state.modulos.habilitaciones).datos;

  const filtroInicial = useMemo(() => ({ activo: true }), []);
  const postFijo = useMemo(() => ({ empresa: user.empresa }), [user.empresa]);

  // Inicializa el filtro al montar; el efecto de filtroListado realiza la consulta.
  useEffect(() => {
    if (!filtroGuardado) {
      guardarFiltro({ ...filtroInicial, ...postFijo });
    }
  }, [filtroGuardado, filtroInicial, postFijo, guardarFiltro]);

  // Consulta habilitaciones cada vez que cambia el filtro aplicado.
  useEffect(() => {
    if (!filtroListado || Object.keys(filtroListado).length === 0) return;

    let cancelado = false;
    const aplicarFiltro = async () => {
      setIsLoading(true);
      try {
        const result = await postHabilitaciones(transformarFiltro(filtroListado)).unwrap();
        if (!cancelado) setDatos(result || []);
      } catch (err) {
        console.error('Error fetching habilitaciones:', err);
        if (!cancelado) setDatos([]);
      } finally {
        if (!cancelado) setIsLoading(false);
      }
    };
    aplicarFiltro();

    return () => {
      cancelado = true;
    };
  }, [filtroListado, postHabilitaciones]);

  const refetch = useCallback(() => {
    if (!filtroListado || Object.keys(filtroListado).length === 0) {
      return Promise.resolve();
    }
    return postHabilitaciones(transformarFiltro(filtroListado))
      .unwrap()
      .then((result) => setDatos(result || []))
      .catch((err) => console.error('Error recargando habilitaciones:', err));
  }, [filtroListado, postHabilitaciones]);

  // WebSocket para actualizar el listado cuando se crea, edita, cierra o reabre un período.
  useEffect(() => {
    const websocket = new WebSocket(`${WS_BASE_URL}ws/habilitaciones`);
    websocket.onmessage = (event) => {
      console.log('Notificación recibida:', event.data);
      refetch();
    };
    websocket.onclose = () => {
      console.log('WebSocket cerrado');
    };
    return () => {
      websocket.close();
    };
  }, [refetch]);

  const seleccionarFila = (dato) => {
    if (onSeleccionarFila) {
      onSeleccionarFila(dato);
      return;
    }
    if (dato) {
      dispatch(setModuloState({
        modulo: 'habilitaciones',
        nuevosDatos: { datos: dato, estadoEdicion: true },
      }));
    } else {
      dispatch(resetModulo({ modulo: 'habilitaciones' }));
    }
  };

  const handleRowClick = (item) => {
    if (!editable || ocupado) return;
    const yaSeleccionada = Boolean(filaSeleccionada?.id && item.id === filaSeleccionada.id);
    protegerCambios(() => seleccionarFila(yaSeleccionada ? null : item));
  };

  const handleResetFilter = () => {
    const filtroReset = { ...filtroInicial, ...postFijo };
    resetearFiltro(filtroReset);
  };

  // Detecta si el usuario aplicó algún criterio distinto al filtro inicial por defecto.
  const hayFiltros = Object.entries(filtroListado).some(([clave, valor]) => {
    if (clave in postFijo) return false;
    if (clave in filtroInicial) return valor !== filtroInicial[clave];
    return true;
  }) || Object.keys(filtroInicial).some((clave) => !(clave in filtroListado));

  const camposVisibles = formularioCampos.filter((field) => field.placeholder !== 'no_visible');
  const cantidadColumnas = camposVisibles.length + (editable ? 1 : 0);
  const Titulo = editable ? 'h2' : 'h1';

  const claseColumna = (field) => {
    if (field.name === 'periodo' || field.type === 'periodo') return 'hab-col-periodo';
    if (field.name === 'rol') return 'hab-col-area';
    if (field.name === 'fecha_pago') return 'hab-col-pago hab-tabular';
    if (field.type === 'cierre' || field.name === 'fecha_cierre') return 'hab-col-cierre hab-tabular';
    if (field.type === 'estado' || field.name === 'cerrado') return 'hab-col-estado';
    return undefined;
  };

  const renderCelda = (item, field, activa) => {
    const valor = item[field.name];

    if (field.type === 'periodo' || field.name === 'periodo') {
      const textoPeriodo = valor || '-';
      return (
        <td key={field.name} className={claseColumna(field)}>
          {editable ? (
            <button
              type="button"
              aria-pressed={activa}
              disabled={ocupado}
              className={`hab-periodo-btn ${activa ? 'hab-periodo-btn-activo' : ''}`}
            >
              {textoPeriodo}
            </button>
          ) : (
            <span className="hab-periodo-texto">{textoPeriodo}</span>
          )}
          {item.rol && (
            <span className="hab-area-compacta" title={item.rol}>
              {item.rol}
            </span>
          )}
        </td>
      );
    }

    if (field.name === 'rol') {
      return (
        <td key={field.name} className={claseColumna(field)} title={valor || undefined}>
          {valor || '-'}
        </td>
      );
    }

    if (field.type === 'cierre') {
      const fecha = formatearFecha(item.fecha_cierre);
      return (
        <td key={field.name} className={claseColumna(field)}>
          <span>{fecha || '-'}</span>
          {item.hora_cierre && <span className="hab-cierre-hora">{item.hora_cierre} h</span>}
        </td>
      );
    }

    if (field.type === 'estado') {
      return (
        <td key={field.name} className={claseColumna(field)}>
          <EstadoPeriodo cerrado={Boolean(item.cerrado)} activo={item.activo} />
        </td>
      );
    }

    if (field.type === 'date' && valor) {
      return (
        <td key={field.name} className={claseColumna(field)}>
          {formatearFecha(valor) || '-'}
        </td>
      );
    }

    if (typeof valor === 'boolean' || field.type === 'checkbox') {
      return (
        <td key={field.name} className={claseColumna(field)}>
          {valor ? 'Sí' : 'No'}
        </td>
      );
    }

    return (
      <td key={field.name} className={claseColumna(field)}>
        {valor || '-'}
      </td>
    );
  };

  return (
    <section className="hab-card hab-card-tabla" aria-labelledby="hab-listado-titulo">
      <div className="hab-card-header">
        <Titulo id="hab-listado-titulo" className="hab-card-title">
          Listado de habilitaciones
        </Titulo>
      </div>

      <div className="hab-filtro">
        <FiltroHabilitaciones
          filtroInicial={filtroInicial}
          postFijo={postFijo}
          claveFiltro={claveFiltro}
        />
      </div>

      {isLoading ? (
        <div className="hab-loading" role="status" aria-live="polite">
          <div className="spinner-border spinner-border-sm text-dark" aria-hidden="true" />
          <span>Cargando habilitaciones...</span>
        </div>
      ) : (
        <>
          <div className="table-container hab-table-container">
            <table className="sticky-table hab-tabla" aria-label="Períodos de habilitaciones">
              <thead>
                <tr className="sticky-header">
                  {camposVisibles.map((field) => (
                    <th key={field.name} className={claseColumna(field)}>
                      {field.label}
                    </th>
                  ))}
                  {editable && (
                    <th className="hab-col-chevron">
                      <span className="visually-hidden">Selección</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {datos.length === 0 ? (
                  <tr className="hab-fila-vacia">
                    <td colSpan={cantidadColumnas}>
                      <div className="hab-vacio">
                        <SearchX size={24} aria-hidden="true" />
                        <p>
                          {hayFiltros
                            ? 'No hay períodos que coincidan con los filtros.'
                            : 'Todavía no hay períodos cargados.'}
                        </p>
                        {hayFiltros && (
                          <button
                            type="button"
                            className="btn btn-link p-0 hab-vacio-link"
                            onClick={handleResetFilter}
                          >
                            Limpiar filtros
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  datos.map((item, index) => {
                    const activa = Boolean(
                      editable && filaSeleccionada?.id && item.id === filaSeleccionada.id,
                    );
                    return (
                      <tr
                        key={item.id ?? index}
                        aria-selected={editable ? activa : undefined}
                        onClick={() => handleRowClick(item)}
                        className={[
                          editable && !ocupado && 'hab-fila-editable',
                          activa && 'hab-fila-activa',
                          item.activo === false && 'hab-fila-inactiva',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        {camposVisibles.map((field) => renderCelda(item, field, activa))}
                        {editable && (
                          <td className="hab-col-chevron">
                            <ChevronRight
                              size={16}
                              className={`hab-chevron ${activa ? 'hab-chevron-activo' : ''}`}
                              aria-hidden="true"
                            />
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <footer className="hab-table-footer">
            <span aria-live="polite">
              Mostrando {datos.length} {datos.length === 1 ? 'período' : 'períodos'}
            </span>
            {hayFiltros && <span className="hab-footer-filtros">Filtros aplicados</span>}
          </footer>
        </>
      )}
    </section>
  );
};

export default ListarHabilitaciones;
