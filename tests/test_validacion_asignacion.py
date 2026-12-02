"""Etapa 4: validación fuera de muestra (walk-forward) de la asignación y del puntaje de factores."""

from __future__ import annotations

from datetime import date

import numpy as np
import polars as pl
import pytest

pytest.importorskip("skfolio", exc_type=ImportError)

from invest import storage  # noqa: E402
from invest import validacion_asignacion as va  # noqa: E402
from tests.test_asignacion import Datos, _con_ficha, valoracion  # noqa: E402,F401


def test_simular_a_mano():
    # Dos activos, 50/50 al inicio; el mes 1 el primero sube 10 %; el mes 2 se rebalancea a 50/50 con costo 1 %.
    R = np.array([[0.0, 0.0], [0.10, 0.0], [0.0, 0.0]])
    costos = np.array([0.01, 0.01])
    w = np.array([0.5, 0.5])
    indice, rotacion, costo = va._simular(R, 0, {0: w, 2: w}, costos)
    # Compra inicial: 100 − 1 = 99 (49,5 y 49,5); tras el mes 1: 54,45 + 49,5 = 103,95
    # Rebalanceo: mover 2,475 de cada lado cuesta 0,0495; quedan 103,9005
    assert indice[0] == pytest.approx(100.0)
    assert indice[1] == pytest.approx(103.95 / 99 * 100)
    assert indice[2] == pytest.approx(103.9005 / 99 * 100)
    # Sin costos y sin rebalanceo intermedio, comprar y mantener
    ind, _, c = va._simular(R, 0, {0: w}, np.zeros(2))
    assert ind[-1] == pytest.approx(105.0) and c == 0


def test_rebalanceos_y_contra():
    meses = [date(2020, m, 28) for m in range(1, 13)] + [date(2021, m, 28) for m in range(1, 13)]
    assert [meses[k].month for k in va._rebalanceos(meses, 0, "trimestral")] == [3, 6, 9, 12, 3, 6, 9, 12]
    assert [k for k in va._rebalanceos(meses, 12, "anual")] == [23]
    base = 100 * np.cumprod(np.r_[1, np.full(47, 1.005)])
    igual = va._contra(base, base)
    assert igual["exceso_anual"] == 0 and igual["t"] is None
    rng = np.random.default_rng(1)
    mejor = va._contra(base * np.cumprod(np.r_[1, 1.002 + rng.normal(0, 0.001, 47)]), base)
    assert mejor["exceso_anual"] > 0.01 and mejor["t"] > 2 and mejor["ventanas_3a_gana"] == 1.0


def test_validar_sin_mirar_al_futuro(valoracion, monkeypatch):
    monkeypatch.setattr(storage, "leer_tabla", _con_ficha(storage.leer_tabla))
    activos = ["efectivo_cop", "tes_10a", "acciones_co_igual"]
    r = va.validar(activos, volatilidad_objetivo=0.08, maximo_por_activo=0.7, datos=Datos())
    assert set(r["metodos"]) == set(va.METODOS) and r["pesos"]
    assert len(r["serie"]) == r["periodo"]["meses"] + 1
    for p in r["pesos"]:
        assert sum(p["optimizada"].values()) == pytest.approx(1.0, abs=1e-6)
        assert max(p["optimizada"].values()) <= 0.7 + 1e-6
    assert r["metodos"]["benchmark"]["contra_benchmark"]["exceso_anual"] == 0
    assert r["serie"][0]["optimizada"] == pytest.approx(100.0)
    # Cambiar las acciones después de una fecha no cambia los pesos elegidos antes de ella
    corte = date.fromisoformat(r["pesos"][1]["fecha"])
    otro = Datos()
    otro._indices = otro._indices.with_columns(
        pl.when(pl.col("fecha") > corte).then(pl.col("valor") * 3).otherwise(pl.col("valor")).alias("valor"))
    r2 = va.validar(activos, volatilidad_objetivo=0.08, maximo_por_activo=0.7, datos=otro)
    for a, b in zip(r["pesos"][:2], r2["pesos"][:2], strict=True):
        assert a["fecha"] == b["fecha"]
        assert a["optimizada"] == pytest.approx(b["optimizada"], abs=1e-6)
    assert r2["pesos"][-1]["optimizada"] != pytest.approx(r["pesos"][-1]["optimizada"], abs=1e-6) \
        or r2["serie"][-1]["iguales"] != pytest.approx(r["serie"][-1]["iguales"])
    with pytest.raises(ValueError):
        va.validar(activos, frecuencia="diaria", datos=Datos())


def test_validar_factores(carpeta_datos):
    # 40 meses, 6 acciones; el tercio superior (a, b) siempre rinde 1 punto más y no cambia: sin rotación
    filas = []
    for k, f in enumerate(pl.date_range(date(2016, 1, 31), date(2019, 4, 30), "1mo", eager=True)):
        for e, r in zip("abcdef", [0.02, 0.02, 0.01, 0.01, 0.01, 0.01], strict=True):
            filas.append({"fecha": f, "especie": e, "tercio": "superior" if e in "ab" else "medio",
                          "retorno_siguiente": r + 0.001 * (k % 3)})
    storage.escribir_por_anio("gold", "fact_puntaje_mensual", pl.DataFrame(filas), "fecha")
    r = va.validar_factores(costo=0.005, desde_oos=date(2017, 1, 1))
    assert r["acciones_por_mes"] == 6
    todo = r["todo"]
    assert todo["meses"] == 40
    # Superior 2 % al mes contra 1,33 % del universo: diferencia de 0,67 puntos por mes (≈ 8 % al año)
    assert todo["exceso_neto_anual"] == pytest.approx(12 * (0.02 - 0.08 / 6) - 0.0, abs=2e-3)
    assert r["fuera_de_muestra"]["desde"] == "2017-01-31" and r["fuera_de_muestra"]["meses"] == 28
    assert todo["superior"]["retorno_anual_bruto"] > todo["superior"]["retorno_anual_neto"]
