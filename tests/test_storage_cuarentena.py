"""La cuarentena de las tablas por fuente (fact_serie_macro/fuente=<id>) se guarda sin error."""

import polars as pl

from invest import storage


def test_cuarentena_de_tabla_por_fuente(carpeta_datos):
    ruta = storage.guardar_cuarentena("fact_serie_macro/fuente=banrep_tasas", pl.DataFrame({"valor": [1.0], "motivo": ["x"]}))
    assert ruta.exists() and ruta.parent.name == "fuente=banrep_tasas" and ruta.name.startswith("fuente=banrep_tasas_")
    assert storage.guardar_cuarentena("fact_trm", pl.DataFrame({"valor": [1.0], "motivo": ["x"]})).name.startswith("fact_trm_")
