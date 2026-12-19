if __package__:
    from .periodos import sufijo_archivo_padron
else:
    from periodos import sufijo_archivo_padron

PREFIJOS = [ #esta en su propio archivo ya que es importado por la descarga y la generacion de padrones
    "SUAC",
    "TIAC",
]


def es_archivo_padron(nombre, periodo):
    sufijo = sufijo_archivo_padron(periodo)
    return nombre.startswith(tuple(PREFIJOS)) and nombre.endswith(f".{sufijo}")
