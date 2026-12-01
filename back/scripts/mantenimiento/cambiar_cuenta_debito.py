"""
Cambio puntual de NOVIEMBRE26: la cuenta a debitar 0221826/0 pasa a 0221827/9.
Educación cambió la fuente de financiación después del procesamiento.
Solo toca documentos de NOVIEMBRE26: octubre y los períodos anteriores no se modifican.

Usa la base configurada en back/.env (MONGO_URI y MONGO_DB). Desde la carpeta back/:
    .venv\\Scripts\\python scripts\\mantenimiento\\cambiar_cuenta_debito.py            -> solo cuenta
    .venv\\Scripts\\python scripts\\mantenimiento\\cambiar_cuenta_debito.py --aplicar  -> respalda y cambia
"""
import os
import sys
from datetime import datetime
from pathlib import Path

from bson import json_util
from dotenv import load_dotenv
from pymongo import MongoClient

PERIODO = "NOVIEMBRE26"
VIEJA = {"cuenta_debito": "0221826", "cuenta_debito_dv": "0"}
NUEVA = {"cuenta_debito": "0221827", "cuenta_debito_dv": "9"}
COLECCIONES = ("Escuelas", "BloqueadosHistoricos")
RAIZ_BACK = Path(__file__).resolve().parents[2]
CARPETA_RESPALDO = RAIZ_BACK.parent / "datos" / "respaldos"


def main():
    load_dotenv(RAIZ_BACK / ".env")
    db = MongoClient(os.environ["MONGO_URI"], serverSelectionTimeoutMS=10000)[os.environ["MONGO_DB"]]
    # El período va en el filtro: así es imposible modificar octubre u otro mes.
    filtro = {"periodo": PERIODO, **VIEJA}

    print(f"Base: {db.name}  |  período: {PERIODO}")
    afectados = {}
    for nombre in COLECCIONES:
        afectados[nombre] = [doc["_id"] for doc in db[nombre].find(filtro, {"_id": 1})]
        print(f"  {nombre}: {len(afectados[nombre])} documentos de {PERIODO} con 0221826/0")

    if "--aplicar" not in sys.argv:
        print("Solo se contó, no se modificó nada. Para cambiar, ejecutar con --aplicar.")
        return
    if not any(afectados.values()):
        print("No hay nada para cambiar.")
        return
    if input(f"Escriba {db.name} para confirmar el cambio: ").strip() != db.name:
        print("Cancelado. No se modificó nada.")
        return

    # Los _id afectados permiten revertir exactamente estos documentos si hiciera falta.
    CARPETA_RESPALDO.mkdir(parents=True, exist_ok=True)
    respaldo = CARPETA_RESPALDO / f"cuenta_debito_{db.name}_{datetime.now():%Y%m%d_%H%M%S}.json"
    respaldo.write_text(json_util.dumps(afectados), encoding="utf-8")
    print(f"Respaldo de los _id: {respaldo}")

    for nombre in COLECCIONES:
        resultado = db[nombre].update_many(filtro, {"$set": NUEVA})
        print(f"  {nombre}: {resultado.modified_count} modificados")

    restantes = sum(db[nombre].count_documents(filtro) for nombre in COLECCIONES)
    if restantes:
        print(f"ATENCIÓN: quedan {restantes} documentos de {PERIODO} con 0221826/0.")
    else:
        print(f"OK: no quedan documentos de {PERIODO} con 0221826/0.")


if __name__ == "__main__":
    main()
