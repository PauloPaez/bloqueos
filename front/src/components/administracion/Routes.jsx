import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useSelector } from "react-redux";
import Navbar from "./Navbar";
// Importar todos los componentes
import ActualizarHabilitaciones from "../Habilitaciones/ActualizarHabilitaciones";
import ListarHabilitaciones from "../Habilitaciones/ListarHabilitaciones";
import ActualizarMotivos from "../Motivos/ActualizarMotivos";
import ListarMotivos from "../Motivos/ListarMotivos";
import ActualizarEscuelas from "../Escuelas/ActualizarEscuelas";
import ListarEscuelas from "../Escuelas/ListarEscuelas";
import ActualizarUsuarios from "./Usuarios/ActualizarUsuarios";
import ListarUsuarios from "./Usuarios/ListarUsuarios";
import ActualizarRoles from "./Roles/ActualizarRoles";
import ListarRoles from "./Roles/ListarRoles";
import ActualizarRutas from "./Rutas/ActualizarRutas";
import ListarRutas from "./Rutas/ListarRutas";
import ActualizarPersonas from "../Personas/ActualizarPersonas";
import ListarPersonas from "../Personas/ListarPersonas";
import ListarBloqueadosHistoricos from "../Historial/ListarBloqueadosHistoricos";
const ProtectedRoutes = () => {
  const accesos = useSelector((state) => state.acceso.user);

  // Si no hay accesos, redirige al login
  if (!accesos || !accesos.opciones || accesos.opciones.length === 0) {
    return <Navigate to="/login" />;
  }

  // Mapa de rutas a componentes
  const componentMap = {
    "/Habilitaciones/ActualizarHabilitaciones": ActualizarHabilitaciones,
    "/Habilitaciones/ListarHabilitaciones": ListarHabilitaciones,
    "/Motivos/ActualizarMotivos": ActualizarMotivos,
    "/Motivos/ListarMotivos": ListarMotivos,
    "/Escuelas/ActualizarEscuelas": ActualizarEscuelas,
    "/Escuelas/ListarEscuelas": ListarEscuelas,
    "/Usuarios/ActualizarUsuarios": ActualizarUsuarios,
    "/Usuarios/ListarUsuarios": ListarUsuarios,
    "/Roles/ActualizarRoles": ActualizarRoles,
    "/Roles/ListarRoles": ListarRoles,
    "/Rutas/ActualizarRutas": ActualizarRutas,
    "/Rutas/ListarRutas": ListarRutas,
    "/Personas/ActualizarPersonas": ActualizarPersonas,
    "/Personas/ListarPersonas": ListarPersonas,
    "/Historial/ListarBloqueadosHistoricos": ListarBloqueadosHistoricos,
  };

  return (
    <>
      {/* Navbar se renderiza solo una vez */}
      <Navbar />
      <Routes>
        {accesos.opciones.map((opcion) => {
          const Component = componentMap[opcion.path] || (() => <div>Página no encontrada</div>);
          const esListado = opcion.path.includes("/Listar");
          const element = esListado ? (
            <main className="listado-pagina">
              <Component />
            </main>
          ) : (
            <Component />
          );
          return <Route key={opcion.path} path={opcion.path} element={element} />;
        })}
        {/* Redirige a la primera ruta disponible si no se encuentra la ruta */}
        <Route
          path="*"
          element={<Navigate to={accesos.opciones[0]?.path || "/login"} />}
        />
      </Routes>
    </>
  );
};

export default ProtectedRoutes;
