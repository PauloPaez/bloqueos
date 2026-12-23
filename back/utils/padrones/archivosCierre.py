import stat
from contextlib import contextmanager
from pathlib import Path

import paramiko
from utils.padrones.descargarPadrones import validar_periodo, variables_ambiente
from utils.padrones.periodos import sufijo_archivo_padron


class RecuperacionPendiente(RuntimeError):
    """Alguna escritura del intento no pudo deshacerse; requiere revisión manual."""


def borrar_creados(creados, borrar):
    errores = []
    for ruta in reversed(creados):
        try:
            borrar(ruta)
        except Exception as error:
            errores.append(f"{ruta}: {error}")
    if errores:
        raise RecuperacionPendiente("No se pudieron borrar archivos del intento: " + "; ".join(errores))


# INICIO DESTINO LOCAL DE RESPALDO: replica /datos dentro del repositorio.
# No consulta el .env ni abre una conexión SFTP. Se usa solo si SFTP falla en producción;
# eliminarlo cuando se confirme que SFTP funciona allí.
RAIZ_PRUEBA = Path(__file__).resolve().parents[3] / "datos"
PERMISOS_SALIDA = 0o777


@contextmanager
def guardar_txt_local_prueba(periodo, archivos):
    destino = RAIZ_PRUEBA / validar_periodo(periodo) / "Bloqueos" / "ESCU"
    creados = []
    try:
        if archivos:
            destino.mkdir(parents=True, exist_ok=True)
            destino.parent.chmod(PERMISOS_SALIDA)
            destino.chmod(PERMISOS_SALIDA)
            # Con el período abierto, cualquier TXT previo es inválido: se reemplaza por los nuevos.
            descartar_txt_local_prueba(periodo)
            for nombre, contenido in archivos.items():
                ruta = destino / nombre
                # xb garantiza que no sobrescribimos si el archivo aparece después del borrado.
                with ruta.open("xb") as salida:
                    creados.append(ruta)
                    salida.write(contenido)
                ruta.chmod(PERMISOS_SALIDA)
        yield [str(ruta) for ruta in creados]
    except BaseException:
        borrar_creados(creados, lambda ruta: ruta.unlink(missing_ok=True))
        raise


def descartar_txt_local_prueba(periodo):
    """Borra los TXT del cierre; si ya no están, no hace nada."""
    periodo = validar_periodo(periodo)
    sufijo = sufijo_archivo_padron(periodo)
    carpeta = RAIZ_PRUEBA / periodo / "Bloqueos" / "ESCU"
    for archivo in carpeta.glob(f"BLOQUEO-*.{sufijo}.txt"):
        archivo.unlink(missing_ok=True)
# FIN DESTINO LOCAL DE RESPALDO.


@contextmanager
def guardar_txt_sftp(periodo, archivos):
    """Destino activo del cierre: escribe los TXT en /datos/PERIODO/Bloqueos/ESCU del servidor."""
    if not archivos:
        yield []
        return
    periodo = validar_periodo(periodo)
    host, usuario, clave, _ = variables_ambiente()
    destino = f"/datos/{periodo}/Bloqueos/ESCU"
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    sftp = None
    creados = []
    try:
        ssh.connect(host, username=usuario, password=clave, timeout=15)
        sftp = ssh.open_sftp()
        sftp.get_channel().settimeout(30)
        # /datos/PERIODO debe existir: solo creamos sus carpetas de salida faltantes.
        try:
            info_periodo = sftp.stat(f"/datos/{periodo}")
        except FileNotFoundError:
            raise ValueError(f"No existe la carpeta /datos/{periodo} en el servidor SFTP.") from None
        if not stat.S_ISDIR(info_periodo.st_mode):
            raise ValueError(f"/datos/{periodo} en el servidor SFTP no es una carpeta.")
        for carpeta in (f"/datos/{periodo}/Bloqueos", destino):
            try:
                info = sftp.stat(carpeta)
            except FileNotFoundError:
                sftp.mkdir(carpeta)
                sftp.chmod(carpeta, PERMISOS_SALIDA)
            else:
                if not stat.S_ISDIR(info.st_mode):
                    raise ValueError(f"No es un directorio: {carpeta}")
        # Con el período abierto, cualquier TXT previo es inválido: se reemplaza por los nuevos.
        borrar_txt_remotos(sftp, destino, periodo)
        try:
            for nombre, contenido in archivos.items():
                ruta = f"{destino}/{nombre}"
                with sftp.open(ruta, "wx") as salida:
                    creados.append(ruta)
                    salida.write(contenido)
                sftp.chmod(ruta, PERMISOS_SALIDA)
                if sftp.stat(ruta).st_size != len(contenido):
                    raise RuntimeError(f"Tamaño remoto inesperado: {nombre}")
            yield creados
        except BaseException:
            borrar_creados(creados, sftp.remove)
            raise
    finally:
        # El envío ya fue verificado o revertido. Cerrar el canal no cambia su resultado.
        for conexion in (sftp, ssh):
            if conexion is not None:
                try:
                    conexion.close()
                except Exception as error:
                    print(f"ERROR al cerrar la conexión SFTP del cierre: {error}")


def borrar_txt_remotos(sftp, destino, periodo):
    """Borra solo los BLOQUEO-*.SUFIJO.txt de la carpeta del cierre; no toca otros archivos."""
    sufijo = sufijo_archivo_padron(periodo)
    for nombre in sftp.listdir(destino):
        if nombre.startswith("BLOQUEO-") and nombre.endswith(f".{sufijo}.txt"):
            sftp.remove(f"{destino}/{nombre}")


def descartar_txt_sftp(periodo):
    """Borra los TXT del cierre en el servidor; si la carpeta no existe, no hace nada ni la crea."""
    periodo = validar_periodo(periodo)
    host, usuario, clave, _ = variables_ambiente()
    destino = f"/datos/{periodo}/Bloqueos/ESCU"
    ssh = paramiko.SSHClient()
    ssh.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        ssh.connect(host, username=usuario, password=clave, timeout=15)
        sftp = ssh.open_sftp()
        sftp.get_channel().settimeout(30)
        try:
            borrar_txt_remotos(sftp, destino, periodo)
        except FileNotFoundError:
            pass  # El período nunca generó TXT en el servidor.
    finally:
        # Cerrar la conexión SSH también cierra el canal SFTP.
        ssh.close()


# DESTINO ACTIVO DEL CIERRE Y LA REAPERTURA: PRUEBA.
#Para usar SFTP solo asignar a las variables de abajo la llamada a: guardar_txt_sftp y descartar_txt_sftp 
# Si SFTP falla en producción, volver al respaldo local reemplazando las dos asignaciones
# por guardar_txt_local_prueba y descartar_txt_local_prueba (y el aviso de CierrePeriodo.jsx).
guardar_txt_cierre = guardar_txt_sftp
descartar_txt_cierre = descartar_txt_sftp
