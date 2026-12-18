import asyncio
import json
from pathlib import Path

from scripts.conf.engine import get_collection
from utils.padrones.periodos import normalizar_periodo, ordenar_periodo

DIRECTORIO_JSON = Path(__file__).resolve().parents[3] / "datos" / "fuentes_formateadas"
TAMANO_LOTE = 10000


def leer_padron(periodo: str, directorio: Path = DIRECTORIO_JSON) -> list[dict]:
    """Valida el archivo completo antes de realizar cualquier escritura en MongoDB."""
    if not periodo or not periodo.isascii() or not periodo.isalnum():
        raise ValueError("El período debe contener solamente letras y números ASCII.")
    ordenar_periodo(periodo)
    periodo = periodo.upper()
    archivo = directorio / f"{periodo}.json"
    with archivo.open(encoding="utf-8") as entrada:
        registros = json.load(entrada)
    if not isinstance(registros, list) or not registros:
        raise ValueError("El JSON debe contener una lista de acreditaciones no vacía.")
    for numero, registro in enumerate(registros, start=1):
        if not isinstance(registro, dict) or registro.get("periodo") != periodo:
            raise ValueError(f"Registro {numero}: no corresponde al período {periodo}.")
    return registros


async def cargar_acreditaciones(coleccion, registros):
    """Inserta directamente en Escuelas por lotes y verifica la cantidad cargada."""
    for inicio in range(0, len(registros), TAMANO_LOTE):
        await coleccion.insert_many(registros[inicio:inicio + TAMANO_LOTE], ordered=True)
    cantidad = await coleccion.count_documents({})
    if cantidad != len(registros):
        raise RuntimeError(f"Carga incompleta: se esperaban {len(registros)} registros y hay {cantidad}.")


async def validar_periodo_nuevo(base, periodo):
    """Rechaza períodos repetidos o anteriores al último mes registrado en habilitaciones activas."""
    periodo_normalizado = normalizar_periodo(periodo)
    periodos = await base["Habilitaciones"].distinct("periodo", {"activo": True})
    # Una carga parcial en Escuelas no es una habilitación completada y debe poder reintentarse.
    # Los documentos sin período no definen un mes contra el cual comparar la carga.
    periodos = [valor for valor in periodos if valor is not None and valor != ""]
    if periodos:
        normalizados = {normalizar_periodo(valor) for valor in periodos}
        if periodo_normalizado in normalizados:
            raise ValueError(f"El período {periodo_normalizado} ya se encuentra registrado.")
        ultimo = max(periodos, key=ordenar_periodo)
        if ordenar_periodo(periodo_normalizado) < ordenar_periodo(ultimo):
            raise ValueError(f"El período {periodo_normalizado} debe ser posterior al último período: {ultimo}.")


async def importar_padron(periodo: str, directorio: Path = DIRECTORIO_JSON) -> dict:
    """Valida el JSON y reemplaza los documentos; el coordinador controla la reserva y el cierre."""
    # La lectura del JSON no bloquea el procesamiento de otras solicitudes del backend.
    #valida con leer_padron que el json no este vacio y que corresponda al periodo pedido
    registros = await asyncio.to_thread(leer_padron, periodo, directorio)
    periodo = periodo.upper()
    coleccion = get_collection("Escuelas")
    await validar_periodo_nuevo(coleccion.database, periodo)

    # El JSON completo ya está validado. Vaciar documentos conserva los índices y opciones.
    # Si falla la inserción, Escuelas puede quedar parcial; el reintento vuelve a vaciarla.
    await coleccion.delete_many({})
    await cargar_acreditaciones(coleccion, registros)

    return {"periodo": periodo, "cantidad": len(registros)}
