import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import {
  useGetPeriodosHistoricosQuery,
  useGetBloqueadosHistoricosQuery,
} from "../../store/apiSlice";
import { API_BASE_URL } from "../../config/api";
import { descargarArchivo } from "../../common/descargarArchivo";
import { formularioCampos } from "../Escuelas/FormularioListar";
import Pagination from "../Pagination/Pagination";
import "../../common/tables.css";
import "./ListarBloqueadosHistoricos.css";

// Mismas columnas que el listado de acreditaciones, salvo Bloqueo (en el historial siempre es SI)
// y Período (ya se elige en el desplegable).
const columnas = formularioCampos.filter(
  (campo) => campo.placeholder !== "no_visible" && !["bloqueo", "periodo"].includes(campo.name)
);

// Importe y tipo de archivo se muestran con el formato que arma el backend, igual que en Acreditaciones.
const valorCelda = (item, campo) => {
  if (campo.name === "importe_acreditado") return item.importe_acreditado_formateado;
  if (campo.name === "tipo_archivo") return item.tipo_archivo_formateado;
  if (campo.type === "date" && item[campo.name]) return new Date(item[campo.name]).toLocaleDateString("es-ES");
  return item[campo.name];
};

// Documentos que se pueden descargar de un cierre. Son los mismos endpoints que usa Acreditaciones.
const documentos = [
  { nombre: "DOCX", ruta: "generardoc/", archivo: "bajas_acreditaciones_docx.zip" },
  { nombre: "EXCEL", ruta: "escuelas/generar-excel-bloqueados", archivo: "bajas_acreditaciones_excel.zip" },
];

// Botones de descarga de un cierre. Siempre envían su ID: sin él, el backend descargaría los bloqueados actuales.
const BotonesDescarga = ({ cierre }) => {
  const [descargando, setDescargando] = useState(null);

  const descargar = async ({ nombre, ruta, archivo }) => {
    setDescargando(nombre);
    try {
      await descargarArchivo({
        url: `${API_BASE_URL}${ruta}?habilitacion_id=${cierre.id}`,
        accept: "application/zip",
        nombrePorDefecto: archivo,
        mensajeError: `No se pudo generar el ${nombre}`,
      });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setDescargando(null);
    }
  };

  return (
    <div className="conjunto-botones">
      {documentos.map((documento) => (
        <button
          key={documento.nombre}
          type="button"
          className="btn btn-outline-dark schools-list-download"
          onClick={() => descargar(documento)}
          disabled={descargando !== null || cierre.cantidad_bloqueadas === 0}
        >
          <Download size={16} aria-hidden="true" />
          {descargando === documento.nombre ? "Generando..." : `Descargar ${documento.nombre}`}
        </button>
      ))}
    </div>
  );
};

// Bloqueados de un cierre, con su propia paginación.
const TablaBloqueados = ({ habilitacionId }) => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const { currentData: historico, isFetching, error } = useGetBloqueadosHistoricosQuery({
    habilitacionId,
    page,
    page_size: pageSize,
  }, { refetchOnMountOrArgChange: true });

  const cambiarTamanio = (tamanio) => {
    setPageSize(tamanio);
    setPage(1);
  };

  if (isFetching) {
    return (
      <div className="text-center my-4" role="status" aria-live="polite">
        <div className="spinner-border text-primary" aria-hidden="true" />
        <p className="mt-2">Buscando bloqueados...</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="alert alert-danger" role="alert">
        {error.data?.detail || "No se pudieron consultar los bloqueados del período."}
      </div>
    );
  }
  if (historico.data.length === 0) {
    return <div className="alert alert-info">En este cierre no hubo acreditaciones bloqueadas.</div>;
  }

  return (
    <div className="table-container-wrapper">
      <div className="table-container">
        <table className="sticky-table historial-tabla">
          <thead>
            <tr className="sticky-header">
              {columnas.map((campo) => (
                <th key={campo.name} className={campo.name === "importe_acreditado" ? "text-end" : undefined}>
                  {campo.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {historico.data.map((item) => (
              <tr key={item.id}>
                {columnas.map((campo) => (
                  <td key={campo.name} className={campo.name === "importe_acreditado" ? "text-end" : undefined}>
                    {valorCelda(item, campo) || "-"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        currentPage={page}
        totalItems={historico.total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={cambiarTamanio}
      />
    </div>
  );
};

const ListarBloqueadosHistoricos = () => {
  const [idElegido, setIdElegido] = useState("");
  // Pide datos nuevos cada vez que se entra: otro usuario pudo cerrar o reabrir un período.
  const { data: cierres, isLoading, error } = useGetPeriodosHistoricosQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  // Hasta que el usuario elija otro, se muestra el cierre más reciente (el backend los ordena por fecha de cierre).
  const habilitacionId = idElegido || cierres?.data[0]?.id;
  const cierreElegido = cierres?.data.find((cierre) => cierre.id === habilitacionId);

  return (
    <div>
      <header className="listado-header">
        <h1 className="listado-titulo">Historial de bloqueos</h1>
        {!error && cierreElegido && <BotonesDescarga cierre={cierreElegido} />}
      </header>

      {isLoading ? (
        <div className="text-center my-4" role="status" aria-live="polite">
          <div className="spinner-border text-primary" aria-hidden="true" />
          <p className="mt-2">Cargando períodos cerrados...</p>
        </div>
      ) : error ? (
        <div className="alert alert-danger" role="alert">
          {error.data?.detail || "No se pudieron consultar los períodos cerrados."}
        </div>
      ) : !habilitacionId ? (
        <div className="alert alert-info">Todavía no hay períodos cerrados con historial.</div>
      ) : (
        <>
          <div className="historial-selector">
            <label htmlFor="historial-cierre" className="form-label">Período cerrado</label>
            <select
              id="historial-cierre"
              className="form-select"
              value={habilitacionId}
              onChange={(e) => setIdElegido(e.target.value)}
            >
              {cierres.data.map((cierre) => (
                <option key={cierre.id} value={cierre.id}>
                  {cierre.periodo}
                  {" · cerrado el "}{new Date(cierre.fecha_cierre_real).toLocaleDateString("es-AR")}
                  {" · "}{cierre.cantidad_bloqueadas} {cierre.cantidad_bloqueadas === 1 ? "bloqueada" : "bloqueadas"}
                </option>
              ))}
            </select>
          </div>
          {/* key: al cambiar de cierre la tabla se crea de nuevo y vuelve a la página 1 */}
          <TablaBloqueados key={habilitacionId} habilitacionId={habilitacionId} />
        </>
      )}
    </div>
  );
};

export default ListarBloqueadosHistoricos;
