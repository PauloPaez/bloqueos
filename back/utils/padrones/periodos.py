"""
Definición centralizada de períodos válidos (meses y casos especiales como aguinaldos).

Para agregar, renombrar o cambiar cómo se muestra un período especial, alcanza con
editar PERIODOS (y mantener sincronizado front/src/common/periodos.js).
"""

PERIODOS = {
    "ENERO":     {"mes_orden": 1,  "codigo": "01",     "etiqueta": "Enero"},
    "FEBRERO":   {"mes_orden": 2,  "codigo": "02",     "etiqueta": "Febrero"},
    "MARZO":     {"mes_orden": 3,  "codigo": "03",     "etiqueta": "Marzo"},
    "ABRIL":     {"mes_orden": 4,  "codigo": "04",     "etiqueta": "Abril"},
    "MAYO":      {"mes_orden": 5,  "codigo": "05",     "etiqueta": "Mayo"},
    "JUNIO":     {"mes_orden": 6,  "codigo": "06",     "etiqueta": "Junio"},
    "AGUI1S":    {"mes_orden": 6,  "codigo": "AGUI1S", "etiqueta": "1° Aguinaldo (AGUI1S)", "sufijo_archivo": "13"},
    "JULIO":     {"mes_orden": 7,  "codigo": "07",     "etiqueta": "Julio"},
    "AGOSTO":    {"mes_orden": 8,  "codigo": "08",     "etiqueta": "Agosto"},
    "SETIEMBRE": {"mes_orden": 9,  "codigo": "09",     "etiqueta": "Septiembre"},
    "OCTUBRE":   {"mes_orden": 10, "codigo": "10",     "etiqueta": "Octubre"},
    "NOVIEMBRE": {"mes_orden": 11, "codigo": "11",     "etiqueta": "Noviembre"},
    "DICIEMBRE": {"mes_orden": 12, "codigo": "12",     "etiqueta": "Diciembre"},
    "AGUI2S":    {"mes_orden": 12, "codigo": "AGUI2S", "etiqueta": "2° Aguinaldo (AGUI2S)", "sufijo_archivo": "14"},
}

ALIAS_PERIODOS = {
    "SEPTIEMBRE": "SETIEMBRE",
}


def separar_periodo(periodo: str) -> tuple[str, int]:
    """Separa un período (ej. 'OCTUBRE26', 'AGUI2S26') en (clave_normalizada, anio_dos_digitos)."""
    if not isinstance(periodo, str):
        raise ValueError(f"Período inválido: {periodo}. Se espera texto con formato PERIODOAA.")
    valor = periodo.strip().upper()
    if len(valor) < 3 or not valor[-2:].isascii() or not valor[-2:].isdigit():
        raise ValueError(f"Período inválido: {periodo}. Debe terminar con dos dígitos de año.")
    clave, anio = valor[:-2], int(valor[-2:])
    clave = ALIAS_PERIODOS.get(clave, clave)
    if clave not in PERIODOS:
        raise ValueError(f"Período desconocido: {periodo}.")
    return clave, anio


def normalizar_periodo(periodo: str) -> str:
    """Valida y devuelve el período normalizado en mayúsculas (ej. 'septiembre26' -> 'SETIEMBRE26')."""
    clave, anio = separar_periodo(periodo)
    return f"{clave}{anio:02d}"


def ordenar_periodo(periodo: str) -> tuple[int, int]:
    """Convierte un período en (anio, mes_orden) para comparar cronológicamente."""
    clave, anio = separar_periodo(periodo)
    return anio, PERIODOS[clave]["mes_orden"]


def codigo_periodo(periodo: str) -> str | None:
    """Devuelve el formato visible del período (ej. '06-2026', 'AGUI1S-2027') o None si no es válido."""
    try:
        clave, anio = separar_periodo(periodo)
    except ValueError:
        return None
    return f"{PERIODOS[clave]['codigo']}-20{anio:02d}"


def sufijo_archivo_padron(periodo: str) -> str:
    """Devuelve el sufijo esperado en los archivos fuente y en los TXT de cierre.
    Ejemplos: 'OCTUBRE26' -> 'OCTUBRE26', 'AGUI1S27' -> '1327', 'AGUI2S26' -> '1426'.
    """
    clave, anio = separar_periodo(periodo)
    prefijo_sufijo = PERIODOS[clave].get("sufijo_archivo", clave)
    return f"{prefijo_sufijo}{anio:02d}"
