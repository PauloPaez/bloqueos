**Cambios implementados para motivos**
- El campo motivo del modal de escuelas solo se habilita cuando bloqueo está activo.
- Se agregó la edición de fecha_baja mediante calendario.
- La fecha se muestra en formato dd/mm/yyyy.
- La fecha es opcional según la configuración del motivo.
- Se agregó lleva_fecha al modelo de motivos.
- Los motivos existentes sin ese campo se consideran automáticamente como lleva_fecha=false.
- Si un motivo requiere fecha, el backend valida que fecha_baja esté completa.
- Si el motivo no requiere fecha, la fecha se limpia automáticamente.
**Bloqueo masivo por DNI**
**Para los motivos “Baja por jubilación” y “Baja por fallecimiento”:**
- Se muestra la opción para bloquear todos los padrones activos correspondientes al DNI.
- Se solicita confirmación antes de ejecutar la acción.
- Se actualizan todos los registros activos del mismo DNI.
- Se sobrescriben el motivo y la fecha elegidos.
- Los registros inactivos no se modifican.
- Se informa la cantidad de registros actualizados.
**Padrón**
- Se agregó el campo DV Padrón al modal.
- El padrón y su dígito verificador se muestran combinados, por ejemplo: 463359/4.
- Los campos Padrón y DV Padrón quedaron bloqueados para edición.
Exportación de documentos
- Excel y DOCX ahora agregan la fecha al motivo únicamente cuando el motivo tiene lleva_fecha=true.
- Se eliminó la lógica fija que dependía del texto "baja".
- La configuración de motivos se carga antes de generar los documentos y se reutiliza en el formateador común.
**Actualización automática de motivos**
- Se corrigió el websocket de motivos.
- El listado de motivos ahora se actualiza automáticamente después de crear o modificar un motivo, sin tener que volver a aplicar el filtro.
**Corrección de valores booleanos**
- Se corrigió el caso en que bloquear_todos_padrones_dni se enviaba como null.
- Ahora se envía como false cuando no está seleccionado, sin alterar otros campos como activo.
*Nota: los cambios relacionados con el botón para desbloquear todos los padrones por DNI quedaron guardados en un stash y no forman parte de la implementación activa actual.*

**Carga de acreditaciones desde Habilitaciones**

- Grabar (POST) valida el período y el cierre manual del último período activo, descarga por SFTP, genera el JSON, importa y registra la habilitación al final. Actualizar (PATCH/PUT) no ejecuta los scripts.
- Los períodos se comparan con las habilitaciones activas registradas; no se aceptan períodos iguales o anteriores. Los documentos de una carga parcial en `Escuelas` no definen un período completado. La fecha de cierre no cierra automáticamente un período.
- El cierre manual se realiza desde el listado de escuelas, para el único período mostrado en la tabla. El backend comprueba que tenga acreditaciones activas y una única habilitación activa. La edición se permite hasta la fecha y hora de `fecha_cierre` y `hora_cierre`, según la hora de Argentina; después se bloquea. Las habilitaciones antiguas sin `hora_cierre` siguen vigentes hasta el final del día de `fecha_cierre`. Un período abierto puede cerrarse incluso después de vencer el plazo; sin fecha de cierre no se permite editar ni cerrar.
- Una habilitación cerrada puede reabrirse desde su formulario en Habilitaciones únicamente si sus acreditaciones siguen cargadas en `Escuelas`, que contiene un solo período. Si no lo están, el backend rechaza la reapertura y conserva el cierre, histórico y TXT. Al reabrir se borran los TXT y el histórico y, al final, las marcas del cierre; el período queda abierto para corregir los datos disponibles y, al volver a cerrarlo, se generan artefactos nuevos. Usa el candado `reservar_padrones`. Si falla a mitad de camino, el período sigue cerrado, puede haber perdido parte de sus TXT o histórico, y se resuelve reintentando. Con SFTP activo, borra los `BLOQUEO-*.PERIODO.txt` de `/datos/PERIODO/Bloqueos/ESCU/`; si esa carpeta no existe, no hace nada.
- Habilitaciones permite modificar los datos de un período abierto, salvo `periodo`, que nunca cambia después de crearse. PATCH/PUT rechazan cambios de `cerrado`; ese estado solo lo cambian la acción de cierre de escuelas y la reapertura. Los datos de un período cerrado son definitivos: PATCH/PUT rechazan cualquier cambio, incluida la desactivación, y para modificarlos hay que reabrirlo. El cierre copia las acreditaciones activas bloqueadas a `BloqueadosHistoricos` y verifica su cantidad antes de marcar la habilitación como cerrada. No modifica las acreditaciones de `Escuelas`.
- `reservar_padrones` impide que una carga, un cierre o una reapertura corran a la vez, con un candado en memoria (`asyncio.Lock`). Se libera al terminar, también si la operación falla, y desaparece si el proceso se corta, así que siempre se puede reintentar. **Requiere que el backend corra con un solo proceso:** con varios workers cada uno tendría su propio candado y las operaciones podrían pisarse.
- La importación valida todo el JSON, vacía los documentos de `Escuelas` con `delete_many({})` e inserta por lotes de 10.000. Se conservan los índices y opciones; no se crea ni renombra una colección temporal.
- Después de confirmar la importación y el registro de la habilitación, se eliminan únicamente las fuentes y el JSON locales de ese período, antes de liberar el candado. Si la carga falla, los archivos se conservan. Si falla una eliminación, se registra el error y se continúa con los demás archivos, sin informar la carga como fallida. No se borran archivos remotos ni se limpian automáticamente períodos anteriores.
- Durante la inserción `Escuelas` puede estar vacía o parcial. Una carga incompleta no debe utilizarse para trabajar con acreditaciones. El candado impide otra carga, pero no bloquea por sí sola las consultas o ediciones de escuelas.
- Si la carga falla, la habilitación no queda registrada y se resuelve reintentando desde la pantalla: se vuelven a descargar los archivos y la importación vacía `Escuelas` antes de insertar, sin duplicar documentos.
- La solicitud permanece abierta hasta terminar. El servidor o proxy debe permitir la duración de descarga, generación e importación. No se configuró ningún proxy desde este cambio.
- Los cierres nuevos guardan `historico_generado`, `cantidad_bloqueadas` y `fecha_cierre_real` en la habilitación. Si no hay bloqueados, se registra cantidad cero. Los períodos cerrados antes de esta implementación no generan un histórico automáticamente.

**TXT por archivo de origen al cerrar**

- Se quitó el botón Descargar TXT y el endpoint que reunía todos los bloqueados en un solo archivo. DOCX y Excel siguen disponibles.
- Cerrar período selecciona todos los registros de `Escuelas` con el período solicitado, `activo: true` y `bloqueo: true`, sin paginación ni filtros de pantalla. Esa misma lista se usa para los TXT y el histórico.
- Se genera un TXT por `tipo_archivo` que tenga bloqueados. Ejemplo: `BLOQUEO-TIAC188517.OCTUBRE26.txt`. Mantiene el formato anterior: un padrón con su dígito verificador, sin `/`, por línea, en UTF-8 y sin cabecera. No se generan archivos vacíos ni se eliminan duplicados.
- **El destino activo es SFTP:** usa el mismo servidor y credenciales de descarga, con la ruta absoluta `/datos/PERIODO/Bloqueos/ESCU/`, independientemente de `SFTP_DIR_REMOTO`. Exige que `/datos/PERIODO/` exista y crea únicamente las subcarpetas faltantes de salida. Solo trabaja en esa ruta del servidor.
- **Respaldo local:** si SFTP falla en producción, se vuelve al destino local `<raíz del repositorio>/datos/PERIODO/Bloqueos/ESCU/`, que no abre SFTP ni lee sus credenciales. Los archivos de `datos/` están excluidos de Git. El código está marcado con `DESTINO LOCAL DE RESPALDO` en `utils/padrones/archivosCierre.py` y se elimina cuando se confirme que SFTP funciona en producción.
- Para volver al respaldo local, reemplazar al final de `archivosCierre.py` las asignaciones `guardar_txt_cierre = guardar_txt_sftp` y `descartar_txt_cierre = descartar_txt_sftp` por `guardar_txt_local_prueba` y `descartar_txt_local_prueba`, y ajustar el aviso de `front/src/components/Escuelas/CierrePeriodo.jsx`, que menciona el servidor SFTP.
- Con el período abierto, cualquier `BLOQUEO-*.PERIODO.txt` de la carpeta es inválido: ambos destinos lo borran y después crean los nuevos en modo exclusivo. Los archivos de otros períodos o con otros nombres no se tocan. Sin bloqueados no se escribe ni se borra nada. El período se marca cerrado después de completar los TXT y el histórico. Sin bloqueados, cierra con cantidad cero y sin TXT.
- Si el cierre falla, el período sigue abierto y se resuelve reintentando. Se intentan borrar los TXT creados por ese intento; las carpetas vacías pueden permanecer. Si un TXT no se pudo borrar, el reintento lo reemplaza. MongoDB y el destino de archivos no comparten una transacción: si el cierre se guardó pero falló después, se resuelve reabriendo y volviendo a cerrar.

**Consulta de bloqueados históricos**

- `GET /bloqueados-historicos/?page=1&page_size=10` lista los cierres con histórico confirmado, incluidos los de cantidad cero y los de habilitaciones luego desactivadas.
- `GET /bloqueados-historicos/{habilitacion_id}/?page=1&page_size=10` muestra las copias de ese cierre con el formato del listado de acreditaciones (`escuelasSh`: importe, padrón y tipo de archivo formateados). Se usa el ID de la habilitación devuelto en el listado, no el nombre del período. Ambas consultas admiten hasta 100 registros por página. Este router no expone operaciones de escritura.
- Cada copia conserva los campos originales y agrega `escuela_id`, `habilitacion_id` y `fecha_cierre_real`. Su `_id` combina habilitación y acreditación para distinguir cierres. Se crea un índice en `habilitacion_id` para las consultas.
- Si falla la copia, la habilitación no se confirma como cerrada, se intentan borrar los TXT del intento y el histórico parcial, que no se muestra, se reemplaza al reintentar. Si ya está cerrado, no se vuelve a generar la copia ni se reenvían los TXT.
- Esta versión no agrega una transacción o un bloqueo compartido entre cierre y edición. La coordinación de operaciones simultáneas sigue pendiente; las validaciones previas de edición no cubren una escritura que ya estuviera en curso al comenzar el cierre.
- `fecha_cierre_real` se guarda en UTC y Mongo la devuelve sin zona; ambas consultas la marcan como UTC para que el navegador la muestre en hora local.
- La pantalla es `front/src/components/Historial/ListarBloqueadosHistoricos.jsx`: un desplegable con los cierres (empieza en el más reciente) y la tabla paginada de sus bloqueados, solo lectura, con botones para descargar el DOCX y el Excel del cierre elegido. Para habilitarla a un rol se carga en `Rutas` el componente `ListarBloqueadosHistoricos` con path `/Historial/ListarBloqueadosHistoricos`.
- `POST /generardoc/` y `POST /escuelas/generar-excel-bloqueados` aceptan `habilitacion_id` opcional. Con él usan todos los bloqueados copiados en ese cierre, solo si está confirmado, y el DOCX toma su fecha de pago; si no hay datos responden 404 y, si la cantidad de copias no coincide con `cantidad_bloqueadas`, no generan el archivo. Sin él siguen usando los bloqueados actuales de `Escuelas`.
