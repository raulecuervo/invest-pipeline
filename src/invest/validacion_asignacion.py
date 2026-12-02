"""Validación fuera de muestra de la asignación (etapa 4 del plan).

¿Le habría ido mejor a quien siguiera la cartera optimizada o la HRP que a quien se quedara con una mezcla
simple? Se responde caminando por la historia (walk-forward) sin mirar al futuro:

1. En cada fecha de rebalanceo (cada diciembre, o cada trimestre) se calculan los supuestos de mercado con
   lo que se sabía ese día (tasas publicadas, valoración y universo líquido de esa fecha; la tasa larga
   mensual de la OCDE con 45 días de rezago) y la covarianza con los retornos de hasta 15 años antes.
2. Con eso se eligen los pesos de cada método: la optimizada (mayor retorno esperado con la volatilidad
   objetivo) y HRP; el benchmark y los pesos iguales (1/N, la vara clásica que muchas optimizaciones no
   logran superar) se mantienen fijos.
3. Cada cartera se lleva hasta el siguiente rebalanceo con los retornos que de verdad ocurrieron, pagando
   el costo de lo que se compra y se vende.
4. Se comparan retorno, riesgo y caídas, y la diferencia mensual de cada método contra el benchmark con su
   estadístico t de Newey-West: una diferencia que no se distingue del azar no es una ventaja.

También prueba el **puntaje de factores dentro de las acciones** (``validar_factores``): el tercio superior
del puntaje de cada mes contra todas las acciones con puntaje, a pesos iguales y neto de costos, en todo el
periodo y desde 2018 (los factores se eligieron mirando 2008–2017, así que solo 2018 en adelante es fuera
de muestra de verdad).

Lo que no hace: la inflación esperada es la de hoy en todas las fechas (la meta del Banco de la República es
3 % desde 2010) y los TES se aproximan desde la tasa larga de la OCDE; ambas cosas se dicen en el resultado.
"""

from __future__ import annotations

import math
from datetime import date, timedelta

import numpy as np
import polars as pl

from invest import asignacion as asg
from invest import backtest as bt
from invest import storage
from invest.factores import newey_west

METODOS = ("optimizada", "hrp", "benchmark", "iguales")
NOMBRES = {"optimizada": "Optimizada", "hrp": "HRP", "benchmark": "Benchmark", "iguales": "Pesos iguales (1/N)"}


def _rebalanceos(meses: list[date], desde: int, frecuencia: str) -> list[int]:
    meses_ok = {"anual": (12,), "semestral": (6, 12), "trimestral": (3, 6, 9, 12)}[frecuencia]
    return [k for k in range(desde, len(meses)) if meses[k].month in meses_ok]


def _simular(R: np.ndarray, k0: int, objetivos: dict[int, np.ndarray], costos: np.ndarray) -> tuple[np.ndarray, float, float]:
    """Índice base 100 desde el mes k0 con pesos objetivo que cambian en los meses de ``objetivos``.
    R[k] es el retorno del mes k (de k−1 a k). Devuelve (índice, rotación anual, costos anuales)."""
    w = objetivos[k0]
    valores = 100.0 * w * (1 - costos)
    costo_total, movido = float(100 * (w * costos).sum()), 100.0
    indice = [valores.sum()]
    for k in range(k0 + 1, len(R)):
        valores = valores * (1 + R[k])
        if k in objetivos:
            total = valores.sum()
            objetivo = total * objetivos[k]
            costo = float((np.abs(objetivo - valores) * costos).sum())
            nuevo = (total - costo) * objetivos[k]
            movido += float(np.abs(nuevo - valores).sum())
            costo_total += costo
            valores = nuevo
        indice.append(valores.sum())
    indice = np.array(indice) / indice[0] * 100
    anios = max((len(indice) - 1) / 12, 1 / 12)
    return indice, (movido - 100) / 100 / anios, costo_total / 100 / anios


def _contra(indice: np.ndarray, base: np.ndarray) -> dict:
    """Diferencia mensual contra el benchmark: media anualizada, t de Newey-West y en cuántas ventanas de 3 años gana."""
    r = indice[1:] / indice[:-1] - 1
    b = base[1:] / base[:-1] - 1
    d = r - b
    if len(d) < 24 or np.allclose(d, 0):
        return {"exceso_anual": 0.0, "t": None, "p": None, "ventanas_3a_gana": None}
    media, t, p = newey_west(d.tolist(), 3)
    h = 36
    ventanas = None
    if len(indice) > h:
        ventanas = float(np.mean((indice[h:] / indice[:-h]) > (base[h:] / base[:-h])))
    return {"exceso_anual": float(media * 12), "t": float(t), "p": float(p), "ventanas_3a_gana": ventanas}


def validar(activos: list[str] | None = None, moneda: str = "COP", volatilidad_objetivo: float = 0.10,
            maximo_por_activo: float = 0.6, frecuencia: str = "anual", con_costos: bool = True, minimo_meses: int = 60,
            benchmark: dict[str, float] | None = None, datos: bt.Datos | None = None) -> dict:
    import pandas as pd

    cfg = asg.config()
    datos = datos or bt.Datos()
    activos = list(dict.fromkeys(activos or cfg.get("activos_por_defecto") or []))
    if frecuencia not in ("anual", "semestral", "trimestral"):
        raise ValueError("Frecuencia no válida")
    w_bench = benchmark or asg._benchmark(None, [], activos)[0]
    todos = list(dict.fromkeys(activos + list(w_bench)))
    hoy = date.today()
    fin = date(hoy.year, hoy.month, 1) - timedelta(days=1)
    meses = bt.meses_entre(date(1998, 1, 31), fin)
    trm = bt._al_fin_de_mes(datos.trm(), meses)
    niveles = np.column_stack([bt.en_moneda(bt.niveles(a, meses, datos)[0], bt.activo(a).moneda, moneda, trm) for a in todos])
    validos = ~np.isnan(niveles).any(axis=1)
    if not validos.any():
        raise ValueError("Los activos no tienen un periodo en común")
    ks = np.flatnonzero(validos)
    inicio, ultimo = int(ks[0]), int(ks[-1])
    huecos = np.flatnonzero(~validos[inicio:ultimo + 1])
    if len(huecos):
        inicio += int(huecos[-1]) + 1
    meses, niveles = meses[inicio:ultimo + 1], niveles[inicio:ultimo + 1]
    R = np.vstack([np.zeros(len(todos)), niveles[1:] / niveles[:-1] - 1])
    idx = [todos.index(a) for a in activos]
    costos = np.array([bt.activo(a).costo for a in todos]) if con_costos else np.zeros(len(todos))
    anios_cov = int(cfg.get("historia_covarianza_anios", 15))
    avisos: list[str] = []
    objetivos: dict[str, dict[int, np.ndarray]] = {m: {} for m in METODOS}
    historia_pesos, historia_supuestos = [], []
    for k in _rebalanceos(meses, minimo_meses, frecuencia):
        t = meses[k]
        sup = asg.supuestos(activos, datos, hasta=t)
        if any(a not in sup for a in activos):
            avisos.append(f"{t.isoformat()[:7]}: sin supuesto para " + ", ".join(a for a in activos if a not in sup) + "; se salta.")
            continue
        ventana = R[max(1, k - 12 * anios_cov + 1):k + 1][:, idx]
        mu = np.array([asg._mensual(asg.nominal(sup[a]["real"], moneda)) for a in activos])
        X = pd.DataFrame(ventana - ventana.mean(axis=0) + mu, columns=activos)
        w_opt, minima = asg.pesos_optimizada(X, volatilidad_objetivo, maximo_por_activo)
        w_hrp = asg.pesos_hrp(X, maximo_por_activo)
        for nombre, w in (("optimizada", w_opt), ("hrp", w_hrp)):
            v = np.zeros(len(todos))
            w = np.where(w < 1e-4, 0.0, w)
            v[idx] = w / w.sum()
            objetivos[nombre][k] = v
        objetivos["benchmark"][k] = np.array([w_bench.get(a, 0.0) for a in todos])
        iguales = np.zeros(len(todos))
        iguales[idx] = 1 / len(activos)
        objetivos["iguales"][k] = iguales
        historia_pesos.append({"fecha": t.isoformat(), "minima": minima,
                               **{m: {a: float(objetivos[m][k][j]) for j, a in enumerate(todos) if objetivos[m][k][j] > 0}
                                  for m in ("optimizada", "hrp")}})
        historia_supuestos.append({"fecha": t.isoformat(), **{a: sup[a]["real"] for a in activos}})
    if not historia_pesos:
        raise ValueError(f"Menos de {minimo_meses} meses de historia en común antes del primer rebalanceo")
    k0 = min(objetivos["benchmark"])
    m_oos = meses[k0:]
    efectivo_id = bt.EFECTIVO[moneda]
    ef = bt.en_moneda(bt.niveles(efectivo_id, m_oos, datos)[0], bt.activo(efectivo_id).moneda, moneda,
                      bt._al_fin_de_mes(datos.trm(), m_oos))
    ef = None if np.isnan(ef).any() else ef
    inflacion = bt._al_fin_de_mes(datos.macro(bt.INFLACION[moneda]), m_oos)
    inflacion = None if np.isnan(inflacion).all() else inflacion
    series, resultados = {}, {}
    for m in METODOS:
        indice, rotacion, costo = _simular(R, k0, objetivos[m], costos)
        series[m] = indice
        met = bt.metricas(indice, m_oos, ef, inflacion)
        met.update(rotacion_anual=rotacion, costos_anuales=costo)
        resultados[m] = {"nombre": NOMBRES[m], "metricas": met, "ventanas": bt.ventanas(indice, inflacion)}
    for m in METODOS:
        resultados[m]["contra_benchmark"] = _contra(series[m], series["benchmark"])
        # Últimos 5 años, aparte: lo más reciente puede contar otra historia
        if len(m_oos) > 61:
            resultados[m]["contra_benchmark_5a"] = _contra(series[m][-61:], series["benchmark"][-61:])
    if minimo_meses < 60:
        avisos.append("Con menos de 5 años de historia la covarianza es poco confiable.")
    avisos.append("La inflación esperada es la de hoy en todas las fechas, y los TES y el Tesoro se aproximan desde su tasa.")
    return {
        "periodo": {"desde": m_oos[0].isoformat(), "hasta": m_oos[-1].isoformat(), "meses": len(m_oos) - 1},
        "parametros": {"activos": activos, "moneda": moneda, "volatilidad_objetivo": volatilidad_objetivo,
                       "maximo_por_activo": maximo_por_activo, "frecuencia": frecuencia, "con_costos": con_costos,
                       "benchmark": w_bench},
        "nombres": {a: bt.activo(a).nombre for a in todos},
        "metodos": resultados,
        "serie": [{"fecha": d.isoformat(), **{m: float(series[m][i]) for m in METODOS}} for i, d in enumerate(m_oos)],
        "pesos": historia_pesos, "supuestos": historia_supuestos, "avisos": avisos,
    }


# --------------------------------------------------------------------------- puntaje de factores
def validar_factores(costo: float = 0.005, desde_oos: date = date(2018, 1, 1)) -> dict:
    """Tercio superior del puntaje mensual contra todas las acciones con puntaje, a pesos iguales y neto de costos.

    Cada mes se compra a pesos iguales lo que esté en el grupo y se gana su ``retorno_siguiente``; el costo
    es ``costo`` por cada peso comprado o vendido al cambiar la lista (la fracción de la cartera que se
    reemplaza, dos veces: venta y compra)."""
    p = storage.leer_tabla("gold", "fact_puntaje_mensual")
    if p is None or p.is_empty():
        raise ValueError("Sin puntajes mensuales (gold/fact_puntaje_mensual)")
    p = p.filter(pl.col("retorno_siguiente").is_not_null()).sort("fecha")
    fechas = p.get_column("fecha").unique().sort().to_list()

    def serie(filtro) -> tuple[list[float], list[float]]:
        brutos, netos, antes = [], [], set()
        for f in fechas:
            g = p.filter((pl.col("fecha") == f) & filtro)
            if g.is_empty():
                brutos.append(0.0)
                netos.append(0.0)
                antes = set()
                continue
            ahora = set(g.get_column("especie").to_list())
            r = float(g.get_column("retorno_siguiente").mean())
            reemplazo = 1.0 if not antes else 1 - len(ahora & antes) / max(len(ahora), 1)
            brutos.append(r)
            netos.append(r - 2 * costo * reemplazo)
            antes = ahora
        return brutos, netos

    sup_b, sup_n = serie(pl.col("tercio") == "superior")
    uni_b, uni_n = serie(pl.lit(True))

    def resumen(desde: date | None) -> dict:
        ks = [i for i, f in enumerate(fechas) if desde is None or f >= desde]
        if len(ks) < 24:
            return {}
        salida = {"meses": len(ks), "desde": fechas[ks[0]].isoformat()}
        for nombre, b, n in (("superior", sup_b, sup_n), ("universo", uni_b, uni_n)):
            nb = np.array([n[i] for i in ks])
            salida[nombre] = {"retorno_anual_bruto": float(np.prod([1 + b[i] for i in ks]) ** (12 / len(ks)) - 1),
                              "retorno_anual_neto": float(np.prod(1 + nb) ** (12 / len(ks)) - 1),
                              "volatilidad": float(np.std(nb, ddof=1) * math.sqrt(12))}
        d = [sup_n[i] - uni_n[i] for i in ks]
        media, t, pv = newey_west(d, 3)
        salida["exceso_neto_anual"], salida["t"], salida["p"] = float(media * 12), float(t), float(pv)
        return salida

    return {"costo": costo, "todo": resumen(None), "fuera_de_muestra": resumen(desde_oos),
            "acciones_por_mes": int(p.group_by("fecha").len().get_column("len").median())}
