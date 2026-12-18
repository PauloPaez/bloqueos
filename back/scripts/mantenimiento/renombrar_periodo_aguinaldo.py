"""
Renombra el aguinaldo cargado como DICIEMBRE26 a AGUI2S26 en Habilitaciones,
Escuelas y BloqueadosHistoricos, para liberar DICIEMBRE26 sin perder el
histórico ni romper la validación del backend actual.

En Habilitaciones también fija activo=False (guardando el valor previo en el
respaldo) para que ordenar_periodo no rechace AGUI2S26 mientras el backend aún
solo reconozca los 12 meses. El historial de bloqueados sigue visible y
exportable porque no filtra por activo.

Usa la base configurada en back/.env (MONGO_URI y MONGO_DB). Desde la carpeta back/:
    .venv\\Scripts\\python scripts\\mantenimiento\\renombrar_periodo_aguinaldo.py            -> solo cuenta
    .venv\\Scripts\\python scripts\\mantenimiento\\renombrar_periodo_aguinaldo.py --aplicar  -> respalda y cambia
"""
import os
import sys
from datetime import datetime
from pathlib import Path

from bson import json_util
from dotenv import load_dotenv
from pymongo import MongoClient

PERIODO_ORIGEN = "DICIEMBRE26"
PERIODO_DESTINO = "AGUI2S26"
COLECCIONES = ("Habilitaciones", "Escuelas", "BloqueadosHistoricos")
RAIZ_BACK = Path(__file__).resolve().parents[2]
CARPETA_RESPALDO = RAIZ_BACK.parent / "datos" / "respaldos"


def main():
    load_dotenv(RAIZ_BACK / ".env")
    db = MongoClient(os.environ["MONGO_URI"], serverSelectionTimeoutMS=10000)[os.environ["MONGO_DB"]]
    filtro_origen = {"periodo": PERIODO_ORIGEN}
    filtro_destino = {"periodo": PERIODO_DESTINO}

    print(f"Base: {db.name}  |  {PERIODO_ORIGEN} -> {PERIODO_DESTINO}")

    existentes_destino = {nombre: db[nombre].count_documents(filtro_destino) for nombre in COLECCIONES}
    if any(existentes_destino.values()):
        print(f"ATENCIÓN: ya existen documentos con período {PERIODO_DESTINO}: {existentes_destino}")
        print("Se detiene para evitar mezclar datos. Revise antes de continuar.")
        return

    habilitaciones = list(db["Habilitaciones"].find(
        filtro_origen, {"_id": 1, "rol": 1, "activo": 1, "cerrado": 1, "cantidad_bloqueadas": 1}
    ))
    afectados = {
        "periodo_origen": PERIODO_ORIGEN,
        "periodo_destino": PERIODO_DESTINO,
        "Habilitaciones": [
            {"_id": doc["_id"], "activo_anterior": doc.get("activo")}
            for doc in habilitaciones
        ],
        "Escuelas": [doc["_id"] for doc in db["Escuelas"].find(filtro_origen, {"_id": 1})],
        "BloqueadosHistoricos": [
            doc["_id"] for doc in db["BloqueadosHistoricos"].find(filtro_origen, {"_id": 1})
        ],
    }

    print(f"  Habilitaciones: {len(habilitaciones)} documentos")
    for doc in habilitaciones:
        print(
            f"    - _id={doc['_id']} | rol={doc.get('rol')!r} | "
            f"activo={doc.get('activo')} -> False | cerrado={doc.get('cerrado')} | "
            f"cantidad_bloqueadas={doc.get('cantidad_bloqueadas')}"
        )
    print(f"  Escuelas: {len(afectados['Escuelas'])} documentos")
    print(f"  BloqueadosHistoricos: {len(afectados['BloqueadosHistoricos'])} documentos")

    if "--aplicar" not in sys.argv:
        print("Solo se contó, no se modificó nada. Para cambiar, ejecutar con --aplicar.")
        return
    if not any(len(afectados[nombre]) for nombre in COLECCIONES):
        print("No hay nada para cambiar.")
        return
    if input(f"Escriba {db.name} para confirmar el cambio: ").strip() != db.name:
        print("Cancelado. No se modificó nada.")
        return

    # Respaldo de los _id y del estado previo de activo en Habilitaciones para poder revertir.
    CARPETA_RESPALDO.mkdir(parents=True, exist_ok=True)
    respaldo = CARPETA_RESPALDO / f"renombrar_periodo_{db.name}_{datetime.now():%Y%m%d_%H%M%S}.json"
    respaldo.write_text(json_util.dumps(afectados), encoding="utf-8")
    print(f"Respaldo guardado en: {respaldo}")

    res_hab = db["Habilitaciones"].update_many(
        filtro_origen, {"$set": {"periodo": PERIODO_DESTINO, "activo": False}}
    )
    print(f"  Habilitaciones: {res_hab.modified_count} modificados")

    for nombre in ("Escuelas", "BloqueadosHistoricos"):
        res = db[nombre].update_many(filtro_origen, {"$set": {"periodo": PERIODO_DESTINO}})
        print(f"  {nombre}: {res.modified_count} modificados")

    restantes = {nombre: db[nombre].count_documents(filtro_origen) for nombre in COLECCIONES}
    nuevos = {nombre: db[nombre].count_documents(filtro_destino) for nombre in COLECCIONES}
    print(f"Verificación {PERIODO_DESTINO}: {nuevos}")
    if any(restantes.values()):
        print(f"ATENCIÓN: quedan documentos con {PERIODO_ORIGEN}: {restantes}")
    else:
        print(f"OK: no quedan documentos con {PERIODO_ORIGEN}.")


if __name__ == "__main__":
    main()
