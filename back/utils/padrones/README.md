# Carga de períodos y habilitaciones 17/12/2026

Documentación técnica del proceso de carga de un período de acreditaciones desde **Habilitaciones** hasta su importación en MongoDB (`Escuelas` y `Habilitaciones`).

La operación es **sincrónica de principio a fin**: cuando el usuario presiona **Grabar**, la petición `POST /habilitaciones/` permanece abierta hasta completar la validación, la descarga SFTP, el parseo, la carga en base de datos y la limpieza local.

---

## Módulos que intervienen

| Archivo | Responsabilidad |
|---|---|
| `front/src/components/Habilitaciones/EditarHabilitaciones.jsx` | Formulario de alta/edición, armado del código `MESAA`, validaciones de UI y control de envío único. |
| `front/src/store/apiSlice.jsx` | Mutación `postHabilitaciones` (`POST /habilitaciones/`) e invalidación de caché `["Habilitaciones", "Escuelas"]`. |
| `back/scripts/routers/habilitaciones.py` | Endpoint `POST /habilitaciones/`, mapeo de errores HTTP (400/500) y notificaciones por WebSocket. |
| `back/scripts/schemas/schemaHabilitaciones.py` | Schema `HabilitacionesCreate`: normaliza `periodo`, valida `fecha_cierre`/`hora_cierre` y fuerza `cerrado = False`. |
| `back/scripts/querys/habilitaciones.py` | Candado en memoria `reservar_padrones` (`asyncio.Lock`) e inserción en `Habilitaciones` (`add_habilitaciones`). |
| `back/utils/padrones/cargarHabilitacion.py` | Orquestador `crear_habilitacion_con_padron`, chequeo de cierre previo y limpieza posterior. |
| `back/utils/padrones/descargarPadrones.py` | Lectura de `back/.env`, conexión SFTP de solo lectura y descarga atómica en `datos/fuentes`. |
| `back/utils/padrones/prefijos.py` | Filtro `es_archivo_padron` (prefijos `SUAC` / `TIAC` y sufijo `.PERIODO`). |
| `back/utils/padrones/generar_padron_json.py` | Validación de archivos locales, parseo COBOL y escritura atómica de `datos/fuentes_formateadas/PERIODO.json`. |
| `back/utils/padrones/parsear.py` | Parser posicional de registros de ancho fijo de 128 caracteres (`LAYOUT`). |
| `back/utils/padrones/importPadron.py` | Validación cronológica y del JSON, reemplazo de `Escuelas` por lotes de 10.000 documentos. |

---

## Flujo paso a paso

```
Usuario (Grabar)
  │
  ▼
POST /habilitaciones/  ──► Validación Pydantic (HabilitacionesCreate)
  │
  ▼
reservar_padrones()    ──► Toma asyncio.Lock en memoria (impide cargas/cierres/reaperturas simultáneas)
  │
  ▼
validar_periodo_nuevo()     ──► ¿Período > último período en Habilitaciones activas?
verificar_cierre_anterior() ──► ¿Último período activo tiene cerrado = True?
  │
  ▼ (hilo separado: asyncio.to_thread)
descargar_archivos()   ──► SFTP get {SFTP_DIR_REMOTO}/{PERIODO}/B/SUAC*|TIAC*.{PERIODO} -> datos/fuentes/
generar_padron_json()  ──► Parseo COBOL (128 chars, latin1) -> datos/fuentes_formateadas/{PERIODO}.json
  │
  ▼
importar_padron()      ──► Valida JSON completo -> delete_many({}) en Escuelas -> insert_many en lotes de 10.000
  │
  ▼
add_habilitaciones()   ──► Inserta documento en Habilitaciones recién al final (cerrado: False, activo: True)
  │
  ▼
limpiar_archivos_procesados() ──► Borra fuentes SUAC/TIAC y JSON locales de ese período
  │
  ▼
WebSockets ("escuelas" y "habilitaciones") + HTTP 201
```

### 1. Envío desde el frontend
* En `EditarHabilitaciones.jsx`, al crear una habilitación nueva (`!filaSeleccionada?.id`), el usuario elige **Mes** (`ENERO`..`DICIEMBRE`, usando `SETIEMBRE`) y **Año** (`2000`–`2099`).
* Al presionar **Grabar**, `onSubmit` concatena mes + últimos 2 dígitos del año para generar `periodo` en formato `MESAA` (por ejemplo, `OCTUBRE26`).
* Valida en el cliente los campos obligatorios (`rol`, `fecha_pago`, `fecha_cierre`, `hora_cierre`) y que `fecha_cierre` no sea anterior al día actual en Argentina (`America/Argentina/Buenos_Aires`).
* Agrega `empresa`, `login` del usuario logueado y `activo: true`, deshabilita el formulario con `cargaEnCurso` / `cargando` para evitar dobles envíos y dispara `POST /habilitaciones/`.
* Actualizar una habilitación existente (`PATCH`/`PUT`) **no** ejecuta este proceso.

### 2. Por qué el backend acepta o rechaza el período
Antes de descargar nada, el período debe superar **cuatro controles**:

1. **Formato y fechas (`HabilitacionesCreate`):**
   * `normalizar_periodo` llama a `ordenar_periodo`, que exige patrón `[A-Z]+[0-9]{2}` con un mes válido y convierte `SEPTIEMBRE` en `SETIEMBRE`.
   * Valida `fecha_cierre >= hoy` (hora de Argentina), `hora_cierre` con formato `HH:MM` y fuerza `cerrado = False`.
2. **Exclusividad (`reservar_padrones`):**
   * Toma `candado_padrones` (`asyncio.Lock` en memoria). Si ya hay una carga, cierre o reapertura en curso, rechaza con `ValueError` (HTTP `400`).
   * **Requisito operativo:** el backend debe correr con **un solo proceso/worker**; con múltiples workers cada uno tendría su propio candado.
3. **Orden cronológico contra habilitaciones activas (`validar_periodo_nuevo`):**
   * Consulta `Habilitaciones.distinct("periodo", {"activo": True})`, ordena por `(año, mes)` con `ordenar_periodo` y verifica que el período nuevo sea **estrictamente posterior** al último registrado.
   * No mira `Escuelas` para decidir si un período ya existe: una carga parcial en `Escuelas` por un fallo previo no cuenta como período completado y debe poder reintentarse.
4. **Cierre manual del período anterior (`verificar_cierre_anterior`):**
   * Busca el período más reciente en `Habilitaciones` con `activo: True` y exige `cerrado: True`. Si el período anterior sigue abierto, rechaza la carga aunque su `fecha_cierre` ya haya pasado.

### 3. Cuándo y cómo descarga los archivos
Con todas las validaciones aprobadas, `crear_habilitacion_con_padron` ejecuta `preparar_archivos` en un hilo aparte (`asyncio.to_thread`):

* Lee `SFTP_HOST`, `SFTP_LOGIN`, `SFTP_PASSWORD` y `SFTP_DIR_REMOTO` desde `back/.env`.
* Se conecta por SSH/SFTP (`paramiko`, sin modificar nada en el servidor remoto) y lista `{SFTP_DIR_REMOTO}/{PERIODO}/B`.
* Selecciona únicamente archivos regulares (`S_ISREG`) con tamaño `> 0` que cumplan `es_archivo_padron` (empiezan con `SUAC` o `TIAC` y terminan en `.{PERIODO}`).
* Descarga en un `TemporaryDirectory` local verificando tamaño byte a byte (`ruta_local.stat().st_size == info.st_size`). Solo cuando **todos** descargaron bien, reemplaza `<raíz_repo>/datos/fuentes` (si falla el renombre, restaura la carpeta anterior).

### 4. Cuándo y cómo los procesa
Inmediatamente después de la descarga (dentro de `preparar_archivos`), llama a `generar_padron_json`:

* `validar_archivos` comprueba que existan archivos `SUAC`/`TIAC` válidos para el período y que no haya archivos ni subcarpetas inesperadas en `datos/fuentes`.
* Lee cada archivo con codificación `latin1` y parsea cada línea con `parsear_registro`:
  * Exige que la línea (sin `\r\n`) tenga exactamente **128 caracteres**.
  * Extrae los 26 campos del layout COBOL (`tipo_reg`, `cod_liquidacion`, `centro_pago`, fechas de pago, cuentas, `importe_acreditado`, `beneficiario_nombre`, `documento_nro`, `cuil`, `padron`, `padron_dv`, `cod_banco`, etc.).
* Agrega campos de aplicación: `tipo_archivo` (`archivo.stem`, ej. `TIAC188517`), `periodo`, `bloqueo: False`, `empresa`, `login`, `activo: True`, `motivo: None`, `fecha_baja: None`.
* Escribe `<raíz_repo>/datos/fuentes_formateadas/{PERIODO}.json` de forma atómica usando un archivo temporal.

### 5. Por qué y cómo los sube a la base de datos
Luego ejecuta `importar_padron`:

* **Por qué los sube a `Escuelas`:** `Escuelas` mantiene en MongoDB las acreditaciones del **único período activo vigente**. Allí se consultan de forma paginada y filtrada, los usuarios aplican bloqueos con motivo/fecha de baja (`PATCH /escuelas/`), exportan Excel/DOCX y, al cerrar el período, se generan los TXT y la copia histórica en `BloqueadosHistoricos`.
* **Validación completa previa (`leer_padron`):** lee en un hilo el JSON generado y verifica que sea una lista no vacía y que todos los registros pertenezcan a `PERIODO`. Vuelve a correr `validar_periodo_nuevo`.
* **Reemplazo e inserción por lotes (`cargar_acreditaciones`):**
  1. Ejecuta `delete_many({})` sobre `Escuelas` (elimina documentos pero conserva índices y opciones de la colección).
  2. Inserta con `insert_many(..., ordered=True)` en lotes de `TAMANO_LOTE = 10000`.
  3. Verifica con `count_documents({})` que el total insertado coincida con la cantidad de registros del JSON.

### 6. Registro final, limpieza y notificaciones
* **Por qué `Habilitaciones` se inserta al final:** recién después de confirmar la carga en `Escuelas`, llama a `add_habilitaciones(documento)`. Si la descarga, el parseo o la importación fallan, la habilitación **no queda registrada** y el usuario puede reintentar el mismo período.
* **Limpieza local (`limpiar_archivos_procesados`):** todavía con el candado tomado, borra solo los `SUAC/TIAC` de ese período en `datos/fuentes` y `datos/fuentes_formateadas/{PERIODO}.json`. Si falla borrar algún archivo, lo registra en consola sin fallar la respuesta. Nunca borra archivos del SFTP.
* **Respuesta:** notifica por WebSocket a `escuelas` y `habilitaciones` y responde HTTP `201` con `id`, `periodo` y `cantidad`.

---

## Ejemplo exitoso

**Escenario:** El último período activo en `Habilitaciones` es `SETIEMBRE26` con `cerrado: True`. El usuario carga `OCTUBRE26`.

1. **Frontend:** El usuario selecciona Mes `Octubre`, Año `2026`, Área `ESCUELAS`, Fecha de pago `2026-10-30`, Fecha de cierre `2026-10-28`, Hora de cierre `14:00` y presiona **Grabar**. Se envía `POST /habilitaciones/` con `periodo: "OCTUBRE26"`, `activo: true`, `empresa` y `login`.
2. **Validación:**
   * `HabilitacionesCreate` valida formato, normaliza `OCTUBRE26` y fija `cerrado: false`.
   * `reservar_padrones` toma el lock.
   * `validar_periodo_nuevo` compara `(26, 10) > (26, 9)` (`OCTUBRE26` > `SETIEMBRE26`) → **Aceptado**.
   * `verificar_cierre_anterior` verifica que `SETIEMBRE26` tiene `cerrado: true` → **Aceptado**.
3. **Descarga SFTP:** Se conecta a `SFTP_DIR_REMOTO/OCTUBRE26/B`, encuentra por ejemplo `SUAC1.OCTUBRE26` y `TIAC1.OCTUBRE26`, los descarga verificando su tamaño y actualiza `datos/fuentes/`.
4. **Parseo y JSON:** Valida cada línea de 128 caracteres, genera 24.500 registros enriquecidos y crea `datos/fuentes_formateadas/OCTUBRE26.json`.
5. **Carga en MongoDB:**
   * `leer_padron` valida los 24.500 registros del JSON.
   * `Escuelas.delete_many({})` vacía los documentos de `SETIEMBRE26`.
   * `cargar_acreditaciones` inserta 3 lotes (`10.000`, `10.000`, `4.500`) y confirma `count_documents({}) == 24500`.
   * `add_habilitaciones` inserta `OCTUBRE26` en `Habilitaciones` (`cerrado: false`, `activo: true`).
6. **Cierre de la operación:** Se borran los archivos locales de `OCTUBRE26` en `datos/fuentes/` y `datos/fuentes_formateadas/OCTUBRE26.json`, se libera el lock, se notifica por WebSocket y el backend devuelve HTTP `201`:
   ```json
   {
     "message": "Acreditaciones cargadas y habilitación registrada",
     "id": "67123abc...",
     "periodo": "OCTUBRE26",
     "cantidad": 24500
   }
   ```

---

## Ejemplos fallidos

### Caso A: Fallo por validación de período (antes de descargar)

**Escenario:** `SETIEMBRE26` sigue abierto (`cerrado: false`) y el usuario intenta cargar `OCTUBRE26` (o intenta volver a cargar `SETIEMBRE26` cuando ya está registrado).

1. **Qué ocurre:**
   * Si intenta recargar `SETIEMBRE26`: `validar_periodo_nuevo` detecta `(26, 9) <= (26, 9)` y lanza `ValueError("El período SETIEMBRE26 debe ser posterior al último período: SETIEMBRE26.")`.
   * Si intenta cargar `OCTUBRE26` con `SETIEMBRE26` abierto: `verificar_cierre_anterior` detecta `cerrado != True` y lanza `ValueError("Debe cerrar manualmente el período SETIEMBRE26 antes de cargar otro.")`.
2. **Resultado:**
   * El router captura `ValueError` y responde **HTTP `400`** con el detalle del error, mostrado en pantalla dentro de la alerta roja (`errorCarga`).
   * **Impacto:** Nulo. No se abre conexión SFTP, no se tocan archivos locales ni se modifica `Escuelas` ni `Habilitaciones`.
   * **Cómo seguir:** Cerrar manualmente `SETIEMBRE26` desde Escuelas (o elegir un período posterior) y volver a intentar.

### Caso B: Fallo técnico a mitad del proceso (descarga SFTP / parseo / importación)

**Escenario 1 (SFTP o parseo):** Se intenta cargar `OCTUBRE26` (con `SETIEMBRE26` cerrado), pero la carpeta remota `/datos/OCTUBRE26/B` no existe, se corta el SFTP a mitad de la descarga o una línea de `TIAC1.OCTUBRE26` mide 127 caracteres en lugar de 128.

1. **Qué ocurre:**
   * En descarga SFTP: el `TemporaryDirectory` se descarta al salir del contexto; la carpeta `datos/fuentes` previa no se sobrescribe.
   * En parseo (`generar_padron_json`): falla con `ValueError("TIAC1.OCTUBRE26, línea 42: Registro inválido. Largo=127. Debe ser 128.")` antes de reemplazar el JSON destino.
   * `crear_habilitacion_con_padron` captura la excepción en `etapa = "descargar los archivos y generar el JSON"` y lanza `RuntimeError("No se pudo completar la carga al descargar los archivos y generar el JSON. Reintente la operación.")`.
2. **Resultado:**
   * El backend responde **HTTP `500`**, libera `candado_padrones` en el `finally` del `async with reservar_padrones()` y **no** registra `OCTUBRE26` en `Habilitaciones`.
   * `Escuelas` no llegó a tocarse.

**Escenario 2 (fallo durante `importar_padron` en MongoDB):** Ya pasó el SFTP y se generó `OCTUBRE26.json`, ejecutó `Escuelas.delete_many({})`, pero a la mitad de la inserción por lotes falla la conexión con MongoDB.

1. **Qué ocurre:**
   * Se interrumpe `cargar_acreditaciones` y se lanza `RuntimeError("No se pudo completar la carga al importar las acreditaciones. Reintente la operación.")` (HTTP `500`).
   * Se libera `candado_padrones`.
   * **Estado en disco y BD:** `limpiar_archivos_procesados` **no** se ejecuta (los archivos locales de `OCTUBRE26` se conservan), `Habilitaciones` **no** registra `OCTUBRE26`, y `Escuelas` queda vacía o con carga parcial.
2. **Por qué se puede reintentar sin intervención manual:**
   * Como `OCTUBRE26` nunca se insertó en `Habilitaciones`, al reintentar desde **Habilitaciones → Grabar**, `validar_periodo_nuevo` vuelve a aceptar `OCTUBRE26`, descarga nuevamente los archivos desde SFTP, regenera el JSON y `importar_padron` ejecuta `Escuelas.delete_many({})` antes de insertar, evitando duplicados.
