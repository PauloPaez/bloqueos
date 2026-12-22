import React, { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import { Modal } from 'react-bootstrap';
import {
  CalendarDays,
  CalendarPlus,
  CircleAlert,
  LockKeyhole,
  LockKeyholeOpen,
  PencilLine,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  usePatchHabilitacionesMutation,
  usePostHabilitacionesMutation,
  useReabrirHabilitacionMutation,
} from '../../store/apiSlice';
import { resetModulo, setModuloState } from '../../store/appSlice';
import { PERIODOS, esClavePeriodoValida, separarPeriodo } from '../../common/periodos';
import { formularioCampos } from './FormularioEditar';
import { separadoresFormulario } from './formularioSeparadores';
import { obtenerCamposAValidar } from './camposValidacion';
import {
  convertirFecha,
  formatearEntradaFecha,
  formatearFecha,
  hoyEnArgentina,
} from './fechas';
import EstadoPeriodo from './EstadoPeriodo';

const obtenerDetalleError = (error, fallback) => {
  const detalle = error?.data?.detail;
  if (typeof detalle === 'string') return detalle;
  if (Array.isArray(detalle)) return detalle.map((item) => item.msg).join(' ');
  return fallback;
};

const construirValoresVacios = () => {
  const base = {};
  formularioCampos.forEach((field) => {
    if (field.placeholder === 'no_visible' || field.name === 'periodo') return;
    base[field.name] = field.type === 'checkbox' ? false : '';
  });
  return {
    habilitaciones: [base],
    mesPeriodo: '',
    anioPeriodo: '',
  };
};

const construirValoresDesdeFila = (fila) => {
  const partes = separarPeriodo(fila.periodo);
  const base = {};
  formularioCampos.forEach((field) => {
    if (field.placeholder === 'no_visible' || field.name === 'periodo') return;
    if (field.type === 'date') {
      base[field.name] = formatearFecha(fila[field.name]);
    } else if (field.type === 'checkbox') {
      base[field.name] = Boolean(fila[field.name]);
    } else {
      base[field.name] = fila[field.name] ?? '';
    }
  });
  return {
    habilitaciones: [base],
    mesPeriodo: partes ? partes.clave : '',
    anioPeriodo: partes ? partes.anio : '',
  };
};

const CampoFecha = ({ id, label, placeholder, value, disabled, min, onChange }) => {
  const pickerRef = useRef(null);

  const abrirCalendario = () => {
    const picker = pickerRef.current;
    if (picker?.showPicker) picker.showPicker();
    else picker?.click();
  };

  return (
    <div className="hab-date-picker">
      <input
        id={id}
        type="text"
        inputMode="numeric"
        maxLength={10}
        placeholder={placeholder || 'dd/mm/aaaa'}
        className="form-control hab-control hab-date-input"
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(formatearEntradaFecha(event.target.value))}
      />
      <input
        type="date"
        className="hab-date-native"
        tabIndex={-1}
        aria-hidden="true"
        min={min}
        disabled={disabled}
        ref={pickerRef}
        value={convertirFecha(value)}
        onChange={(event) => onChange(formatearFecha(event.target.value))}
      />
      <button
        type="button"
        className="hab-date-button"
        disabled={disabled}
        onClick={abrirCalendario}
        aria-label={`Elegir ${label.toLowerCase()}`}
      >
        <CalendarDays size={16} aria-hidden="true" />
      </button>
    </div>
  );
};

const EditarHabilitaciones = ({
  panelRef,
  protegerCambios = (accion) => accion(),
  onCambiosSinGuardar,
  onOcupadoChange,
}) => {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.acceso.user);
  const filaSeleccionada = useSelector((state) => state.modulos.habilitaciones).datos;

  const esEdicion = Boolean(filaSeleccionada?.id);
  const estaCerrado = Boolean(filaSeleccionada?.cerrado);
  const estaInactivo = esEdicion && filaSeleccionada?.activo === false;
  const soloLectura = estaCerrado || estaInactivo;
  const codigoPeriodo = filaSeleccionada?.periodo || '';

  const [postHabilitaciones, { isLoading: cargando }] = usePostHabilitacionesMutation();
  const [patchHabilitaciones, { isLoading: actualizando }] = usePatchHabilitacionesMutation();
  const [reabrirHabilitacion, { isLoading: reabriendo }] = useReabrirHabilitacionMutation();

  const cargaEnCurso = useRef(false);
  const [eliminando, setEliminando] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [modalActivo, setModalActivo] = useState(null); // 'reabrir' | 'eliminar' | null
  const [codigoConfirmacion, setCodigoConfirmacion] = useState('');

  const ocupado = cargando || actualizando || reabriendo || eliminando;

  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    formState: { isDirty },
  } = useForm({
    defaultValues: construirValoresVacios(),
  });

  useEffect(() => {
    dispatch(resetModulo({ modulo: 'habilitaciones' }));
  }, [dispatch]);

  useEffect(() => {
    setErrorCarga('');
    setModalActivo(null);
    setCodigoConfirmacion('');
    reset(filaSeleccionada?.id ? construirValoresDesdeFila(filaSeleccionada) : construirValoresVacios());
  }, [filaSeleccionada, reset]);

  useEffect(() => {
    onCambiosSinGuardar?.(!soloLectura && isDirty);
  }, [isDirty, soloLectura, onCambiosSinGuardar]);

  useEffect(() => {
    onOcupadoChange?.(ocupado);
  }, [ocupado, onOcupadoChange]);

  // Limpia el aviso de error apenas el usuario modifica cualquier campo.
  useEffect(() => {
    const subscription = watch((_valores, info) => {
      if (info?.name) setErrorCarga('');
    });
    return () => subscription.unsubscribe();
  }, [watch]);

  const camposVisibles = formularioCampos.filter((field) => {
    if (field.placeholder === 'no_visible') return false;
    if (['activo', 'cerrado'].includes(field.name) && !esEdicion) return false;
    return true;
  });

  const controlDatosFormulario = (habilitaciones) => {
    const camposAValidar = obtenerCamposAValidar();
    return camposAValidar.some((fieldName) => {
      const value = habilitaciones[fieldName];
      return value === undefined || value === null || value === '';
    });
  };

  const onSubmit = async (data) => {
    if (cargaEnCurso.current || soloLectura) return;
    setErrorCarga('');

    try {
      const { mesPeriodo, anioPeriodo } = data;
      const anioTexto = String(anioPeriodo ?? '').trim();

      // El período solo se define al crear; PERIODOAA representa años 2000 a 2099.
      if (!esEdicion && (!esClavePeriodoValida(mesPeriodo) || !/^20\d{2}$/.test(anioTexto))) {
        setErrorCarga('Seleccioná el mes o aguinaldo e ingresá un año entre 2000 y 2099.');
        return;
      }

      const origen = data.habilitaciones?.[0];
      if (!origen) {
        setErrorCarga('Completá los datos del formulario.');
        return;
      }

      const habilitaciones = { ...origen };
      if (typeof habilitaciones.rol === 'string') {
        habilitaciones.rol = habilitaciones.rol.trim();
      }

      // Valida y convierte todos los campos de fecha visibles de dd/mm/aaaa a YYYY-MM-DD.
      for (const field of camposVisibles) {
        if (field.type !== 'date') continue;
        const textoFecha = String(habilitaciones[field.name] ?? '').trim();
        if (!textoFecha) {
          habilitaciones[field.name] = '';
          continue;
        }
        const fechaIso = convertirFecha(textoFecha);
        if (!fechaIso) {
          setErrorCarga('Ingresá fechas válidas en formato dd/mm/aaaa.');
          return;
        }
        habilitaciones[field.name] = fechaIso;
      }

      if (!habilitaciones.fecha_cierre || !habilitaciones.hora_cierre) {
        setErrorCarga('Indicá la fecha y la hora de cierre de la habilitación.');
        return;
      }

      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(habilitaciones.hora_cierre)) {
        setErrorCarga('La hora de cierre debe tener formato HH:MM.');
        return;
      }

      if (controlDatosFormulario(habilitaciones)) {
        setErrorCarga('Completá todos los campos obligatorios del formulario.');
        return;
      }

      const fechaAnterior = filaSeleccionada?.fecha_cierre?.split('T')[0] ?? '';
      const fechaCambiada = !esEdicion || habilitaciones.fecha_cierre !== fechaAnterior;
      if (fechaCambiada && habilitaciones.fecha_cierre < hoyEnArgentina()) {
        setErrorCarga('La fecha de cierre no puede ser anterior a hoy.');
        return;
      }

      const habilitacionesData = {
        ...habilitaciones,
        empresa: user.empresa,
        login: user.login,
      };

      cargaEnCurso.current = true;

      if (esEdicion) {
        delete habilitacionesData.periodo;
        delete habilitacionesData.cerrado;
        delete habilitacionesData.activo;
        // No reenviar una fecha histórica sin cambios al editar otro campo.
        if (!fechaCambiada) delete habilitacionesData.fecha_cierre;

        await patchHabilitaciones({
          id: filaSeleccionada.id,
          ...habilitacionesData,
        }).unwrap();

        const filaActualizada = { ...filaSeleccionada, ...habilitaciones };
        dispatch(setModuloState({
          modulo: 'habilitaciones',
          nuevosDatos: { datos: filaActualizada, estadoEdicion: true },
        }));
        reset(construirValoresDesdeFila(filaActualizada));
        toast.success(`Cambios guardados en ${codigoPeriodo}.`);
      } else {
        const periodo = `${mesPeriodo}${anioTexto.slice(-2)}`;
        const resultado = await postHabilitaciones({
          ...habilitacionesData,
          periodo,
          activo: true,
        }).unwrap();

        toast.success(`Período ${resultado?.periodo || periodo} creado.`, {
          description: resultado?.cantidad != null
            ? `Se cargaron ${resultado.cantidad.toLocaleString('es-AR')} acreditaciones.`
            : 'Acreditaciones cargadas y habilitación registrada correctamente.',
        });
        reset(construirValoresVacios());
      }
    } catch (error) {
      console.error('Error al enviar datos:', error);
      setErrorCarga(
        obtenerDetalleError(
          error,
          'No se pudo confirmar el guardado. Revisá el listado antes de reintentar.',
        ),
      );
    } finally {
      cargaEnCurso.current = false;
    }
  };

  const limpiarSeleccion = () => {
    setErrorCarga('');
    dispatch(resetModulo({ modulo: 'habilitaciones' }));
    reset(construirValoresVacios());
  };

  const limpiarFormulario = () => {
    setErrorCarga('');
    reset(construirValoresVacios());
  };

  const handleConfirmarReabrir = async () => {
    if (!filaSeleccionada?.id || reabriendo) return;
    setErrorCarga('');
    try {
      const resultado = await reabrirHabilitacion(filaSeleccionada.id).unwrap();
      setModalActivo(null);
      const filaReabierta = { ...filaSeleccionada, cerrado: false };
      dispatch(setModuloState({
        modulo: 'habilitaciones',
        nuevosDatos: { datos: filaReabierta, estadoEdicion: true },
      }));
      toast.success(
        resultado?.message || `Período ${codigoPeriodo} reabierto. Actualizá la fecha de cierre si venció.`,
      );
    } catch (error) {
      setModalActivo(null);
      setErrorCarga(
        obtenerDetalleError(error, 'No se pudo reabrir el período. Reintentá la operación.'),
      );
    }
  };

  const textoConfirmacion = codigoPeriodo || 'ELIMINAR';
  const codigoCoincide =
    codigoConfirmacion.trim().toUpperCase() === textoConfirmacion.toUpperCase();

  const handleConfirmarEliminar = async () => {
    if (!filaSeleccionada?.id || estaCerrado || estaInactivo || !codigoCoincide || eliminando) return;
    setErrorCarga('');
    setEliminando(true);
    try {
      await patchHabilitaciones({
        id: filaSeleccionada.id,
        activo: false,
        empresa: user.empresa,
        login: user.login,
      }).unwrap();
      setModalActivo(null);
      setCodigoConfirmacion('');
      dispatch(resetModulo({ modulo: 'habilitaciones' }));
      reset(construirValoresVacios());
      toast.success(`Carga de ${codigoPeriodo} eliminada.`, {
        description: 'La habilitación quedó desactivada. Podés volver a crear el período para recargar los archivos.',
      });
    } catch (error) {
      setModalActivo(null);
      setErrorCarga(
        obtenerDetalleError(error, 'No se pudo eliminar la carga del período. Reintentá la operación.'),
      );
    } finally {
      setEliminando(false);
    }
  };

  const IconoCabecera = soloLectura ? LockKeyhole : esEdicion ? PencilLine : CalendarPlus;
  const tituloCabecera = soloLectura
    ? 'Detalle del período'
    : esEdicion
      ? 'Editar período'
      : 'Nuevo período';

  return (
    <>
      <section className="hab-card" aria-labelledby="hab-panel-titulo">
        <div className="hab-card-header">
          <span className="hab-card-icon" aria-hidden="true">
            <IconoCabecera size={18} />
          </span>
          <h2 id="hab-panel-titulo" ref={panelRef} tabIndex={-1} className="hab-card-title">
            {tituloCabecera}
          </h2>
          {esEdicion && (
            <div className="ms-auto">
              <EstadoPeriodo cerrado={estaCerrado} activo={filaSeleccionada?.activo} />
            </div>
          )}
        </div>

        <form className="hab-form-body" onSubmit={handleSubmit(onSubmit)} noValidate>
          {cargando && (
            <div className="alert alert-info mb-0" role="status">
              Descargando y cargando acreditaciones desde el SFTP. La operación puede tardar varios
              minutos. Esperá el resultado antes de cerrar esta pantalla.
            </div>
          )}

          <fieldset className="hab-fieldset" disabled={ocupado || soloLectura}>
            <div className="hab-form-grid">
              {camposVisibles.map((field) => {
                const separador = separadoresFormulario.find((s) => s.before === field.name);
                const claseCampo = [
                  'hab-field',
                  field.name === 'fecha_cierre' && 'hab-field-cierre-fecha',
                  field.name === 'hora_cierre' && 'hab-field-cierre-hora',
                ]
                  .filter(Boolean)
                  .join(' ');
                const campoId = `hab-${field.name}`;

                return (
                  <React.Fragment key={field.name}>
                    {separador && (
                      <div className="hab-separator">
                        <hr />
                        {separador.label && (
                          <div className="hab-separator-label">{separador.label}</div>
                        )}
                      </div>
                    )}

                    {field.name === 'periodo' || field.type === 'periodo' ? (
                      <div className="hab-field hab-periodo-grid">
                        <div className="hab-field-inner">
                          <label className="hab-label" htmlFor="habilitaciones-mes">
                            Mes / Aguinaldo
                          </label>
                          <select
                            id="habilitaciones-mes"
                            className="form-select hab-control"
                            disabled={esEdicion}
                            {...register('mesPeriodo')}
                          >
                            <option value="">Seleccionar</option>
                            {PERIODOS.map(({ clave, etiqueta }) => (
                              <option key={clave} value={clave}>
                                {etiqueta}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="hab-field-inner">
                          <label className="hab-label" htmlFor="habilitaciones-anio">
                            Año
                          </label>
                          <Controller
                            name="anioPeriodo"
                            control={control}
                            render={({ field: { value, onChange } }) => (
                              <input
                                id="habilitaciones-anio"
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                placeholder="AAAA"
                                className="form-control hab-control"
                                disabled={esEdicion || ocupado || soloLectura}
                                value={value ?? ''}
                                onChange={(event) =>
                                  onChange(event.target.value.replace(/\D/g, '').slice(0, 4))
                                }
                              />
                            )}
                          />
                        </div>
                      </div>
                    ) : field.type === 'date' ? (
                      <div className={claseCampo}>
                        <label className="hab-label" htmlFor={campoId}>
                          {field.label}
                        </label>
                        <Controller
                          name={`habilitaciones.0.${field.name}`}
                          control={control}
                          render={({ field: { value, onChange } }) => (
                            <CampoFecha
                              id={campoId}
                              label={field.label}
                              placeholder={field.placeholder}
                              value={value}
                              disabled={Boolean(field.disabled) || ocupado || soloLectura}
                              min={field.name === 'fecha_cierre' ? hoyEnArgentina() : undefined}
                              onChange={onChange}
                            />
                          )}
                        />
                      </div>
                    ) : field.type === 'select' ? (
                      <div className={claseCampo}>
                        <label className="hab-label" htmlFor={campoId}>
                          {field.label}
                        </label>
                        <select
                          id={campoId}
                          className="form-select hab-control"
                          disabled={Boolean(field.disabled)}
                          {...register(`habilitaciones.0.${field.name}`)}
                        >
                          <option value="">Seleccione {field.label.toLowerCase()}</option>
                          {(field.options || []).map((opcion) => (
                            <option key={opcion} value={opcion}>
                              {opcion}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : field.type === 'checkbox' ? (
                      <div className={`${claseCampo} hab-switch-row`}>
                        <label className="hab-label" htmlFor={campoId}>
                          {field.label}
                        </label>
                        <input
                          id={campoId}
                          type="checkbox"
                          className="form-check-input hab-switch"
                          disabled={Boolean(field.disabled)}
                          {...register(`habilitaciones.0.${field.name}`)}
                        />
                      </div>
                    ) : (
                      <div className={claseCampo}>
                        <label className="hab-label" htmlFor={campoId}>
                          {field.label}
                        </label>
                        <input
                          id={campoId}
                          type={field.type === 'list' ? 'text' : field.type}
                          className="form-control hab-control"
                          placeholder={field.placeholder !== 'no_visible' ? field.placeholder : undefined}
                          disabled={Boolean(field.disabled)}
                          {...register(`habilitaciones.0.${field.name}`)}
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </fieldset>

          {errorCarga && (
            <p className="hab-error" role="alert">
              {errorCarga}
            </p>
          )}

          <div className="hab-form-footer">
            {estaInactivo ? (
              <>
                <p className="hab-footer-note">
                  Esta habilitación fue desactivada y no se puede modificar.
                </p>
                <button
                  type="button"
                  className="btn btn-outline-dark hab-btn-outline w-100"
                  disabled={ocupado}
                  onClick={limpiarSeleccion}
                >
                  Volver a nuevo período
                </button>
              </>
            ) : estaCerrado ? (
              <>
                <p className="hab-footer-note">
                  Los datos de un período cerrado son definitivos. Si sus acreditaciones siguen
                  cargadas, podés reabrirlo para hacer correcciones.
                </p>
                <div className="hab-form-actions">
                  <button
                    type="button"
                    className="btn btn-outline-dark hab-btn-outline"
                    disabled={ocupado}
                    onClick={limpiarSeleccion}
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    className="btn btn-dark hab-btn-primary hab-btn-grow"
                    disabled={ocupado}
                    onClick={() => setModalActivo('reabrir')}
                  >
                    <LockKeyholeOpen size={16} aria-hidden="true" />
                    {reabriendo ? 'Reabriendo…' : 'Reabrir período'}
                  </button>
                </div>
              </>
            ) : (
              <div className="hab-form-actions">
                <button
                  type="button"
                  className="btn btn-outline-dark hab-btn-outline"
                  disabled={ocupado}
                  onClick={() =>
                    protegerCambios(esEdicion ? limpiarSeleccion : limpiarFormulario)
                  }
                >
                  {!esEdicion && <RotateCcw size={15} aria-hidden="true" />}
                  {esEdicion ? 'Cancelar' : 'Limpiar'}
                </button>
                <button
                  type="submit"
                  className="btn btn-dark hab-btn-primary hab-btn-grow"
                  disabled={ocupado || (esEdicion && !isDirty)}
                  title={esEdicion && !isDirty ? 'No hay cambios para guardar' : undefined}
                >
                  {esEdicion ? <Save size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                  {cargando
                    ? 'Cargando acreditaciones…'
                    : actualizando
                      ? 'Guardando…'
                      : esEdicion
                        ? 'Guardar cambios'
                        : 'Crear período'}
                </button>
              </div>
            )}
          </div>
        </form>

        {esEdicion && !soloLectura && (
          <div className="hab-danger-zone">
            <button
              type="button"
              className="hab-danger-link"
              disabled={ocupado}
              onClick={() => {
                setCodigoConfirmacion('');
                setModalActivo('eliminar');
              }}
            >
              <Trash2 size={16} aria-hidden="true" />
              Eliminar carga del período
            </button>
            <p className="hab-danger-description">
              Desactiva la habilitación de {codigoPeriodo}. No se podrá operar ni cerrar en
              Acreditaciones y deberás volver a crear el período para descargar los archivos
              nuevamente.
            </p>
          </div>
        )}
      </section>

      <Modal
        show={modalActivo === 'reabrir'}
        onHide={() => !reabriendo && setModalActivo(null)}
        backdrop={reabriendo ? 'static' : true}
        keyboard={!reabriendo}
        centered
        contentClassName="hab-modal-content"
        aria-labelledby="hab-reabrir-titulo"
      >
        <Modal.Body className="hab-modal-body">
          <h3 id="hab-reabrir-titulo" className="hab-modal-title">
            ¿Reabrir {codigoPeriodo}?
          </h3>
          <p className="hab-modal-description">
            Solo se puede reabrir si las acreditaciones de {codigoPeriodo} siguen cargadas en
            Acreditaciones. Al reabrir, se eliminarán los archivos TXT generados y el histórico de
            bloqueados de este cierre, conservando las acreditaciones actuales para corregirlas y
            volver a cerrar. Recordá actualizar la fecha de cierre si el plazo ya venció.
          </p>
          <div className="hab-modal-footer">
            <button
              type="button"
              className="btn btn-outline-dark hab-btn-outline"
              disabled={reabriendo}
              onClick={() => setModalActivo(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-dark hab-btn-primary"
              disabled={reabriendo}
              onClick={handleConfirmarReabrir}
            >
              {reabriendo ? 'Reabriendo…' : 'Reabrir período'}
            </button>
          </div>
        </Modal.Body>
      </Modal>

      <Modal
        show={modalActivo === 'eliminar'}
        onHide={() => !eliminando && setModalActivo(null)}
        backdrop={eliminando ? 'static' : true}
        keyboard={!eliminando}
        centered
        contentClassName="hab-modal-content"
        aria-labelledby="hab-eliminar-titulo"
      >
        <Modal.Body className="hab-modal-body">
          <h3 id="hab-eliminar-titulo" className="hab-modal-title hab-modal-title-danger">
            <CircleAlert size={20} className="hab-modal-danger-icon" aria-hidden="true" />
            ¿Eliminar {codigoPeriodo}?
          </h3>
          <p className="hab-modal-description">
            Se desactivará la habilitación de {codigoPeriodo}
            {filaSeleccionada?.rol ? ` (${filaSeleccionada.rol})` : ''} y dejará de estar
            disponible para operar o cerrar en Acreditaciones. Esta acción no se puede revertir.
            Si volvés a crear el período, se descargarán nuevamente los
            archivos del SFTP y se reemplazarán las acreditaciones cargadas.
          </p>
          <div className="hab-modal-confirm-field">
            <label htmlFor="hab-confirm-codigo" className="hab-label">
              Escribí <strong>{textoConfirmacion}</strong> para confirmar.
            </label>
            <input
              id="hab-confirm-codigo"
              type="text"
              autoComplete="off"
              className="form-control hab-control"
              placeholder={textoConfirmacion}
              value={codigoConfirmacion}
              disabled={eliminando}
              onChange={(event) => setCodigoConfirmacion(event.target.value)}
            />
          </div>
          <div className="hab-modal-footer">
            <button
              type="button"
              className="btn btn-outline-dark hab-btn-outline"
              disabled={eliminando}
              onClick={() => setModalActivo(null)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-danger hab-btn-danger"
              disabled={!codigoCoincide || eliminando}
              onClick={handleConfirmarEliminar}
            >
              {eliminando ? 'Eliminando…' : 'Eliminar'}
            </button>
          </div>
        </Modal.Body>
      </Modal>
    </>
  );
};

export default EditarHabilitaciones;
