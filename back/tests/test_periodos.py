import re
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from pydantic import ValidationError

from scripts.schemas.schemaHabilitaciones import (
    CerrarPeriodoRequest,
    HabilitacionesCreate,
)
from utils.formateoDatos import formatear_concepto, formatear_periodo
from utils.generacionTXT import generar_txt_por_archivo
from utils.padrones.archivosCierre import borrar_txt_remotos
from utils.padrones.cargarHabilitacion import verificar_cierre_anterior
from utils.padrones.importPadron import validar_periodo_nuevo
from utils.padrones.periodos import (
    PERIODOS,
    codigo_periodo,
    normalizar_periodo,
    ordenar_periodo,
    separar_periodo,
    sufijo_archivo_padron,
)
from utils.padrones.prefijos import es_archivo_padron


class _CursorFalso:
    def __init__(self, items):
        self._items = items

    def __aiter__(self):
        self._iter = iter(self._items)
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration


class _ColeccionHabilitacionesFalsa:
    def __init__(self, documentos):
        self._documentos = documentos

    async def distinct(self, campo, filtro):
        return list({
            doc.get(campo)
            for doc in self._documentos
            if all(doc.get(k) == v for k, v in filtro.items())
        })

    def find(self, filtro):
        coincidencias = [
            doc for doc in self._documentos
            if all(doc.get(k) == v for k, v in filtro.items())
        ]
        return _CursorFalso(coincidencias)


class PeriodosTests(unittest.TestCase):
    def test_separa_normaliza_y_ordena_meses_y_aguinaldos(self):
        self.assertEqual(separar_periodo("septiembre26"), ("SETIEMBRE", 26))
        self.assertEqual(normalizar_periodo("agui1s27"), "AGUI1S27")
        self.assertEqual(normalizar_periodo("agui2s26"), "AGUI2S26")
        self.assertEqual(ordenar_periodo("AGUI1S27"), (27, 6))
        self.assertEqual(ordenar_periodo("AGUI2S26"), (26, 12))
        self.assertEqual(ordenar_periodo("DICIEMBRE26"), (26, 12))

    def test_rechaza_periodos_invalidos(self):
        for invalido in (None, "", "MES26", "JUNIO2026", "../AGUI2S26", "AGUI3S26", "1226", "AGUI2S 26"):
            with self.subTest(invalido=invalido), self.assertRaises(ValueError):
                normalizar_periodo(invalido)

    def test_formatea_meses_y_aguinaldos(self):
        self.assertEqual(codigo_periodo("JUNIO26"), "06-2026")
        self.assertEqual(codigo_periodo("AGUI1S27"), "AGUI1S-2027")
        self.assertEqual(codigo_periodo("AGUI2S26"), "AGUI2S-2026")
        self.assertIsNone(codigo_periodo("OTRO"))

        self.assertEqual(formatear_periodo("JUNIO26"), "06-2026")
        self.assertEqual(formatear_periodo("SETIEMBRE26"), "09-2026")
        self.assertEqual(formatear_periodo("AGUI1S27"), "AGUI1S-2027")
        self.assertEqual(formatear_periodo("AGUI2S26"), "AGUI2S-2026")
        self.assertEqual(formatear_periodo("06-2026"), "06-2026")
        self.assertEqual(formatear_periodo("OTRO"), "OTRO")
        self.assertEqual(formatear_concepto("TIAC1", "AGUI2S26", "BCO"), "TIAC1.AGUI2S-2026.BCO")

    def test_schemas_aceptan_aguinaldos(self):
        maniana = (datetime.now(ZoneInfo("America/Argentina/Buenos_Aires")) + timedelta(days=1)).date()
        hab = HabilitacionesCreate(
            rol="Educacion",
            periodo="agui2s26",
            fecha_cierre=datetime(maniana.year, maniana.month, maniana.day),
            hora_cierre="14:00",
        )
        self.assertEqual(hab.periodo, "AGUI2S26")
        self.assertEqual(CerrarPeriodoRequest(periodo="agui1s27").periodo, "AGUI1S27")
        with self.assertRaises(ValidationError):
            CerrarPeriodoRequest(periodo="AGUI3S27")

    def test_claves_sincronizadas_con_frontend(self):
        ruta_front = Path(__file__).resolve().parents[2] / "front" / "src" / "common" / "periodos.js"
        contenido = ruta_front.read_text(encoding="utf-8")
        claves_front = re.findall(r"clave:\s*'([^']+)'", contenido)
        self.assertEqual(claves_front, list(PERIODOS.keys()))

    def test_sufijo_archivo_padron_y_filtro_estricto(self):
        self.assertEqual(sufijo_archivo_padron("OCTUBRE26"), "OCTUBRE26")
        self.assertEqual(sufijo_archivo_padron("septiembre26"), "SETIEMBRE26")
        self.assertEqual(sufijo_archivo_padron("AGUI1S27"), "1327")
        self.assertEqual(sufijo_archivo_padron("AGUI2S26"), "1426")

        self.assertTrue(es_archivo_padron("TIAC1.OCTUBRE26", "OCTUBRE26"))
        self.assertTrue(es_archivo_padron("TIAC1.1327", "AGUI1S27"))
        self.assertTrue(es_archivo_padron("SUAC1OTROS.1426", "AGUI2S26"))
        self.assertFalse(es_archivo_padron("TIAC1.AGUI1S27", "AGUI1S27"))
        self.assertFalse(es_archivo_padron("TIAC1.1426", "AGUI1S27"))
        self.assertFalse(es_archivo_padron("OTRO.1327", "AGUI1S27"))

    def test_txt_cierre_y_borrado_usan_sufijo_del_archivo(self):
        bloqueado_agui1 = {
            "tipo_archivo": "TIAC1",
            "periodo": "AGUI1S27",
            "padron": "123456",
            "padron_dv": "7",
        }
        bloqueado_oct = {
            "tipo_archivo": "SUAC1",
            "periodo": "OCTUBRE26",
            "padron": "654321",
            "padron_dv": "0",
        }
        self.assertEqual(
            list(generar_txt_por_archivo([bloqueado_agui1], "AGUI1S27").keys()),
            ["BLOQUEO-TIAC1.1327.txt"],
        )
        self.assertEqual(
            list(generar_txt_por_archivo([bloqueado_oct], "OCTUBRE26").keys()),
            ["BLOQUEO-SUAC1.OCTUBRE26.txt"],
        )

        borrados = []

        class _SftpFalso:
            def listdir(self, _destino):
                return ["BLOQUEO-TIAC1.1327.txt", "BLOQUEO-TIAC1.AGUI1S27.txt", "OTRO.txt"]

            def remove(self, ruta):
                borrados.append(ruta)

        borrar_txt_remotos(_SftpFalso(), "/datos/AGUI1S27/Bloqueos/ESCU", "AGUI1S27")
        self.assertEqual(borrados, ["/datos/AGUI1S27/Bloqueos/ESCU/BLOQUEO-TIAC1.1327.txt"])


class ValidacionOrdenPeriodosTests(unittest.IsolatedAsyncioTestCase):
    async def test_permite_aguinaldo_y_mes_en_cualquier_orden(self):
        base_tras_nov = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "NOVIEMBRE26", "activo": True, "cerrado": True},
        ])}
        await validar_periodo_nuevo(base_tras_nov, "AGUI2S26")

        base_tras_agui2 = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "NOVIEMBRE26", "activo": True, "cerrado": True},
            {"periodo": "AGUI2S26", "activo": True, "cerrado": True},
        ])}
        await validar_periodo_nuevo(base_tras_agui2, "DICIEMBRE26")

        base_tras_dic = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "DICIEMBRE26", "activo": True, "cerrado": True},
        ])}
        await validar_periodo_nuevo(base_tras_dic, "AGUI2S26")

        base_tras_agui1 = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "AGUI1S26", "activo": True, "cerrado": True},
        ])}
        await validar_periodo_nuevo(base_tras_agui1, "JUNIO26")

    async def test_rechaza_duplicados_y_meses_anteriores(self):
        base = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "NOVIEMBRE26", "activo": True, "cerrado": True},
            {"periodo": "AGUI2S26", "activo": True, "cerrado": True},
        ])}
        with self.assertRaises(ValueError):
            await validar_periodo_nuevo(base, "AGUI2S26")
        with self.assertRaises(ValueError):
            await validar_periodo_nuevo(base, "NOVIEMBRE26")

        base_julio = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "JULIO26", "activo": True, "cerrado": True},
        ])}
        with self.assertRaises(ValueError):
            await validar_periodo_nuevo(base_julio, "AGUI1S26")

    async def test_verificar_cierre_anterior_exige_cerrar_ambos_en_mismo_mes(self):
        base_agui_abierto = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "NOVIEMBRE26", "activo": True, "cerrado": True},
            {"periodo": "AGUI2S26", "activo": True, "cerrado": False},
        ])}
        with self.assertRaises(ValueError):
            await verificar_cierre_anterior(base_agui_abierto)

        base_dic_abierto = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "AGUI2S26", "activo": True, "cerrado": True},
            {"periodo": "DICIEMBRE26", "activo": True, "cerrado": False},
        ])}
        with self.assertRaises(ValueError):
            await verificar_cierre_anterior(base_dic_abierto)

        base_ambos_cerrados = {"Habilitaciones": _ColeccionHabilitacionesFalsa([
            {"periodo": "AGUI2S26", "activo": True, "cerrado": True},
            {"periodo": "DICIEMBRE26", "activo": True, "cerrado": True},
        ])}
        await verificar_cierre_anterior(base_ambos_cerrados)


if __name__ == "__main__":
    unittest.main()
