"use strict";
// Aplicativo local Invest: páginas sobre la API de invest.app.servidor. Sin librerías externas.

// ------------------------------------------------------------------ utilidades
const $ = (s) => document.querySelector(s);
const NS = "http://www.w3.org/2000/svg";
const estado = { variables: {}, activos: [], info: null };

function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const h of hijos.flat(Infinity)) if (h != null && h !== false) e.append(h instanceof Node ? h : String(h));
  return e;
}
function sv(tag, attrs = {}, texto) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (texto != null) e.textContent = texto;
  return e;
}
async function api(ruta, opciones) {
  const r = await fetch(ruta, opciones);
  if (!r.ok) {
    // FastAPI responde {"detail": "..."}: se muestra el motivo, no el JSON crudo
    const texto = await r.text();
    let detalle = texto;
    try { detalle = JSON.parse(texto).detail ?? texto; } catch (_) { /* no era JSON */ }
    throw new Error(`${r.status} · ${typeof detalle === "string" ? detalle : JSON.stringify(detalle)}`);
  }
  return r.json();
}
const postear = (ruta, cuerpo) => api(ruta, { method: "POST", headers: { "Content-Type": "application/json", "X-Invest": "1" }, body: JSON.stringify(cuerpo || {}) });

const NF = (d) => new Intl.NumberFormat("es-CO", { minimumFractionDigits: d, maximumFractionDigits: d });
const num = (x, d = 1) => x == null ? "—" : NF(d).format(x);
const pct = (x, d = 1) => x == null ? "—" : NF(d).format(x * 100) + " %";
const pp = (x, d = 2) => x == null ? "—" : NF(d).format(x) + " %";
const veces = (x, d = 2) => x == null ? "—" : NF(d).format(x) + "x";
function pesos(x) {
  if (x == null) return "—";
  const a = Math.abs(x);
  if (a >= 1e12) return "$ " + NF(1).format(x / 1e12) + " billones";
  if (a >= 1e9) return "$ " + NF(1).format(x / 1e9) + " mil M";
  if (a >= 1e6) return "$ " + NF(1).format(x / 1e6) + " M";
  return "$ " + NF(0).format(x);
}
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fecha = (s) => { if (!s) return "—"; const [y, m, d] = s.slice(0, 10).split("-"); return `${+d} ${MESES[+m - 1]} ${y}`; };
const fechaCorta = (s) => { const [y, m] = s.slice(0, 7).split("-"); return `${MESES[+m - 1]} ${y.slice(2)}`; };
const fechaDia = (s) => { const [, m, d] = s.slice(0, 10).split("-"); return `${+d} ${MESES[+m - 1]}`; };
const diasEntre = (a, b) => (Date.parse(b.slice(0, 10)) - Date.parse(a.slice(0, 10))) / 864e5;
// Periodos de los gráficos (los mismos códigos que el graficador del servidor)
const PERIODOS = { "1s": ["1S", 7], "1m": ["1M", 31], "3m": ["3M", 92], "6m": ["6M", 182], ytd: ["En el año", null],
  "1a": ["1A", 365], "3a": ["3A", 1095], "5a": ["5A", 1826], "10a": ["10A", 3652], max: ["Máx.", null] };
// Días hacia atrás desde el último dato; "En el año" llega al último cierre del año anterior; "Máx." = null
function diasPeriodo(id) {
  if (id === "ytd") { const h = new Date(); return Math.ceil((h - new Date(h.getFullYear() - 1, 11, 31)) / 864e5); }
  return PERIODOS[id]?.[1] ?? null;
}
// Grupo de botones de periodo; `ids` en orden; llama a cambiar(id) al elegir
function botonesPeriodo(ids, actual, cambiar) {
  const g = el("div", { class: "grupo", role: "group", "aria-label": "Periodo" });
  const pintar = () => g.replaceChildren(...ids.map((id) => el("button", { type: "button", "aria-pressed": String(actual === id),
    title: id === "ytd" ? "Lo corrido del año, desde el último cierre del año anterior" : null,
    onclick: () => { actual = id; pintar(); cambiar(id); } }, PERIODOS[id][0])));
  pintar();
  return g;
}
// Filtra puntos {x: fecha} al periodo, contado desde el último dato
function enPeriodo(puntos, id, campo = "x") {
  const dias = diasPeriodo(id);
  if (dias == null || !puntos.length) return puntos;
  const ultimo = puntos[puntos.length - 1][campo];
  return puntos.filter((p) => diasEntre(p[campo], ultimo) <= dias);
}
function segunFormato(v, formato) {
  switch (formato) {
    case "porcentaje": return pct(v);
    case "porcentaje_puntos": return pp(v);
    case "veces": return veces(v);
    case "pesos": return pesos(v);
    case "puntaje": return num(v, 1);
    case "si_no": return v == null ? "—" : (v ? "sí" : "no");
    default: return typeof v === "number" ? num(v, 2) : (v ?? "—");
  }
}
function banda(p) {
  if (p == null) return "b-nd";
  if (p >= 8) return "b-fuerte"; if (p >= 6) return "b-bueno"; if (p >= 4) return "b-neutral"; return "b-debil";
}
const COLOR_BANDA = { "b-fuerte": "#3DD68C", "b-bueno": "#6E9BFF", "b-neutral": "#F5B54A", "b-debil": "#FF7A6B", "b-nd": "#5B6B8C" };
const notaPuntaje = (p) => el("span", { class: "nota-puntaje " + banda(p) }, p == null ? "N/D" : num(p, 1));
const CUADRANTE = { ambos_altos: "Ambos altos", fundamental_alto: "Fundamental alto", tecnico_alto: "Técnico alto", ambos_bajos: "Ambos bajos" };
const nombreActivo = (r) => r.nombre_corto || r.emisor_corto || r.nemotecnico || r.especie;

// ------------------------------------------------------------------ tooltip y explicación de variables
const tip = $("#tip");
function mostrarTip(ev, titulo, filas) {
  tip.replaceChildren(el("b", {}, titulo), ...filas.map(([a, b]) => el("div", { class: "r" }, el("span", {}, a), el("span", {}, b))));
  tip.style.display = "block";
  tip.style.left = Math.min(ev.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
  tip.style.top = Math.min(ev.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
}
const ocultarTip = () => { tip.style.display = "none"; };

const pop = $("#popover");
function info(variableId, valorTexto) {
  return el("button", {
    type: "button", class: "info", "aria-label": "Qué es " + (estado.variables[variableId]?.nombre || variableId),
    onclick: (ev) => { ev.stopPropagation(); abrirVariable(variableId, ev.currentTarget, valorTexto); },
  }, iconoInfo());
}
function iconoInfo() {
  const s = sv("svg", { width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" });
  s.append(sv("circle", { cx: 8, cy: 8, r: 6.75, fill: "none", stroke: "currentColor", "stroke-width": 1.5 }),
    sv("path", { d: "M8 7.2v4", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round" }),
    sv("circle", { cx: 8, cy: 4.8, r: 0.95, fill: "currentColor" }));
  return s;
}
function abrirVariable(id, ancla, valorTexto) {
  const v = estado.variables[id];
  pop.replaceChildren();
  if (!v) { pop.append(el("p", {}, "Sin explicación todavía para " + id + ".")); }
  else {
    // append nativo: un null se volvería el texto "null", así que se filtran los vacíos
    pop.append(...[
      el("button", { type: "button", class: "info cerrar", "aria-label": "Cerrar", onclick: cerrarPop }, "✕"),
      el("div", { class: "t" }, "Sobre esta variable · " + v.nombre + (v.revisado ? "" : " (borrador)")),
      el("p", {}, el("strong", {}, "Qué es: "), v.que_es),
      el("p", {}, el("strong", {}, "Qué hace: "), v.que_hace),
      el("p", {}, el("strong", {}, "Para qué sirve: "), v.para_que_sirve),
      el("p", {}, el("strong", {}, "Cómo leerla: "), v.como_leer),
      valorTexto ? el("p", { class: "formula" }, "Aquí: " + valorTexto) : null,
      el("p", { class: "formula" }, "Fórmula: " + v.formula),
      el("a", { href: "#/aprender/" + v.id, onclick: cerrarPop, style: { color: "var(--acento)", fontWeight: 600, fontSize: "13px" } }, "Saber más →")].filter(Boolean));
  }
  pop.hidden = false;
  const r = ancla.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
  pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + "px";
}
function mostrarPop(ancla, nodos) {
  pop.replaceChildren(el("button", { type: "button", class: "info cerrar", "aria-label": "Cerrar", onclick: cerrarPop }, "✕"), ...nodos.filter(Boolean));
  pop.hidden = false;
  const r = ancla.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + "px";
  pop.style.top = Math.max(8, Math.min(r.bottom + 6, innerHeight - pop.offsetHeight - 8)) + "px";
}
function cerrarPop() { pop.hidden = true; }

// ------------------------------------------------------------------ cómo se calcula cada puntaje
const NOMBRE_FACTOR = { valor: "Valor", calidad: "Calidad", crecimiento: "Crecimiento", momentum: "Momentum", riesgo: "Riesgo" };
const textoGrupo = (g) => g === "universo" ? "el universo líquido del mes" : g === "bancos" ? "los bancos del CUIF" : "su sector (" + g + ")";
const signo = (x, d = 2) => (x < 0 ? "− " : "") + num(Math.abs(x), d);
// "1,75 + 0,56 − 0,16": suma escrita sin "+ −"
const suma = (xs) => xs.map((x, i) => i === 0 ? signo(x) : (x < 0 ? " − " : " + ") + num(Math.abs(x), 2)).join("");
function botonCalculo(etiqueta, abrir) {
  return el("button", { type: "button", class: "boton-calculo", "aria-label": "Cómo se calcula " + etiqueta,
    onclick: (ev) => { ev.stopPropagation(); abrir(ev.currentTarget); } }, "¿cómo?");
}
// Una métrica: z robusto frente a su grupo, con su dirección, y el paso a 1-10
function explicarMetrica(r, esc, ancla) {
  const f = (x) => segunFormato(x, r.formato);
  const nombre = r.variable || r.elemento;
  const pasos = [el("div", { class: "t" }, "Cómo se calcula · " + nombre)];
  if (r.valor == null) {
    pasos.push(el("p", {}, "La acción no tiene dato de esta métrica en la fecha del puntaje, así que no cuenta: el factor " +
      (NOMBRE_FACTOR[r.factor] || r.factor) + " se promedia con las demás métricas que sí tienen dato (nunca se rellena con 5)."));
    return mostrarPop(ancla, pasos);
  }
  const dir = r.direccion ?? 1;
  pasos.push(el("p", {}, el("strong", {}, "1. Valor de la acción: "), f(r.valor), "."),
    estado.variables[r.elemento] ? el("p", { class: "formula" }, "Fórmula: " + estado.variables[r.elemento].formula) : null,
    el("p", {}, el("strong", {}, "2. Grupo con que se compara: "), textoGrupo(r.grupo_comparacion), r.pares != null ? ` · ${r.pares} acciones con dato.` : ".",
      r.grupo_comparacion === "universo" ? " (Un sector se usa solo si reúne " + esc.minimo_pares + " acciones líquidas y al menos " + esc.minimo_pares_metrica + " con esta métrica.)" : ""));
  if (r.mediana == null || r.escala == null || !(r.escala > 0)) {
    pasos.push(el("p", {}, "El grupo no tiene suficiente dispersión o pares para esta métrica en esa fecha, así que no se puntúa."));
    return mostrarPop(ancla, pasos);
  }
  const zCrudo = dir * (r.valor - r.mediana) / r.escala;
  const limitado = Math.abs(zCrudo) > esc.z_max + 1e-9;
  pasos.push(
    el("p", {}, el("strong", {}, "3. Referencia del grupo: "), "mediana ", f(r.mediana), " y desviación robusta ", f(r.escala),
      " (1,4826 × la desviación absoluta mediana; no se deja arrastrar por un valor extremo)."),
    el("p", {}, el("strong", {}, "4. Dirección: "), dir > 0 ? "más es mejor (+1)." : "menos es mejor (−1): un valor por debajo de la mediana suma."),
    el("p", { class: "formula" }, `z = ${dir > 0 ? "+1" : "−1"} × (${f(r.valor)} − ${f(r.mediana)}) / ${f(r.escala)} = ${signo(zCrudo)}`
      + (limitado ? ` → se limita a ${signo(Math.sign(zCrudo) * esc.z_max, 0)}` : "")),
    el("p", {}, el("strong", {}, "5. Puntaje: "), `${num(esc.centro, 1)} + ${num(esc.pendiente, 1)} × z, entre 1 y 10.`),
    el("p", { class: "formula" }, `${num(esc.centro, 1)} + ${num(esc.pendiente, 1)} × (${signo(r.z)}) = ${num(r.puntaje, 1)}`),
    el("p", {}, `Lectura: z = 0 es la mediana del grupo (${num(esc.centro, 1)}); cada desviación robusta mueve ${num(esc.pendiente, 1)} puntos.`
      + (r.percentil != null ? ` Le va mejor que al ${num(r.percentil * 100, 0)} % del grupo en esta métrica.` : "")),
  );
  mostrarPop(ancla, pasos);
}
// Un factor: promedio de los z de sus métricas con dato
function explicarFactor(factor, auditoria, esc, ancla) {
  const a = auditoria.find((x) => x.nivel === "factor" && x.elemento === factor);
  const metricas = auditoria.filter((x) => x.nivel === "metrica" && x.factor === factor);
  const con = metricas.filter((x) => x.z != null);
  const pasos = [el("div", { class: "t" }, "Cómo se calcula · factor " + (NOMBRE_FACTOR[factor] || factor)),
    el("p", {}, "Promedio simple de los z de sus métricas que tienen dato; luego se pasa a 1-10 con la misma escala."),
    ...metricas.map((x) => el("p", { class: "formula" }, `${x.variable || x.elemento}: ` + (x.z == null ? "sin dato (no cuenta)" : "z " + signo(x.z))))];
  if (!con.length || a?.z == null) pasos.push(el("p", {}, "Ninguna métrica tiene dato: el factor queda N/D y no cuenta en el global."));
  else pasos.push(el("p", { class: "formula" }, `z del factor = (${suma(con.map((x) => x.z))}) / ${con.length} = ${signo(a.z)}`),
    el("p", { class: "formula" }, `Puntaje = ${num(esc.centro, 1)} + ${num(esc.pendiente, 1)} × (${signo(a.z)}) = ${num(a.puntaje, 1)}`));
  mostrarPop(ancla, pasos);
}
// El global (y los ejes de la matriz): promedio ponderado de los z de los factores con dato
function explicarGlobal(elemento, auditoria, esc, ancla) {
  const factores = elemento === "global" ? Object.keys(esc.pesos) : esc[elemento];
  const filas = factores.map((f) => auditoria.find((x) => x.nivel === "factor" && x.elemento === f) || { elemento: f, z: null });
  const con = filas.filter((x) => x.z != null);
  const g = auditoria.find((x) => x.elemento === elemento);
  const pesoTotal = con.reduce((t, x) => t + (esc.pesos[x.elemento] ?? 1), 0);
  const iguales = factores.every((f) => (esc.pesos[f] ?? 1) === (esc.pesos[factores[0]] ?? 1));
  const titulo = elemento === "global" ? "puntaje global" : "eje " + elemento;
  const pasos = [el("div", { class: "t" }, "Cómo se calcula · " + titulo),
    el("p", {}, `Promedio ${iguales ? "" : "ponderado "}de los z de ${factores.map((f) => NOMBRE_FACTOR[f] || f).join(", ")}, solo con los que tienen dato` +
      (elemento === "global" ? `; se necesitan al menos ${esc.minimo_factores_global}.` : ".")),
    ...filas.map((x) => el("p", { class: "formula" }, `${NOMBRE_FACTOR[x.elemento] || x.elemento}: ` + (x.z == null ? "N/D (no cuenta)" : "z " + signo(x.z) + (iguales ? "" : " · peso " + num(esc.pesos[x.elemento], 1)))))];
  if (g?.z == null) pasos.push(el("p", {}, elemento === "global" && con.length < esc.minimo_factores_global
    ? `Solo ${con.length} factor(es) con dato: el global queda N/D para no comparar esta acción con las que tienen todos.` : "Sin dato suficiente: queda N/D."));
  else pasos.push(el("p", { class: "formula" }, iguales
      ? `z = (${suma(con.map((x) => x.z))}) / ${con.length} = ${signo(g.z)}`
      : `z = Σ(peso × z) / ${num(pesoTotal, 1)} = ${signo(g.z)}`),
    el("p", { class: "formula" }, `Puntaje = ${num(esc.centro, 1)} + ${num(esc.pendiente, 1)} × (${signo(g.z)}) = ${num(g.puntaje, 1)}`));
  if (elemento === "tecnico") pasos.push(el("p", {}, "En una acción poco líquida el eje técnico queda vacío: la media de 200 se calcularía con negocios esporádicos."));
  mostrarPop(ancla, pasos);
}
document.addEventListener("click", (e) => { if (!pop.hidden && !pop.contains(e.target)) cerrarPop(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarPop(); });

// ------------------------------------------------------------------ gráficos (SVG propio)
function lineas(caja, series, op = {}) {
  // series: [{nombre, color, puntos: [{x: 'AAAA-MM-DD', y}], discontinua}] sobre un solo eje
  caja.replaceChildren();
  const W = Math.max(caja.clientWidth || 600, 320), H = op.alto || 240, m = { l: 56, r: op.derecha || 16, t: 10, b: 24 };
  const todas = series.flatMap((s) => s.puntos.filter((p) => p.y != null && isFinite(p.y)));
  if (!todas.length) { caja.append(el("div", { class: "vacio" }, op.vacio || "Sin datos.")); return; }
  const xs = [...new Set(todas.map((p) => p.x))].sort();
  const ix = new Map(xs.map((x, i) => [x, i]));
  let y0 = op.min ?? Math.min(...todas.map((p) => p.y)), y1 = op.max ?? Math.max(...todas.map((p) => p.y));
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.06; if (op.min == null) y0 -= pad; if (op.max == null) y1 += pad;
  const X = (x) => m.l + (xs.length < 2 ? 0 : ix.get(x) / (xs.length - 1)) * (W - m.l - m.r);
  const Y = (y) => H - m.b - (y - y0) / (y1 - y0) * (H - m.t - m.b);
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": op.titulo || "Gráfico" });
  const fy = op.fy || ((v) => num(v, 1));
  for (let i = 0; i <= 4; i++) {
    const v = y0 + (y1 - y0) * i / 4;
    s.append(sv("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: "#1A2540" }), sv("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fy(v)));
  }
  const paso = Math.max(1, Math.ceil(xs.length / 7));
  let rotuloAnterior = null;
  // Periodos cortos (hasta 4 meses): rótulos por día; si no, por mes
  const porDia = xs.length > 1 && /^\d{4}-\d{2}-\d{2}/.test(xs[0]) && diasEntre(xs[0], xs[xs.length - 1]) <= 125;
  xs.forEach((x, i) => {
    if (i % paso !== 0) return;
    const rotulo = op.fx ? op.fx(x) : porDia ? fechaDia(x) : fechaCorta(x);
    if (rotulo === rotuloAnterior) return;  // dos marcas en el mismo mes repetían el rótulo
    rotuloAnterior = rotulo;
    s.append(sv("text", { x: X(x), y: H - 6, "text-anchor": "middle" }, rotulo));
  });
  for (const se of series) {
    let d = "", abierto = false;
    for (const p of se.puntos) {
      if (p.y == null || !isFinite(p.y)) { abierto = false; continue; }
      d += (abierto ? "L" : "M") + X(p.x).toFixed(1) + "," + Y(p.y).toFixed(1); abierto = true;
    }
    s.append(sv("path", { d, fill: "none", stroke: se.color, "stroke-width": se.grosor || 2, "stroke-dasharray": se.discontinua ? "6 5" : null, "stroke-linejoin": "round" }));
  }
  const cruz = sv("line", { y1: m.t, y2: H - m.b, stroke: "#5B6B8C", visibility: "hidden" });
  s.append(cruz);
  const zona = sv("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" });
  zona.addEventListener("pointermove", (ev) => {
    const r = s.getBoundingClientRect();
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((ev.clientX - r.left - m.l) / (W - m.l - m.r) * (xs.length - 1))));
    const x = xs[i];
    cruz.setAttribute("x1", X(x)); cruz.setAttribute("x2", X(x)); cruz.setAttribute("visibility", "visible");
    mostrarTip(ev, fecha(x), series.map((se) => { const p = se.puntos.find((q) => q.x === x); return [se.nombre, p && p.y != null ? fy(p.y) : "—"]; }));
  });
  zona.addEventListener("pointerleave", () => { cruz.setAttribute("visibility", "hidden"); ocultarTip(); });
  s.append(zona);
  caja.append(s);
}

// ------------------------------------------------------------------ precio: línea o velas, con medias móviles
const MEDIAS = [["sma20", "MM 20", "#F5B54A"], ["sma50", "MM 50", "#B48CFF"], ["sma100", "MM 100", "#4CC9F0"],
  ["sma200", "MM 200", "#9AA4B8"], ["ema20", "MME 20", "#FF8FB1"], ["ema50", "MME 50", "#7FD1AE"]];
const SUBE = "#3DD68C", BAJA = "#FF7A6B";
function prefPrecio() {
  try { return { tipo: "linea", cada: "auto", medias: ["sma200"], ...JSON.parse(localStorage.getItem("invest.precio") || "{}") }; }
  catch (_) { return { tipo: "linea", cada: "auto", medias: ["sma200"] }; }
}
function guardarPrefPrecio(p) { try { localStorage.setItem("invest.precio", JSON.stringify(p)); } catch (_) { /* sin almacenamiento */ } }
const claveSemana = (s) => { const d = new Date(s.slice(0, 10) + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
// Tamaño de cada vela: clave del periodo que agrupa los días
const CLAVE_VELA = {
  dia: (s) => s.slice(0, 10), semana: claveSemana, mes: (s) => s.slice(0, 7),
  trimestre: (s) => s.slice(0, 4) + "-T" + Math.ceil(+s.slice(5, 7) / 3), anio: (s) => s.slice(0, 4),
};
const TAMANOS_VELA = [["dia", "1 día", "diarias"], ["semana", "1 semana", "semanales"], ["mes", "1 mes", "mensuales"],
  ["trimestre", "1 trimestre", "trimestrales"], ["anio", "1 año", "anuales"]];
const MAX_VELAS = 1500;   // más velas que eso no caben ni de un píxel en un gráfico normal
// Velas por día, semana, mes, trimestre o año. Con apertura, máximo, mínimo y cierre de la Bolsa en todos los días del
// periodo, la vela es la real; si no, va del último precio del periodo anterior al último del periodo,
// con el rango de los precios promedio diarios de la SFC (aproximada)
function agruparVelas(serie, cada) {
  const clave = CLAVE_VELA[cada] || CLAVE_VELA.dia;
  const grupos = [];
  for (const r of serie) {
    if (r.precio_ajustado == null) continue;
    const k = clave(r.fecha);
    if (!grupos.length || grupos[grupos.length - 1].k !== k) grupos.push({ k, filas: [] });
    grupos[grupos.length - 1].filas.push(r);
  }
  let anterior = null;
  return grupos.map(({ filas }) => {
    const ult = filas[filas.length - 1];
    const real = filas.every((r) => r.apertura != null && r.maximo != null && r.minimo != null && r.cierre != null);
    let o, h, l, c;
    if (real) {
      o = filas[0].apertura; c = ult.cierre;
      h = Math.max(...filas.map((r) => r.maximo)); l = Math.min(...filas.map((r) => r.minimo));
    } else {
      const ps = filas.map((r) => r.precio_ajustado);
      o = anterior ?? ps[0]; c = ps[ps.length - 1];
      h = Math.max(o, ...ps); l = Math.min(o, ...ps);
    }
    anterior = real ? ult.precio_ajustado : c;
    return { x: ult.fecha, desde: filas[0].fecha, o, h, l, c, real, fila: ult };
  });
}
function velas(caja, barras, medias, op = {}) {
  caja.replaceChildren();
  const W = Math.max(caja.clientWidth || 600, 320), H = op.alto || 280, m = { l: 56, r: 16, t: 10, b: 24 };
  if (!barras.length) { caja.append(el("div", { class: "vacio" }, "Sin datos.")); return; }
  const vals = [...barras.flatMap((b) => [b.h, b.l]), ...medias.flatMap((md) => barras.map((b) => b.fila[md[0]]).filter((v) => v != null))];
  let y0 = Math.min(...vals), y1 = Math.max(...vals);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
  const n = barras.length, paso = (W - m.l - m.r) / Math.max(n, 1);
  const X = (i) => m.l + paso * (i + 0.5);
  const Y = (y) => H - m.b - (y - y0) / (y1 - y0) * (H - m.t - m.b);
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": op.titulo || "Velas" });
  const fy = op.fy || ((v) => num(v, 1));
  for (let i = 0; i <= 4; i++) {
    const v = y0 + (y1 - y0) * i / 4;
    s.append(sv("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: "#1A2540" }), sv("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fy(v)));
  }
  const porDia = n > 1 && diasEntre(barras[0].x, barras[n - 1].x) <= 125;
  const cadaRot = Math.max(1, Math.ceil(n / 7)); let rotAnt = null;
  barras.forEach((b, i) => {
    if (i % cadaRot !== 0) return;
    const r = porDia ? fechaDia(b.x) : fechaCorta(b.x);
    if (r === rotAnt) return; rotAnt = r;
    s.append(sv("text", { x: X(i), y: H - 6, "text-anchor": "middle" }, r));
  });
  const ancho = Math.max(1, Math.min(14, paso * 0.62));
  barras.forEach((b, i) => {
    const color = b.c >= b.o ? SUBE : BAJA;
    s.append(sv("line", { x1: X(i), x2: X(i), y1: Y(b.h), y2: Y(b.l), stroke: color, "stroke-width": 1 }));
    const yA = Y(Math.max(b.o, b.c)), yB = Y(Math.min(b.o, b.c));
    s.append(sv("rect", { x: X(i) - ancho / 2, y: yA, width: ancho, height: Math.max(1, yB - yA), fill: b.real ? color : "none",
      stroke: color, "stroke-width": b.real ? 0 : 1 }));
  });
  for (const [k, , color] of medias) {
    let d = "", abierto = false;
    barras.forEach((b, i) => {
      const v = b.fila[k];
      if (v == null) { abierto = false; return; }
      d += (abierto ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1); abierto = true;
    });
    s.append(sv("path", { d, fill: "none", stroke: color, "stroke-width": 1.5, "stroke-linejoin": "round" }));
  }
  const cruz = sv("line", { y1: m.t, y2: H - m.b, stroke: "#5B6B8C", visibility: "hidden" });
  s.append(cruz);
  const zona = sv("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" });
  zona.addEventListener("pointermove", (ev) => {
    const r = s.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - m.l) / paso)));
    const b = barras[i];
    cruz.setAttribute("x1", X(i)); cruz.setAttribute("x2", X(i)); cruz.setAttribute("visibility", "visible");
    const titulo = b.desde === b.x ? fecha(b.x) : `${fecha(b.desde)} a ${fecha(b.x)}`;
    mostrarTip(ev, titulo, [["Apertura", fy(b.o)], ["Máximo", fy(b.h)], ["Mínimo", fy(b.l)], ["Cierre", fy(b.c)],
      ["Variación", pct(b.o ? b.c / b.o - 1 : null, 1)], ...medias.map(([k, nombre]) => [nombre, b.fila[k] == null ? "—" : fy(b.fila[k])]),
      ["Origen", b.fila.provisional ? "Bolsa, provisional (sin SFC aún)" : b.real ? "Bolsa de Colombia" : "precios promedio (aprox.)"]]);
  });
  zona.addEventListener("pointerleave", () => { cruz.setAttribute("visibility", "hidden"); ocultarTip(); });
  s.append(zona);
  caja.append(s);
}
// Panel de precio con periodo, línea o velas, periodicidad de las velas y medias móviles. `cargar(dias)`
// devuelve la serie de /api/ficha/<especie>/precio. `conMedias`: false en acciones poco líquidas
function panelPrecio(cargar, op = {}) {
  const pref = prefPrecio();
  let periodo = op.periodo || "1a";
  const caja = el("div"), cajaLeyenda = el("div"), nota = el("p", { class: "desc" });
  const conMedias = op.conMedias !== false;
  const grupo = (opciones, actual, cambiar, etiqueta) => {
    const g = el("div", { class: "grupo", role: "group", "aria-label": etiqueta });
    const pintar = () => g.replaceChildren(...opciones.map(([id, t, titulo]) => el("button", { type: "button", "aria-pressed": String(actual() === id), title: titulo || null,
      onclick: () => { cambiar(id); pintar(); } }, t)));
    pintar(); return g;
  };
  const tipo = grupo([["linea", "Línea"], ["velas", "Velas"]], () => pref.tipo, (id) => { pref.tipo = id; guardarPrefPrecio(pref); filaVela.hidden = id !== "velas"; pintar(); }, "Tipo de gráfico");
  // Tamaño de cada vela, independiente del marco de tiempo; se desactiva el que daría menos de 2 velas o
  // más de MAX_VELAS en el marco elegido
  const cada = el("div", { class: "grupo", role: "group", "aria-label": "Tamaño de cada vela" });
  const conteo = (c) => new Set(serie.filter((r) => r.precio_ajustado != null).map((r) => CLAVE_VELA[c](r.fecha))).size;
  const autoVela = () => TAMANOS_VELA.map(([c]) => c).find((c) => conteo(c) <= 130) || "anio";
  const pintarCada = () => cada.replaceChildren(...[["auto", "Auto"], ...TAMANOS_VELA].map(([id, t]) => {
    const n = id === "auto" ? null : conteo(id);
    const fuera = n != null && serie.length && (n < 2 || n > MAX_VELAS);
    return el("button", { type: "button", "aria-pressed": String(pref.cada === id), disabled: fuera,
      title: id === "auto" ? "Hasta unas 130 velas en el marco de tiempo" : fuera ? (n < 2 ? "Daría menos de 2 velas en este marco de tiempo" : `Daría ${n} velas: demasiadas para verse`) : `${n} velas en este marco de tiempo`,
      onclick: () => { pref.cada = id; guardarPrefPrecio(pref); pintar(); } }, t);
  }));
  const rotulo = (t) => el("span", { class: "rotulo-control" }, t);
  const filaVela = el("div", { class: "control" }, rotulo("Tamaño de cada vela"), cada);
  filaVela.hidden = pref.tipo !== "velas";
  const medias = el("div", { class: "grupo", role: "group", "aria-label": "Medias móviles" },
    MEDIAS.map(([k, nombre, color]) => el("button", { type: "button", "aria-pressed": String(pref.medias.includes(k)), disabled: !conMedias,
      title: k.startsWith("ema") ? "Media exponencial (pesa más lo reciente)" : "Media simple de las últimas sesiones",
      onclick: (ev) => { pref.medias = pref.medias.includes(k) ? pref.medias.filter((x) => x !== k) : [...pref.medias, k];
        ev.currentTarget.setAttribute("aria-pressed", String(pref.medias.includes(k))); guardarPrefPrecio(pref); pintar(); } },
      el("i", { class: "muestra-media", style: { background: color } }), nombre)));
  let serie = [];
  const pintar = () => {
    const elegidas = conMedias ? MEDIAS.filter(([k]) => pref.medias.includes(k)) : [];
    const fy = (x) => num(x, x < 100 ? 2 : 0);
    pintarCada();
    if (pref.tipo === "velas") {
      // Un tamaño que no cabe en el marco elegido pasa al automático (sin olvidar la elección)
      const n = pref.cada === "auto" ? null : conteo(pref.cada);
      const c = pref.cada === "auto" || n < 2 || n > MAX_VELAS ? autoVela() : pref.cada;
      const barras = agruparVelas(serie, c);
      velas(caja, barras, elegidas, { alto: op.alto || 300, titulo: "Velas del precio ajustado", fy });
      const reales = barras.filter((b) => b.real).length;
      const nombreVela = TAMANOS_VELA.find(([id]) => id === c)[2];
      nota.textContent = `${barras.length} velas ${nombreVela} en ${PERIODOS[periodo][0] === "Máx." ? "toda la historia" : "el marco de " + PERIODOS[periodo][0]}`
        + `${c !== pref.cada ? " (tamaño automático)" : ""}. `
        + (reales === barras.length ? "Todas con apertura, máximo, mínimo y cierre de la Bolsa."
          : (reales ? `${reales} de ${barras.length} con datos de la Bolsa (rellenas); las huecas son aproximadas: ` : "Velas aproximadas (huecas): ")
            + "la SFC solo publica el precio promedio del día, así que van del último precio del periodo anterior al último del periodo, con el rango de los promedios diarios. Las reales se acumulan desde la primera lectura de la Bolsa (23-nov-2026).");
      cajaLeyenda.replaceChildren(leyenda([[SUBE, "Sube"], [BAJA, "Baja"], ...elegidas.map(([, nombre, color]) => [color, nombre, "linea"])]));
    } else {
      lineas(caja, [{ nombre: "Precio ajustado", color: "#E6EAF2", puntos: serie.map((r) => ({ x: r.fecha, y: r.precio_ajustado })), grosor: 2.25 },
        ...elegidas.map(([k, nombre, color]) => ({ nombre, color, puntos: serie.map((r) => ({ x: r.fecha, y: r[k] })), grosor: 1.5 }))],
      { alto: op.alto || 300, titulo: "Precio ajustado por dividendos y sus medias móviles", fy });
      nota.textContent = "";
      cajaLeyenda.replaceChildren(leyenda([["#E6EAF2", "Precio ajustado por dividendos", "linea"], ...elegidas.map(([, nombre, color]) => [color, nombre, "linea"])]));
    }
    const prov = serie.filter((r) => r.provisional);
    if (prov.length) nota.textContent += ` ${prov.length === 1 ? "El " + fecha(prov[0].fecha) + " es" : "Del " + fecha(prov[0].fecha) + " al " + fecha(prov[prov.length - 1].fecha) + " son"} cierre de la Bolsa, provisional hasta que la SFC publique (1 o 2 días hábiles).`;
    if (!conMedias) nota.textContent += " Acción poco líquida: las medias móviles abarcarían negocios de meses y no se dibujan.";
  };
  const recargar = async () => { serie = await cargar(diasPeriodo(periodo) ?? 36500); pintar(); };
  const nodo = el("section", { class: "panel ancho" },
    el("h2", {}, op.titulo || "Precio"),
    el("div", { class: "controles-precio" },
      el("div", { class: "control" }, rotulo("Marco de tiempo"),
        botonesPeriodo(["1s", "1m", "3m", "6m", "ytd", "1a", "3a", "5a", "10a", "max"], periodo, (id) => { periodo = id; recargar(); })),
      el("div", { class: "control" }, rotulo("Gráfico"), tipo), filaVela,
      el("div", { class: "control" }, rotulo("Medias móviles"), medias)),
    caja, cajaLeyenda, nota);
  requestAnimationFrame(recargar);
  return nodo;
}

function leyenda(items) {
  return el("div", { class: "leyenda" }, items.map(([color, texto, tipo]) => el("span", {}, el("i", { class: tipo === "linea" ? "linea" : "", style: { background: color } }), texto)));
}

// Mapa de árbol "squarified" (Bruls, Huizing y van Wijk)
function cuadricular(items, x, y, w, h) {
  const total = items.reduce((a, b) => a + b.valor, 0);
  const salida = [];
  let resto = items.map((it) => ({ ...it, area: it.valor / total * w * h }));
  while (resto.length) {
    const corto = Math.min(w, h);
    let fila = [], peor = Infinity;
    for (const it of resto) {
      const prueba = [...fila, it];
      const s = prueba.reduce((a, b) => a + b.area, 0);
      const mx = Math.max(...prueba.map((p) => p.area)), mn = Math.min(...prueba.map((p) => p.area));
      const p = Math.max(corto * corto * mx / (s * s), s * s / (corto * corto * mn));
      if (p > peor) break;
      fila = prueba; peor = p;
    }
    const s = fila.reduce((a, b) => a + b.area, 0);
    if (w >= h) {
      const ancho = s / h; let yy = y;
      for (const it of fila) { const alto = it.area / ancho; salida.push({ ...it, x, y: yy, w: ancho, h: alto }); yy += alto; }
      x += ancho; w -= ancho;
    } else {
      const alto = s / w; let xx = x;
      for (const it of fila) { const ancho = it.area / alto; salida.push({ ...it, x: xx, y, w: ancho, h: alto }); xx += ancho; }
      y += alto; h -= alto;
    }
    resto = resto.slice(fila.length);
  }
  return salida;
}
function mapaArbol(caja, items, op) {
  caja.replaceChildren();
  const W = Math.max(caja.clientWidth || 600, 320), H = op.alto || 380;
  const validos = items.filter((i) => i.valor > 0).sort((a, b) => b.valor - a.valor);
  if (!validos.length) { caja.append(el("div", { class: "vacio" }, "Sin datos.")); return; }
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": op.titulo });
  for (const r of cuadricular(validos, 0, 0, W, H)) {
    const g = sv("g", { style: "cursor:pointer" });
    g.append(sv("rect", { x: r.x + 1.5, y: r.y + 1.5, width: Math.max(r.w - 3, 0), height: Math.max(r.h - 3, 0), rx: 6, fill: op.color(r) }));
    // Solo se rotula lo que cabe; el resto se lee en el tooltip
    if (r.w > r.etiqueta.length * 7.4 + 16 && r.h > 34) {
      g.append(sv("text", { x: r.x + 10, y: r.y + 22, class: "et" }, r.etiqueta));
      if (r.h > 52 && r.w > (r.sub || "").length * 6.4 + 16) g.append(sv("text", { x: r.x + 10, y: r.y + 40, class: "et2" }, r.sub));
    } else if (r.w > 34 && r.h > 20) {
      // Recuadro pequeño: el nombre recortado en letra menor (completo en el tooltip)
      const n = Math.floor((r.w - 12) / 6.4);
      if (n >= 3) g.append(sv("text", { x: r.x + 6, y: r.y + 15, class: "et2" }, r.etiqueta.length > n ? r.etiqueta.slice(0, n - 1) + "…" : r.etiqueta));
    }
    g.addEventListener("pointermove", (ev) => mostrarTip(ev, r.etiqueta, r.filas));
    g.addEventListener("pointerleave", ocultarTip);
    if (r.href) g.addEventListener("click", () => { location.hash = r.href; });
    s.append(g);
  }
  caja.append(s);
}
// Divergente: rojo – gris – verde (retornos)
function divergente(v, lim) {
  if (v == null) return "#2A3448";
  const t = Math.max(-1, Math.min(1, v / lim));
  const mezcla = (a, b, k) => "#" + [0, 2, 4].map((i) => Math.round(parseInt(a.slice(1 + i, 3 + i), 16) * (1 - k) + parseInt(b.slice(1 + i, 3 + i), 16) * k).toString(16).padStart(2, "0")).join("");
  return t < 0 ? mezcla("#2A3448", "#8A2E26", -t) : mezcla("#2A3448", "#1F7A4F", t);
}

function dispersion(caja, puntos, op) {
  // puntos: [{x, y, etiqueta, color, href, filas}] en escala 1-10
  caja.replaceChildren();
  const W = Math.max(caja.clientWidth || 600, 320), H = op.alto || 460, m = { l: 48, r: 16, t: 12, b: 40 };
  const X = (v) => m.l + (v - 1) / 9 * (W - m.l - m.r), Y = (v) => H - m.b - (v - 1) / 9 * (H - m.t - m.b);
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": op.titulo });
  for (const t of [1, 3, 5.5, 8, 10]) {
    const medio = t === 5.5;
    s.append(sv("line", { x1: X(t), x2: X(t), y1: Y(1), y2: Y(10), stroke: medio ? "#5B6B8C" : "#1A2540", "stroke-dasharray": medio ? "4 3" : null }));
    s.append(sv("line", { y1: Y(t), y2: Y(t), x1: X(1), x2: X(10), stroke: medio ? "#5B6B8C" : "#1A2540", "stroke-dasharray": medio ? "4 3" : null }));
    s.append(sv("text", { x: X(t), y: H - m.b + 16, "text-anchor": "middle" }, num(t, t % 1 ? 1 : 0)));
    s.append(sv("text", { x: m.l - 8, y: Y(t) + 4, "text-anchor": "end" }, num(t, t % 1 ? 1 : 0)));
  }
  s.append(sv("text", { x: (X(1) + X(10)) / 2, y: H - 6, "text-anchor": "middle", class: "et2" }, op.ejeX));
  const yM = (Y(1) + Y(10)) / 2;
  s.append(sv("text", { x: 12, y: yM, "text-anchor": "middle", class: "et2", transform: `rotate(-90 12 ${yM})` }, op.ejeY));
  for (const [qx, qy, a, t] of op.cuadrantes || []) s.append(sv("text", { x: X(qx), y: Y(qy), "text-anchor": a }, t));
  // Rótulos sin choques: para cada punto se prueban posiciones a la derecha y a la izquierda, a la misma
  // altura y desplazadas; si ninguna queda libre (de otros rótulos y de los puntos), el rótulo se omite
  // y el nombre queda en el tooltip
  const ocupadas = [];
  const centros = puntos.map((p) => ({ x: X(p.x), y: Y(p.y) }));
  const libre = (x0, x1, y, cx, cy) => !ocupadas.some((o) => o.x0 < x1 && o.x1 > x0 && Math.abs(o.y - y) < 12)
    && !centros.some((c) => (c.x !== cx || c.y !== cy) && c.x + 7 > x0 && c.x - 7 < x1 && Math.abs(c.y - (y - 4)) < 11)
    && x0 >= m.l && x1 <= W - m.r;
  for (const p of [...puntos].sort((a, b) => Y(a.y) - Y(b.y))) {
    const cx = X(p.x), cy = Y(p.y), ancho = p.etiqueta.length * 6.6;
    let pos = null;
    for (const dy of [0, -12, 12, -24, 24]) {
      for (const izq of [false, true]) {
        const x0 = izq ? cx - 10 - ancho : cx + 10, ly = cy + 4 + dy;
        if (libre(x0, x0 + ancho, ly, cx, cy)) { pos = { izq, ly, x0 }; break; }
      }
      if (pos) break;
    }
    if (pos) ocupadas.push({ x0: pos.x0, x1: pos.x0 + ancho, y: pos.ly });
    const g = sv("g", { style: "cursor:pointer", tabindex: 0, "aria-label": p.etiqueta });
    g.append(sv("circle", { cx, cy, r: 14, fill: "transparent" }), sv("circle", { cx, cy, r: 6, fill: p.color, stroke: "#0B1220", "stroke-width": 2 }));
    if (pos) g.append(sv("text", { x: pos.izq ? cx - 10 : cx + 10, y: pos.ly, "text-anchor": pos.izq ? "end" : "start", class: "et2" }, p.etiqueta));
    g.addEventListener("pointermove", (ev) => mostrarTip(ev, p.etiqueta, p.filas));
    g.addEventListener("pointerleave", ocultarTip);
    g.addEventListener("click", () => { location.hash = p.href; });
    g.addEventListener("keydown", (ev) => { if (ev.key === "Enter") location.hash = p.href; });
    s.append(g);
  }
  caja.append(s);
}

// Tabla ordenable: columnas [{k, t, f, izq, v, info}]
function tabla(columnas, filas, op = {}) {
  let orden = { k: op.orden || null, asc: op.asc ?? false };
  const t = el("table");
  const pintar = () => {
    t.replaceChildren();
    const tr = el("tr");
    for (const c of columnas) {
      const th = el("th", { class: c.izq ? "izq" : "", scope: "col", onclick: () => { orden = { k: c.k, asc: orden.k === c.k ? !orden.asc : !!c.izq }; pintar(); } },
        c.t + (orden.k === c.k ? (orden.asc ? " ▲" : " ▼") : ""));
      if (c.info) th.append(info(c.info));
      tr.append(th);
    }
    t.append(el("thead", {}, tr));
    const val = (r, c) => c.v ? c.v(r) : r[c.k];
    const datos = orden.k ? [...filas].sort((a, b) => {
      const c = columnas.find((x) => x.k === orden.k); const x = val(a, c), y = val(b, c);
      if (x == null) return 1; if (y == null) return -1;
      const r = typeof x === "string" ? x.localeCompare(y, "es") : x - y; return orden.asc ? r : -r;
    }) : filas;
    const tb = el("tbody");
    for (const r of datos) {
      const fila = el("tr", { class: op.clic ? "clic" : "", onclick: op.clic ? () => op.clic(r) : null });
      for (const c of columnas) {
        const contenido = c.f ? c.f(r) : (r[c.k] ?? "—");
        fila.append(el("td", { class: c.izq ? "izq" : "" }, contenido));
      }
      tb.append(fila);
    }
    t.append(tb);
  };
  pintar();
  return el("div", { class: "tabla-caja" }, t);
}
function csv(nombre, columnas, filas) {
  const esc = (v) => { const s = v == null ? "" : String(v); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const texto = [columnas.map((c) => c.t).join(";"), ...filas.map((r) => columnas.map((c) => esc(c.v ? c.v(r) : r[c.k])).join(";"))].join("\n");
  const a = el("a", { href: URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv" })), download: nombre });
  document.body.append(a); a.click(); a.remove();
}

const panel = (titulo, ...hijos) => el("section", { class: "panel" }, titulo ? el("h2", {}, titulo) : null, ...hijos);
// Botón "Ver precios de ahora": lectura manual de la Bolsa durante la sesión (15 min de retraso), guardada
// aparte del cierre. Al terminar vuelve a pintar la página.
function botonAhora(texto = "Ver precios de ahora") {
  const estadoTxt = el("span", { class: "nota" });
  const b = el("button", { type: "button", class: "boton", title: "Abre una ventana de la Bolsa de Colombia y lee la tabla del día (15 minutos de retraso). No se guarda como cierre." }, texto);
  b.onclick = async () => {
    b.disabled = true; estadoTxt.textContent = "Leyendo la Bolsa (se abre una ventana)…";
    const r = await postear("/api/acciones/leer_en_curso");
    if (!r.ok) { estadoTxt.textContent = r.problemas.join("; "); b.disabled = false; return; }
    const sondeo = setInterval(async () => {
      const t = await api("/api/acciones/" + r.trabajo);
      if (!t.fin) return;
      clearInterval(sondeo); b.disabled = false;
      const ultima = [...t.salida].reverse().find((x) => /bvc_en_curso/.test(x)) || "";
      estadoTxt.textContent = t.codigo === 0 ? "Listo." : "No se pudo leer: " + ultima.slice(0, 160);
      if (t.codigo === 0) ir();
    }, 1500);
  };
  return el("span", { style: { display: "inline-flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, b, estadoTxt);
}
const horaCorta = (iso) => iso ? new Date(iso).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" }) : "";

const kpi = (l, v, d, clase, varId) => el("div", {}, el("div", { class: "l" }, l, varId ? info(varId) : null), el("div", { class: "v" }, v), d ? el("div", { class: "d " + (clase || "") }, d) : null);
const cargando = () => el("div", { class: "vacio" }, "Cargando…");
// Recorta un texto largo en el último espacio antes del límite y agrega "…" (el texto completo va en el title)
const recortar = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(" ", n) > n * 0.6 ? t.lastIndexOf(" ", n) : n).trimEnd() + "…";

// ------------------------------------------------------------------ páginas
const paginas = {};

paginas.mercado = async (v) => {
  const d = await api("/api/mercado");
  v.append(el("div", { class: "encabezado" }, el("div", {}, el("h1", {}, "Mercado y país"), el("div", { class: "sub" }, "Colombia · datos al " + fecha(estado.info?.ultimo_precio)))));
  const k = Object.fromEntries(d.kpis.map((r) => [r.serie_id, r]));
  const delta = (r, fmtD) => r && r.anterior != null ? fmtD(r.valor - r.anterior) : null;
  const claseD = (r) => r && r.anterior != null ? (r.valor >= r.anterior ? "sube" : "baja") : "";
  const ind = el("section", { class: "indicadores", "aria-label": "Indicadores" });
  const trm = k.trm_usd_cop, tpm = k.banrep_59, inf = k.inflacion_co_12m, col = k.msci_colcap, t10 = k.fred_dgs10, vix = k.fred_vixcls;
  ind.append(
    kpi("TRM", trm ? "$ " + num(trm.valor, 2) : "—", trm ? "vigente el " + fecha(trm.fecha) : null, "", "trm_usd_cop"),
    kpi("Tasa BanRep", tpm ? pp(tpm.valor) : "—", tpm ? "al " + fecha(tpm.fecha) : null, "", "banrep_59"),
    kpi("Inflación anual", inf ? pp(inf.valor) : "—", inf ? fechaCorta(inf.fecha) : null, "", "inflacion_co_12m"),
    kpi("MSCI COLCAP", col ? num(col.valor, 2) : "—", col && delta(col, (x) => (x >= 0 ? "+" : "") + num(x / col.anterior * 100, 2) + " % en la sesión del " + fecha(col.fecha)), claseD(col)),
    kpi("Tesoro EE. UU. 10 años", t10 ? pp(t10.valor) : "—", vix ? "VIX " + num(vix.valor, 1) : null));
  v.append(ind);
  const ahora = await api("/api/en_curso");
  v.append(panel(null,
    el("div", { class: "encabezado" },
      el("h2", {}, ahora.precios.length ? `Ahora en la Bolsa · ${horaCorta(ahora.hora)} (15 min de retraso)` : "Ahora en la Bolsa"),
      botonAhora()),
    ahora.precios.length
      ? el("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: "6px 20px" } },
          ahora.precios.slice(0, 18).map((r) => el("a", { href: "#/ficha/" + r.especie, class: "evento", style: { justifyContent: "space-between" } },
            el("strong", {}, r.nemotecnico || r.nombre_corto), el("span", {}, num(r.precio, r.precio < 100 ? 2 : 0), " ",
              el("span", { class: (r.variacion || 0) >= 0 ? "sube" : "baja" }, pct(r.variacion, 1))))))
      : el("p", { class: "desc" }, "Durante la sesión (9:30 a. m. a 3:55 p. m.), el botón lee la tabla de la Bolsa con 15 minutos de retraso y muestra aquí el último precio de cada acción, su variación del día y, en la Ficha y Mi cartera, los múltiplos y el valor a ese precio. Se guarda aparte del cierre: el cierre del día sigue llegando con «Leer la Bolsa de Colombia» después de las 4:15 p. m."),
    ahora.precios.length ? el("p", { class: "desc" }, `Ordenadas por monto negociado en el día. ${ahora.estado || ""}. No es el cierre: el cierre llega con «Leer la Bolsa de Colombia» después de las 4:15 p. m. (Salud de datos).`) : null));

  const cajaMapa = el("div");
  let colorPor = "retorno_1m";
  const botonesMapa = el("div", { class: "grupo", role: "group", "aria-label": "Color del mapa" });
  const opciones = [["retorno_1m", "Retorno 1 mes"], ["retorno_12m", "Retorno 12 meses"], ["puntaje_global", "Puntaje"]];
  const liquidas = el("input", { type: "checkbox", id: "solo-liquidas", checked: true });
  const pintarMapa = () => {
    const filas = d.mapa.filter((r) => !liquidas.checked || r.en_universo);
    mapaArbol(cajaMapa, filas.map((r) => ({
      valor: r.capitalizacion, etiqueta: r.nemotecnico || r.emisor_corto || r.especie,
      sub: colorPor === "puntaje_global" ? "Puntaje " + num(r.puntaje_global, 1) : pct(r[colorPor]),
      href: "#/ficha/" + r.especie, r,
      filas: [["Empresa", r.emisor_corto || "—"], ["Capitalización", pesos(r.capitalizacion)], ["Retorno 1 mes", pct(r.retorno_1m)],
        ["Retorno 12 meses", pct(r.retorno_12m)], ["Puntaje global", num(r.puntaje_global, 1)], ["Caída desde máx. 52 sem.", pct(r.caida_desde_max_52s)]],
    })), {
      alto: 380, titulo: "Mapa del mercado por capitalización",
      color: (it) => colorPor === "puntaje_global" ? (it.r.puntaje_global == null ? "#2A3448" : divergente(it.r.puntaje_global - 5.5, 3)) : divergente(it.r[colorPor], colorPor === "retorno_1m" ? 0.1 : 0.3),
    });
    botonesMapa.replaceChildren(...opciones.map(([k2, t]) => el("button", { type: "button", "aria-pressed": String(colorPor === k2), onclick: () => { colorPor = k2; pintarMapa(); } }, t)));
  };
  liquidas.addEventListener("change", pintarMapa);
  v.append(el("div", { class: "fila" },
    el("section", { class: "panel ancho" },
      el("div", { class: "encabezado" }, el("h2", {}, "Mapa del mercado · tamaño = capitalización"), botonesMapa),
      cajaMapa,
      el("div", { class: "encabezado" }, leyenda([["#8A2E26", "baja"], ["#2A3448", "neutro"], ["#1F7A4F", "sube"]]),
        el("label", { style: { fontSize: "12px", color: "var(--tenue)", display: "flex", gap: "6px", alignItems: "center" } }, liquidas, "Solo acciones líquidas")),
      el("p", { class: "desc" }, "La capitalización de acciones casi sin negocios (p. ej. después de una OPA) puede verse inflada: el filtro las oculta.")),
    panel("Movimientos del " + fecha(d.fecha_movimientos),
      d.movimientos.length ? d.movimientos.map((r) => el("div", { class: "evento" },
        el("a", { href: "#/ficha/" + r.especie, style: { fontWeight: 600, minWidth: "90px" } }, r.nemotecnico || r.nombre_corto),
        el("span", { class: r.retorno_total >= 0 ? "sube" : "baja", style: { minWidth: "64px", textAlign: "right" } }, pct(r.retorno_total, 1)),
        el("span", { class: "nota" }, r.eventos ? "¿Por qué? " + r.eventos : "Sin información relevante publicada esos días"))) : el("div", { class: "vacio" }, "Sin movimientos."))));
  requestAnimationFrame(pintarMapa);

  const cajaIndice = el("div"), cajaMacro = el("div");
  const catalogo = await api("/api/macro");
  const selector = el("select", { "aria-label": "Serie macro", style: { height: "32px", background: "var(--fondo)", border: "1px solid var(--borde-boton)", borderRadius: "6px" } },
    catalogo.map((c) => el("option", { value: c.serie_id }, `${c.corto} (${c.categoria})`)));
  selector.value = catalogo.some((c) => c.serie_id === "trm_usd_cop") ? "trm_usd_cop" : catalogo[0]?.serie_id;
  let periodoMacro = "10a", periodoIndice = "1a";
  const pintarMacro = async () => {
    if (!catalogo.length) { cajaMacro.replaceChildren(el("div", { class: "vacio" }, "Todavía no hay series macro.")); return; }
    const c = catalogo.find((x) => x.serie_id === selector.value);
    const datos = await api("/api/macro/" + selector.value + "?dias=" + (diasPeriodo(periodoMacro) ?? 36500));
    const esPct = ["pct", "%"].includes(c?.unidad);
    lineas(cajaMacro, [{ nombre: c?.corto, color: "#6E9BFF", puntos: datos.map((r) => ({ x: r.fecha, y: r.valor })) }],
      { alto: 220, titulo: c?.nombre, fy: (x) => esPct ? pp(x) : num(x, x > 100 ? 0 : 2),
        vacio: datos.length ? "Sin datos en este periodo." : "Esta serie no tiene datos en este periodo (las mensuales necesitan al menos 3 meses)." });
  };
  selector.addEventListener("change", pintarMacro);
  const pintarIndice = async () => {
    const serie = periodoIndice === "1a" ? d.indice : await api("/api/indice_universo?dias=" + (diasPeriodo(periodoIndice) ?? 36500));
    const base = serie[0]?.valor;
    lineas(cajaIndice, [{ nombre: "Universo", color: "#6E9BFF", puntos: serie.map((r) => ({ x: r.fecha, y: r.valor / base * 100 })) }], { alto: 220, titulo: "Índice del universo", fy: (x) => num(x, 0) });
  };
  v.append(el("div", { class: "fila" },
    el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Índice del universo líquido"),
      botonesPeriodo(["1s", "1m", "3m", "6m", "ytd", "1a", "3a", "5a", "max"], periodoIndice, (id) => { periodoIndice = id; pintarIndice(); })), cajaIndice,
      el("p", { class: "desc" }, "Retorno total con pesos iguales de las acciones líquidas, base 100 al inicio del periodo. Sirve de referencia mientras el MSCI COLCAP acumula historia.")),
    el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Macro"), selector,
      botonesPeriodo(["1m", "3m", "6m", "ytd", "1a", "3a", "5a", "10a", "max"], periodoMacro, (id) => { periodoMacro = id; pintarMacro(); })), cajaMacro)));
  requestAnimationFrame(() => { pintarIndice(); pintarMacro(); });

  const TIPOS = { dividendo_ex: "Fecha ex", dividendo_pago: "Pago de dividendo", banrep_decision: "Banco de la República", dane_ipc: "IPC del DANE" };
  v.append(panel("Próximos 45 días", d.eventos.length ? tabla([
    { k: "fecha", t: "Fecha", izq: true, f: (r) => fecha(r.fecha) + (r.estimada ? " (estimada)" : "") },
    { k: "tipo", t: "Evento", izq: true, f: (r) => TIPOS[r.tipo] || r.tipo },
    { k: "emisor", t: "Emisor", izq: true, f: (r) => r.emisor + (r.nemotecnico ? " · " + r.nemotecnico : r.clase_accion && r.clase_accion !== "ordinaria" ? " · " + r.clase_accion : "") },
    { k: "descripcion", t: "Detalle", izq: true },
    { k: "valor", t: "Valor", f: (r) => r.tipo.startsWith("dividendo") ? num(r.valor, 2) + (r.moneda && r.moneda !== "COP" ? " " + r.moneda : "") : "" },
  ], d.eventos) : el("div", { class: "vacio" }, "Nada programado.")));
};

paginas.screener = async (v) => {
  const d = await api("/api/screener");
  let elegido = null, sector = "", soloUniverso = true, minimo = 0;
  v.append(el("div", { class: "encabezado" }, el("div", {}, el("h1", {}, "Screener"),
    el("div", { class: "sub" }, `Corrida del ${fecha(d.fecha)}` + (d.fecha_anterior ? ` · comparada con la del ${fecha(d.fecha_anterior)}` : "") + " · puntajes informativos"))));
  const botones = el("div", { class: "grupo", role: "group", "aria-label": "Screeners predefinidos" });
  const sectores = [...new Set(d.filas.map((r) => r.sector || r.sector_sfc).filter(Boolean))].sort();
  const selSector = el("select", { "aria-label": "Sector", style: { height: "32px", background: "var(--fondo)", border: "1px solid var(--borde-boton)", borderRadius: "6px" }, onchange: (e) => { sector = e.target.value; pintar(); } },
    el("option", { value: "" }, "Todos los sectores"), sectores.map((s) => el("option", { value: s }, s)));
  const chkU = el("input", { type: "checkbox", checked: true, onchange: (e) => { soloUniverso = e.target.checked; pintar(); } });
  const minP = el("input", { type: "number", min: 1, max: 10, step: 0.5, value: "", placeholder: "mín.", style: { width: "70px", height: "32px", background: "var(--fondo)", border: "1px solid var(--borde-boton)", borderRadius: "6px", padding: "0 6px" }, oninput: (e) => { minimo = +e.target.value || 0; pintar(); } });
  const descripcion = el("p", { class: "desc" });
  const caja = el("div");
  const cols = [
    { k: "nemotecnico", t: "Acción", izq: true, f: (r) => el("a", { href: "#/ficha/" + r.especie, style: { fontWeight: 600 } }, r.nemotecnico || r.nombre_corto || r.especie), v: (r) => r.nemotecnico || r.especie },
    { k: "sector", t: "Sector", izq: true, f: (r) => (r.sector || r.sector_sfc || "—").slice(0, 28), v: (r) => r.sector || r.sector_sfc || "" },
    { k: "puntaje_global", t: "Global", f: (r) => notaPuntaje(r.puntaje_global), info: "puntaje_global" },
    { k: "puntaje_valor", t: "Valor", f: (r) => notaPuntaje(r.puntaje_valor) },
    { k: "puntaje_calidad", t: "Calidad", f: (r) => notaPuntaje(r.puntaje_calidad) },
    { k: "puntaje_crecimiento", t: "Crecim.", f: (r) => notaPuntaje(r.puntaje_crecimiento) },
    { k: "puntaje_momentum", t: "Momentum", f: (r) => notaPuntaje(r.puntaje_momentum) },
    { k: "puntaje_riesgo", t: "Riesgo", f: (r) => notaPuntaje(r.puntaje_riesgo) },
    { k: "p_vl", t: "P/VL", f: (r) => veces(r.p_vl), info: "p_vl" },
    { k: "p_u", t: "P/U", f: (r) => veces(r.p_u, 1), info: "p_u" },
    { k: "rendimiento_dividendo_12m", t: "Div. 12m", f: (r) => pct(r.rendimiento_dividendo_12m), info: "rendimiento_dividendo_12m" },
    { k: "roe_12m", t: "ROE", f: (r) => pct(r.roe_12m), info: "roe_12m" },
    { k: "ev_ebitda", t: "EV/EBITDA", f: (r) => veces(r.ev_ebitda, 1), info: "ev_ebitda" },
    { k: "deuda_neta_ebitda", t: "Deuda n./EBITDA", f: (r) => veces(r.deuda_neta_ebitda, 1), info: "deuda_neta_ebitda" },
    { k: "margen_ebitda_12m", t: "Mg. EBITDA", f: (r) => pct(r.margen_ebitda_12m), info: "margen_ebitda_12m" },
    { k: "momentum_12_1", t: "Mom. 12-1", f: (r) => pct(r.momentum_12_1), info: "momentum_12_1" },
    { k: "capitalizacion", t: "Capitalización", f: (r) => pesos(r.capitalizacion) },
    { k: "tercio_validado", t: "Validados", f: (r) => r.tercio_validado || "—", info: "percentil_validado" },
  ];
  const pintar = () => {
    let filas = d.filas;
    if (elegido) { const s = d.screeners.find((x) => x.id === elegido); filas = filas.filter((r) => s.especies.includes(r.especie)); }
    if (sector) filas = filas.filter((r) => (r.sector || r.sector_sfc) === sector);
    if (soloUniverso && !elegido) filas = filas.filter((r) => r.en_universo);
    if (minimo) filas = filas.filter((r) => (r.puntaje_global ?? 0) >= minimo);
    const s = d.screeners.find((x) => x.id === elegido);
    descripcion.replaceChildren(s ? `${s.descripcion}. Entraron: ${s.nuevas.length ? s.nuevas.join(", ") : "ninguna"}. Salieron: ${s.salieron.length ? s.salieron.join(", ") : "ninguna"}.` : "Todas las acciones con puntaje. Clic en un encabezado para ordenar; clic en la acción para abrir su ficha.");
    caja.replaceChildren(tabla(cols, filas, { orden: "puntaje_global" }));
    botones.replaceChildren(el("button", { type: "button", "aria-pressed": String(!elegido), onclick: () => { elegido = null; pintar(); } }, "Todas"),
      ...d.screeners.map((x) => el("button", { type: "button", "aria-pressed": String(elegido === x.id), onclick: () => { elegido = x.id; pintar(); } }, `${x.nombre} (${x.especies.length})`)));
    exportar.onclick = () => csv(`screener_${elegido || "todas"}_${d.fecha}.csv`, cols, filas);
  };
  const exportar = el("button", { type: "button", class: "boton" }, "Exportar CSV");
  v.append(el("section", { class: "panel" },
    botones,
    el("div", { class: "encabezado" }, el("div", { style: { display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" } }, selSector,
      el("label", { style: { fontSize: "12px", color: "var(--tenue)", display: "flex", gap: "6px", alignItems: "center" } }, chkU, "Solo universo líquido"),
      el("label", { style: { fontSize: "12px", color: "var(--tenue)", display: "flex", gap: "6px", alignItems: "center" } }, "Puntaje global", minP)), exportar),
    descripcion, caja));
  pintar();
};

paginas.matriz = async (v) => {
  const d = await api("/api/matriz");
  const informativa = d.filas.some((r) => r.estado === "informativo");
  v.append(el("div", {}, el("h1", {}, "Matriz de decisión"),
    el("div", { class: "sub" }, informativa ? "Informativa: los factores de la matriz todavía no pasan la validación estadística, así que no se traduce a Comprar, Acumular, Vigilar o Evitar." : "Validada")));
  const caja = el("div");
  const TERCIO = { superior: "#A9C2FF", medio: "#6E9BFF", inferior: "#2A4A8C" };
  v.append(el("div", { class: "fila" },
    el("section", { class: "panel ancho" }, el("h2", {}, "Fundamental × técnico · 1 a 10", info("cuadrante")), caja,
      leyenda([[TERCIO.superior, "Tercio superior de los factores validados"], [TERCIO.medio, "Tercio medio"], [TERCIO.inferior, "Tercio inferior"], ["#5B6B8C", "Fuera del universo"]]),
      el("p", { class: "desc" }, "El eje técnico queda vacío (y la acción no aparece) cuando la acción no es líquida. El color muestra lo que sí tiene respaldo estadístico: el tercio según momentum 12-1 y rendimiento por dividendo.")),
    panel("Evidencia de los factores",
      tabla([
        { k: "factor", t: "Factor", izq: true },
        { k: "veredicto", t: "Veredicto", izq: true, f: (r) => el("span", { class: r.veredicto === "validado" ? "estado-ok" : "estado-medio" }, r.veredicto.replace("_", " ")) },
        { k: "ic_medio", t: "IC", f: (r) => num(r.ic_medio, 3) },
        { k: "ic_t", t: "t", f: (r) => num(r.ic_t, 1) },
        { k: "exceso_superior_neto", t: "Exceso neto", f: (r) => pct(r.exceso_superior_neto, 2) },
      ], d.validacion),
      el("a", { href: "/tablero", target: "_blank", style: { color: "var(--acento)", fontWeight: 600, fontSize: "13px" } }, "Abrir el tablero de los factores validados →"))));
  requestAnimationFrame(() => dispersion(caja, d.filas.filter((r) => r.puntaje_tecnico != null).map((r) => ({
    x: r.puntaje_fundamental, y: r.puntaje_tecnico, etiqueta: r.nemotecnico || r.emisor_corto || r.especie,
    color: r.en_universo ? (TERCIO[r.tercio_validado] || "#6E9BFF") : "#5B6B8C", href: "#/ficha/" + r.especie,
    filas: [["Fundamental", num(r.puntaje_fundamental, 1)], ["Técnico", num(r.puntaje_tecnico, 1)], ["Global", num(r.puntaje_global, 1)],
      ["Cuadrante", CUADRANTE[r.cuadrante] || "—"], ["Factores validados", r.tercio_validado || "—"]],
  })), { alto: 480, titulo: "Matriz fundamental por técnico", ejeX: "Puntaje fundamental (valor, calidad, crecimiento)", ejeY: "Puntaje técnico (momentum)",
    cuadrantes: [[9.9, 9.7, "end", "ambos altos"], [1.1, 9.7, "start", "técnico alto"], [9.9, 1.3, "end", "fundamental alto"], [1.1, 1.3, "start", "ambos bajos"]] }));
};

paginas.ficha = async (v, especie) => {
  if (!especie) {
    v.append(el("h1", {}, "Ficha"), el("div", { class: "vacio" }, "Busque una acción arriba o elíjala en el screener o el mapa."));
    return;
  }
  const d = await api("/api/ficha/" + encodeURIComponent(especie));
  const c = d.cabecera;
  if (d.sin_puntaje) {
    v.append(el("h1", {}, c.nombre_corto || c.nombre), el("div", { class: "vacio" }, "Esta especie no tiene datos recientes para su ficha (sin precio en el último mes)."));
    return;
  }
  const factores = Object.fromEntries(d.auditoria.filter((a) => a.nivel !== "metrica").map((a) => [a.elemento, a]));
  const cab = el("section", { class: "panel", style: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: "12px 28px" } },
    el("div", {}, el("div", { style: { display: "flex", alignItems: "center", gap: "10px" } }, el("h1", {}, c.nombre_corto || c.emisor_nombre), c.nemotecnico ? el("span", { class: "chip gris" }, c.nemotecnico) : null),
      el("div", { class: "sub" }, `${c.sector || c.sector_sfc || "Sin sector"} · ${c.clase_accion || ""} · bursatilidad ${c.iba_categoria || "—"}${c.en_universo ? " · en el universo líquido" : " · fuera del universo"}`)),
    el("div", {}, el("div", { style: { display: "flex", alignItems: "baseline", gap: "8px" } },
        el("span", { style: { fontSize: "26px", fontWeight: 700 } }, num(c.precio_ultimo ?? c.precio, (c.precio_ultimo ?? c.precio) < 100 ? 2 : 0)),
        el("span", { class: "nota", title: c.precio_ultimo != null ? "Cierre de la Bolsa; la SFC publica con 1 o 2 días hábiles de rezago y el puntaje usa su último día" : null },
          "COP al " + fecha(c.fecha_ultimo ?? c.fecha) + (c.precio_ultimo != null ? ` · cierre de la Bolsa (puntaje al ${fecha(c.fecha)})` : ""))),
      d.en_curso ? el("div", { class: "nota", title: "Lectura de la Bolsa durante la sesión, con 15 minutos de retraso. No es el cierre." },
        el("strong", { style: { color: "var(--texto)" } }, "Ahora " + num(d.en_curso.precio, d.en_curso.precio < 100 ? 2 : 0)), " ",
        el("span", { class: (d.en_curso.variacion || 0) >= 0 ? "sube" : "baja" }, pct(d.en_curso.variacion, 1)),
        ` · ${horaCorta(d.en_curso.hora)}, 15 min de retraso`,
        d.en_curso.p_vl != null ? ` · P/VL ${num(d.en_curso.p_vl, 2)}` : "", d.en_curso.p_u != null ? ` · P/U ${num(d.en_curso.p_u, 1)}` : "") : null),
    el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } }, el("span", { class: "nota-puntaje " + banda(c.puntaje_global), style: { fontSize: "17px", padding: "4px 10px" } }, c.puntaje_global == null ? "N/D" : num(c.puntaje_global, 1)),
      el("span", { class: "nota" }, "global de 10", el("br"), "vs " + (c.grupo_comparacion === "universo" ? "el universo" : c.grupo_comparacion)), info("puntaje_global"),
      d.escala ? botonCalculo("el puntaje global", (a) => explicarGlobal("global", d.auditoria, d.escala, a)) : null),
    c.cuadrante ? el("span", { class: "chip" }, (c.decision || CUADRANTE[c.cuadrante]) + (c.estado === "informativo" ? " · informativo" : "")) : null,
    el("div", { style: { display: "flex", flexWrap: "wrap", gap: "6px" } }, d.avisos.map((a) => el("span", { class: "aviso" }, a))));
  v.append(cab);

  const barras = ["valor", "calidad", "crecimiento", "momentum", "riesgo"].map((f) => {
    const a = factores[f]; const p = a?.puntaje;
    return el("div", { class: "barra-factor" }, el("span", {}, f[0].toUpperCase() + f.slice(1)),
      el("div", { class: "riel" }, el("div", { style: { width: p == null ? "0" : p * 10 + "%", background: COLOR_BANDA[banda(p)] } })), notaPuntaje(p),
      d.escala ? botonCalculo("el factor " + f, (ancla) => explicarFactor(f, d.auditoria, d.escala, ancla)) : null);
  });
  const t = d.tecnico || {};
  // En una acción poco líquida la media de 200 abarca negocios de meses o años: no se dibuja ni se usa
  const tecnicoValido = t.tecnico_valido !== false;
  v.append(el("div", { class: "fila" },
    el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } },
      panel("Puntaje por factor · 1 a 10", ...barras,
        leyenda([["#3DD68C", "8–10 Fuerte"], ["#6E9BFF", "6–7,9 Bueno"], ["#F5B54A", "4–5,9 Neutral"], ["#FF7A6B", "1–3,9 Débil"]]),
        el("p", { class: "desc" }, "Un factor sin datos queda en N/D y no cuenta en el global.")),
      panel("Técnico", ...[["Distancia a la media de 200", tecnicoValido ? pct(t.distancia_sma200) : "N/A", "distancia_sma200"], ["RSI 14", tecnicoValido ? num(t.rsi_14, 0) : "N/A", "rsi_14"],
        ["Caída desde máx. 52 sem.", pct(t.caida_desde_max_52s), "caida_desde_max_52s"], ["Retorno 12 meses", pct(t.retorno_12m), "retorno_12m"],
        ["Fuerza relativa 12 meses", pct(t.fuerza_relativa_12m), "fuerza_relativa_12m"]].map(([n, val, id]) =>
        el("div", { class: "evento", style: { justifyContent: "space-between" } }, el("span", {}, n, info(id, val)), el("strong", {}, val))),
        tecnicoValido ? null : el("p", { class: "desc" }, "Acción poco líquida: la media de 200 y el RSI se calcularían con negocios esporádicos (N/A). Los retornos usan el último negocio de hace 12 meses, si lo hubo."))),
    panelPrecio((dias) => api(`/api/ficha/${encodeURIComponent(especie)}/precio?dias=${dias}`), { conMedias: tecnicoValido })));

  const cajaBandas = el("div");  // Valoración (bandas): panel "Valoración frente a su historia"
  v.append(cajaBandas);
  panelBandasFicha(cajaBandas, especie);

  const cajaBanco = el("div");
  v.append(cajaBanco);
  api("/api/ficha/" + encodeURIComponent(especie) + "/banco").then((b) => pintarBanco(cajaBanco, b)).catch(() => cajaBanco.remove());

  const metricas = d.auditoria.filter((a) => a.nivel === "metrica");
  v.append(el("div", { class: "fila" },
    panel("Métricas del puntaje",
      tabla([
        { k: "variable", t: "Métrica", izq: true, f: (r) => el("span", { style: { display: "inline-flex", alignItems: "center" } }, r.variable || r.elemento, info(r.elemento, segunFormato(r.valor, r.formato))) },
        { k: "factor", t: "Factor", izq: true },
        { k: "valor", t: "Valor", f: (r) => segunFormato(r.valor, r.formato) },
        { k: "mediana", t: "Mediana del grupo", f: (r) => r.mediana == null ? "—" : segunFormato(r.mediana, r.formato) },
        { k: "z", t: "z", f: (r) => r.valor == null || r.z == null ? "—" : signo(r.z) },
        { k: "puntaje", t: "Puntaje", f: (r) => el("span", { style: { display: "inline-flex", alignItems: "center", gap: "6px" } },
          notaPuntaje(r.valor == null ? null : r.puntaje), d.escala ? botonCalculo(r.variable || r.elemento, (a) => explicarMetrica(r, d.escala, a)) : null) },
        { k: "pares", t: "Pares", f: (r) => r.pares ?? "—" },
      ], metricas),
      el("p", { class: "desc" }, "Puntaje = 5,5 + 1,5 × z, entre 1 y 10, donde z = dirección × (valor − mediana del grupo) / desviación robusta. Toque «¿cómo?» para ver la cuenta de cada métrica, factor o del global."))));
  v.append(el("div", { class: "fila" },
    panel("Riesgo (fin de mes)",
      tabla([
        { k: "ventana", t: "Ventana", izq: true }, { k: "moneda", t: "Moneda", izq: true },
        { k: "retorno_anual", t: "Retorno anual", f: (r) => pct(r.retorno_anual) },
        { k: "volatilidad_anual", t: "Volatilidad", f: (r) => pct(r.volatilidad_anual, 0), info: "volatilidad_anual" },
        { k: "beta", t: "Beta", f: (r) => num(r.beta, 2), info: "beta" },
        { k: "sharpe", t: "Sharpe", f: (r) => num(r.sharpe, 2), info: "sharpe" },
        { k: "drawdown_maximo", t: "Caída máx.", f: (r) => pct(r.drawdown_maximo, 0), info: "drawdown_maximo" },
        { k: "cvar_95", t: "CVaR 95 %", f: (r) => pct(r.cvar_95), info: "cvar_95" },
      ], d.riesgo))));

  const TIPOS = { dividendo_ex: "Fecha ex", dividendo_pago: "Pago", asamblea_convocatoria: "Convocatoria", asamblea_decision: "Asamblea" };
  v.append(el("div", { class: "fila" },
    panel("¿Por qué se mueve? · información relevante", d.eventos.length ? d.eventos.map((e) => el("div", { class: "evento" }, el("span", { class: "f" }, fecha(e.fecha)), el("span", { title: e.resumen || "" }, recortar(e.resumen || e.tema || "", 220)))) : el("div", { class: "vacio" }, "Sin eventos.")),
    panel("Dividendos y calendario", d.calendario.length ? tabla([
      { k: "fecha", t: "Fecha", izq: true, f: (r) => fecha(r.fecha) + (r.estimada ? " (est.)" : "") },
      { k: "tipo", t: "Tipo", izq: true, f: (r) => TIPOS[r.tipo] || r.tipo },
      { k: "valor", t: "Valor", f: (r) => r.valor == null ? "" : num(r.valor, 2) + " " + (r.moneda || "") },
      { k: "descripcion", t: "Detalle", izq: true, f: (r) => (r.descripcion || "").slice(0, 60) },
    ], d.calendario) : el("div", { class: "vacio" }, "Sin dividendos registrados en el último año."))));

  const colsPares = [
    { k: "nemotecnico", t: "Acción", izq: true, f: (r) => el("a", { href: "#/ficha/" + r.especie, style: { fontWeight: r.especie === especie ? 700 : 500 } }, r.nemotecnico || r.emisor_corto || r.especie), v: (r) => r.nemotecnico || r.especie },
    { k: "precio", t: "Precio", f: (r) => num(r.precio, r.precio < 100 ? 2 : 0) },
    { k: "p_vl", t: "P/VL", f: (r) => veces(r.p_vl) }, { k: "p_u", t: "P/U", f: (r) => veces(r.p_u, 1) },
    { k: "roe_12m", t: "ROE", f: (r) => pct(r.roe_12m) }, { k: "rendimiento_dividendo_12m", t: "Div. 12m", f: (r) => pct(r.rendimiento_dividendo_12m) },
    { k: "ev_ebitda", t: "EV/EBITDA", f: (r) => veces(r.ev_ebitda, 1) }, { k: "deuda_neta_ebitda", t: "Deuda n./EBITDA", f: (r) => veces(r.deuda_neta_ebitda, 1) },
    { k: "en_universo", t: "Líquida", f: (r) => r.en_universo ? "sí" : "no" },
    { k: "puntaje_global", t: "Puntaje", f: (r) => notaPuntaje(r.puntaje_global) },
  ];
  v.append(el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Comparación con su sector"),
    el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, grafEnlaceFicha(c.especie || especie, d.pares),
      el("button", { type: "button", class: "boton", onclick: () => csv(`pares_${especie}.csv`, colsPares, d.pares) }, "Exportar CSV"))), tabla(colsPares, d.pares)));
};

// Sección "Banco" de la ficha: plantilla de bancos con el CUIF (gold/fact_metrica_banco)
function pintarBanco(caja, b) {
  if (!b || !b.tiene) { caja.remove(); return; }
  const a = b.actual || {}, ant = b.anterior || {};
  const hace = (m, f) => ant[m] == null ? null : "hace 12 meses: " + f(ant[m]);
  const tarjeta = (titulo, m, f, varId) => kpi(titulo, f(a[m]), hace(m, f), "", varId || m);
  const notas = [];
  if (b.base === "cuif_suma_bancos") notas.push("Suma simple de los " + b.entidades.split(",").length + " bancos del grupo en el CUIF (sin eliminar operaciones entre ellos).");
  if (b.es_holding) notas.push("Cifras del banco (CUIF de la Superfinanciera, estados separados), no del holding listado.");
  if (b.nota) notas.push(b.nota);
  const cajaSerie = el("div");
  const colores = { rote_12m: "#3DD68C", roe_banco_12m: "#6E9BFF", nim_12m: "#F5B54A", costo_riesgo_12m: "#FF7A6B", indice_cartera_riesgo: "#B48CFF" };
  const nombres = { rote_12m: "ROTE", roe_banco_12m: "ROE", nim_12m: "NIM", costo_riesgo_12m: "Costo del riesgo", indice_cartera_riesgo: "Cartera B a E" };
  const enSerie = Object.keys(colores).filter((m) => b.serie.some((r) => r[m] != null));
  const colsPares = [
    { k: "nombre_entidad", t: "Banco", izq: true, f: (r) => el("span", { style: { fontWeight: r.propio ? 700 : 500 } }, r.nombre_entidad + (r.es_holding ? " *" : "")) },
    { k: "rote_12m", t: "ROTE", f: (r) => pct(r.rote_12m), info: "rote_12m" },
    { k: "roe_banco_12m", t: "ROE", f: (r) => pct(r.roe_banco_12m), info: "roe_banco_12m" },
    { k: "nim_12m", t: "NIM", f: (r) => pct(r.nim_12m), info: "nim_12m" },
    { k: "eficiencia_12m", t: "Eficiencia", f: (r) => pct(r.eficiencia_12m, 0), info: "eficiencia_12m" },
    { k: "costo_riesgo_12m", t: "Costo riesgo", f: (r) => pct(r.costo_riesgo_12m, 2), info: "costo_riesgo_12m" },
    { k: "indice_cartera_riesgo", t: "Cartera B–E", f: (r) => pct(r.indice_cartera_riesgo), info: "indice_cartera_riesgo" },
    { k: "cobertura_cartera_cde", t: "Cobertura", f: (r) => pct(r.cobertura_cartera_cde, 0), info: "cobertura_cartera_cde" },
    { k: "crecimiento_cartera_12m", t: "Crec. cartera", f: (r) => pct(r.crecimiento_cartera_12m), info: "crecimiento_cartera_12m" },
    { k: "fecha_corte", t: "Corte", f: (r) => fechaCorta(r.fecha_corte) },
  ];
  caja.replaceChildren(
    el("section", { class: "panel" },
      el("div", { class: "encabezado" }, el("h2", {}, "Banco · CUIF al " + fecha(b.fecha_corte)),
        el("span", { class: "nota" }, "conocido desde el " + fecha(b.fecha_disponible))),
      notas.length ? el("p", { class: "desc" }, notas.join(" ")) : null,
      el("section", { class: "indicadores", "aria-label": "Rentabilidad del banco" },
        tarjeta("ROTE 12 meses", "rote_12m", (x) => pct(x)), tarjeta("ROE 12 meses", "roe_banco_12m", (x) => pct(x)),
        tarjeta("ROA 12 meses", "roa_banco_12m", (x) => pct(x, 2)), tarjeta("Margen de intereses", "nim_12m", (x) => pct(x, 2)),
        tarjeta("Eficiencia", "eficiencia_12m", (x) => pct(x, 0))),
      el("section", { class: "indicadores", "aria-label": "Riesgo de crédito" },
        tarjeta("Costo del riesgo", "costo_riesgo_12m", (x) => pct(x, 2)), tarjeta("Cartera B a E", "indice_cartera_riesgo", (x) => pct(x)),
        tarjeta("Cartera C a E", "indice_cartera_cde", (x) => pct(x)), tarjeta("Cobertura C a E", "cobertura_cartera_cde", (x) => pct(x, 0))),
      el("section", { class: "indicadores", "aria-label": "Balance" },
        tarjeta("Cartera bruta", "cartera_bruta", pesos), tarjeta("Crecimiento cartera", "crecimiento_cartera_12m", (x) => pct(x)),
        tarjeta("Depósitos", "depositos", pesos), tarjeta("Crecimiento depósitos", "crecimiento_depositos_12m", (x) => pct(x)),
        tarjeta("Cartera / depósitos", "cartera_depositos", (x) => pct(x, 0))),
      el("p", { class: "desc" }, "Las métricas sin dato (—) esperan cuentas del CUIF que el conector aún no ha bajado.")),
    el("div", { class: "fila" },
      el("section", { class: "panel ancho" }, el("h2", {}, "Banco · 5 años"), cajaSerie,
        leyenda(enSerie.map((m) => [colores[m], nombres[m], "linea"]))),
      el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Bancos en el CUIF"),
        el("button", { type: "button", class: "boton", onclick: () => csv(`bancos_${b.emisor_id}.csv`, colsPares, b.pares) }, "Exportar CSV")),
        tabla(colsPares, b.pares), el("p", { class: "desc" }, "* holding: cifras de su banco. Último corte de cada entidad."))));
  requestAnimationFrame(() => lineas(cajaSerie, enSerie.map((m) => ({ nombre: nombres[m], color: colores[m], puntos: b.serie.map((r) => ({ x: r.fecha_corte, y: r[m] })) })),
    { alto: 240, titulo: "Rentabilidad y riesgo del banco", fy: (x) => pct(x, 0), vacio: "Sin serie de 12 meses todavía." }));
}

// ------------------------------------------------------------------ cartera
function elegirCartera(v, alCambiar, pedida) {
  const carteras = estado.info?.carteras || [];
  if (!carteras.length) return null;
  // #/cartera/<id> manda sobre la última elegida
  let actual = (pedida && carteras.some((c) => c.cartera_id === pedida) ? pedida : null) || localStorage.getItem("cartera") || carteras[0].cartera_id;
  if (!carteras.some((c) => c.cartera_id === actual)) actual = carteras[0].cartera_id;
  const sel = el("select", { "aria-label": "Cartera", style: { height: "40px", background: "var(--panel)", border: "1px solid var(--borde-boton)", borderRadius: "8px", padding: "0 10px" },
    onchange: (e) => { localStorage.setItem("cartera", e.target.value); alCambiar(e.target.value); } },
    carteras.map((c) => el("option", { value: c.cartera_id }, `${c.nombre} (${c.tipo})`)));
  sel.value = actual;
  return { sel, actual };
}

const FUENTE_PRECIO = { mercado: "Bolsa", fic_sfc: "valor de la unidad (SFC)", manual: "extracto", operacion: "precio de la operación" };
paginas.cartera = async (v, pedida) => {
  const eleccion = elegirCartera(v, (id) => { location.hash = "#/cartera/" + encodeURIComponent(id); }, pedida);
  if (eleccion && pedida && eleccion.actual !== pedida) {
    v.append(el("div", { class: "aviso" }, `No existe la cartera «${pedida}»; se muestra ${eleccion.actual}.`));
  }
  v.append(el("div", { class: "encabezado" }, el("div", {}, el("h1", {}, "Mi cartera"), el("div", { class: "sub" }, "Valores en pesos, con el último precio disponible")),
    el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, eleccion ? eleccion.sel : null, botonAhora(), el("a", { class: "boton", href: "#/carteras", style: { display: "inline-flex", alignItems: "center" } }, "Registrar transacción"))));
  if (!eleccion) { v.append(panel(null, el("div", { class: "vacio" }, "Todavía no hay carteras. Cree una en ", el("a", { href: "#/carteras", style: { color: "var(--acento)" } }, "Carteras y transacciones"), "."))); return; }
  const d = await api("/api/cartera/" + encodeURIComponent(eleccion.actual));
  if (d.vacia) { v.append(panel(null, el("div", { class: "vacio" }, "Esta cartera no tiene transacciones todavía."))); return; }
  const total = d.posiciones.reduce((a, p) => a + (p.valor_cop || 0), 0);
  const ganancia = d.posiciones.reduce((a, p) => a + (p.ganancia_no_realizada_cop || 0), 0);
  const ult = d.desempeno[d.desempeno.length - 1] || {};
  const anual = d.dividendos.filter((x) => x.fecha <= new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10)).reduce((a, x) => a + (x.total || 0), 0);
  const totalAhora = d.hora_en_curso ? d.posiciones.reduce((a, p) => a + (p.valor_en_curso ?? p.valor_cop ?? 0), 0) : null;
  v.append(el("section", { class: "indicadores" },
    kpi("Valor", pesos(total), "al " + fecha(d.fecha)),
    totalAhora != null ? kpi("Valor ahora", pesos(totalAhora), `${(totalAhora - total) >= 0 ? "+" : ""}${pesos(totalAhora - total)} frente al cierre · ${horaCorta(d.hora_en_curso)}, 15 min de retraso`, totalAhora >= total ? "sube" : "baja") : null,
    kpi("Ganancia no realizada", pesos(ganancia), null, ganancia >= 0 ? "sube" : "baja"),
    kpi("TWR acumulado", pct(ult.twr_acumulado), ult.retorno_benchmark != null ? "mes: " + pct(ult.retorno_mes) + " · bench. " + pct(ult.retorno_benchmark) : null),
    kpi("XIRR desde el inicio", pct(ult.xirr_desde_inicio), "anual efectivo"),
    kpi("Dividendos por cobrar (12 m)", pesos(anual), d.dividendos.length + " pagos anunciados")));
  const cajaMapa = el("div"), cajaValor = el("div");
  const filasDesvio = d.asignacion.filter((a) => a.peso_objetivo != null || a.peso > 0).map((a) => {
    const desvio = a.desvio ?? null;
    return el("div", { class: "barra-factor", style: { gridTemplateColumns: "130px minmax(0,1fr) 64px" } }, el("span", {}, a.clase_activo_id),
      el("div", { class: "riel", style: { position: "relative", height: "14px", background: "var(--linea)" } },
        el("div", { style: { position: "absolute", left: "50%", top: "-2px", width: "1px", height: "18px", background: "#5B6B8C" } }),
        desvio == null ? null : el("div", { style: { position: "absolute", top: "3px", height: "8px", left: desvio < 0 ? (50 + Math.max(desvio * 100, -50)) + "%" : "50%", width: Math.min(Math.abs(desvio * 100), 50) + "%", background: a.fuera_de_banda ? "#FF7A6B" : "#6E9BFF", borderRadius: "2px" } })),
      el("span", { style: { textAlign: "right", fontWeight: 600, color: a.fuera_de_banda ? "var(--debil-texto)" : "var(--texto)" } }, desvio == null ? pct(a.peso, 0) : (desvio >= 0 ? "+" : "") + num(desvio * 100, 1)));
  });
  v.append(el("div", { class: "fila" },
    el("section", { class: "panel ancho" }, el("h2", {}, "Posiciones · tamaño = peso, color = retorno 12 meses"), cajaMapa),
    el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } },
      (() => {
        const conObjetivo = d.asignacion.some((a) => a.peso_objetivo != null);
        return panel(conObjetivo ? ["Desvío frente al objetivo (puntos) ", info("desvio_asignacion")] : ["Composición (sin objetivo) ", info("peso_objetivo")], filasDesvio.length ? filasDesvio : el("div", { class: "vacio" }, "Sin posiciones."),
          el("p", { class: "desc" }, conObjetivo ? ["Rojo = fuera de banda ", info("bandas_asignacion"), ". Para volver al objetivo, use la calculadora de rebalanceo más abajo."] : "Esta cartera no tiene un perfil con asignación objetivo: se muestra el peso de cada clase. Asígnele un perfil en Carteras y transacciones para ver el desvío."));
      })(),
      panel("Próximos dividendos", d.dividendos.length ? d.dividendos.slice(0, 8).map((x) => el("div", { class: "evento" }, el("span", { class: "f" }, fecha(x.fecha)), el("span", {}, `${x.nombre_corto}: ${pesos(x.total)}`))) : el("div", { class: "vacio" }, "Sin pagos anunciados.")))));
  let periodoValor = "max";
  const pintarValor = () => lineas(cajaValor, [{ nombre: "Valor", color: "#6E9BFF", puntos: enPeriodo(d.valor.map((r) => ({ x: r.fecha, y: r.valor })), periodoValor) }],
    { alto: 220, fy: pesos, titulo: "Valor diario de la cartera" });
  v.append(el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Valor de la cartera"),
    botonesPeriodo(["1s", "1m", "3m", "6m", "ytd", "1a", "3a", "max"], periodoValor, (id) => { periodoValor = id; pintarValor(); })), cajaValor));
  v.append(panel("Posiciones", tabla([
    { k: "especie", t: "Activo", izq: true, f: (r) => r.especie === "EFECTIVO" ? "Efectivo"
      : r.nemotecnico ? el("a", { href: "#/ficha/" + r.especie, style: { fontWeight: 600 } }, r.nemotecnico || r.nombre_corto)
      : el("span", { style: { fontWeight: 600 }, title: "Activo propio (no está en el catálogo de la SFC)" }, r.nombre || r.especie) },
    { k: "cantidad", t: "Cantidad", f: (r) => r.especie === "EFECTIVO" ? "" : num(r.cantidad, r.cantidad % 1 ? 4 : 0) },
    { k: "precio", t: "Precio", f: (r) => r.especie === "EFECTIVO" ? "" : el("span", { title: r.fuente_precio ? `${FUENTE_PRECIO[r.fuente_precio] || r.fuente_precio}, ${fecha(r.fecha_precio)}` : "Sin precio" },
      num(r.precio, r.precio < 100 || r.fuente_precio !== "mercado" ? 2 : 0),
      r.fuente_precio && r.fuente_precio !== "mercado" ? el("span", { class: "nota" }, " · " + (FUENTE_PRECIO[r.fuente_precio] || r.fuente_precio) + " " + fechaCorta(r.fecha_precio)) : null) },
    { k: "costo_fiscal_cop", t: "Costo fiscal", f: (r) => pesos(r.costo_fiscal_cop) },
    { k: "valor_cop", t: "Valor", f: (r) => pesos(r.valor_cop) },
    ...(d.hora_en_curso ? [{ k: "precio_en_curso", t: "Precio ahora", f: (r) => r.precio_en_curso == null ? "" : el("span", {}, num(r.precio_en_curso, 0), " ", el("span", { class: (r.variacion_en_curso || 0) >= 0 ? "sube" : "baja" }, pct(r.variacion_en_curso, 1))) }] : []),
    { k: "peso", t: "Peso", f: (r) => pct(r.peso) },
    { k: "ganancia_no_realizada_cop", t: "Ganancia", f: (r) => el("span", { class: r.ganancia_no_realizada_cop >= 0 ? "sube" : "baja" }, pesos(r.ganancia_no_realizada_cop)) },
    { k: "puntaje_global", t: "Puntaje", f: (r) => r.especie === "EFECTIVO" ? "" : notaPuntaje(r.puntaje_global) },
  ], d.posiciones, { orden: "valor_cop" })));
  if (d.asignacion.some((a) => a.peso_objetivo != null)) v.append(calculadoraRebalanceo(eleccion.actual));
  requestAnimationFrame(() => {
    mapaArbol(cajaMapa, d.posiciones.map((p) => ({ valor: p.valor_cop, etiqueta: p.especie === "EFECTIVO" ? "Efectivo" : (p.nemotecnico || p.nombre || p.nombre_corto || p.especie),
      sub: pct(p.peso) + (p.retorno_12m != null ? " · " + pct(p.retorno_12m) : ""), r: p, href: p.especie === "EFECTIVO" || !p.nemotecnico ? null : "#/ficha/" + p.especie,
      filas: [["Valor", pesos(p.valor_cop)], ["Peso", pct(p.peso)], ["Retorno 12 meses", pct(p.retorno_12m)], ["Puntaje", num(p.puntaje_global, 1)]] })),
    { alto: 340, titulo: "Posiciones de la cartera", color: (it) => it.r.especie === "EFECTIVO" ? "#2A3448" : divergente(it.r.retorno_12m, 0.3) });
    pintarValor();
  });
};

// Calculadora de rebalanceo: aritmética sobre la asignación objetivo del perfil (no es una recomendación)
function calculadoraRebalanceo(carteraId) {
  const aporte = el("input", { type: "number", step: "100000", value: "0", class: "graf-select", style: { width: "150px" }, "aria-label": "Aporte o retiro en pesos" });
  const modo = el("select", { class: "graf-select", "aria-label": "Modo" },
    el("option", { value: "completo" }, "Volver al objetivo (puede vender)"),
    el("option", { value: "solo_aportes" }, "Solo con el aporte (sin vender)"));
  const comision = el("input", { type: "number", step: "0.05", min: "0", value: "0.3", class: "graf-select", style: { width: "80px" }, "aria-label": "Comisión en porcentaje" });
  const salida = el("div");
  const calcular = async () => {
    salida.replaceChildren(cargando());
    try {
      const r = await api(`/api/cartera/${encodeURIComponent(carteraId)}/rebalanceo?aporte=${Number(aporte.value) || 0}&modo=${modo.value}&comision=${(Number(comision.value) || 0) / 100}`);
      const nombreClase = (c) => c === "EFECTIVO" ? "Efectivo" : c;
      salida.replaceChildren(
        r.avisos.length ? el("div", { class: "aviso" }, r.avisos.join(" ")) : null,
        tabla([
          { k: "clase_activo_id", t: "Clase", izq: true, f: (c) => nombreClase(c.clase_activo_id) },
          { k: "peso_actual", t: "Hoy", f: (c) => pct(c.peso_actual) },
          { k: "peso_objetivo", t: "Objetivo", f: (c) => pct(c.peso_objetivo), info: "peso_objetivo" },
          { k: "monto", t: "Movimiento", f: (c) => el("span", { class: c.monto >= 0 ? "sube" : "baja" }, (c.monto >= 0 ? "+" : "") + pesos(c.monto)) },
          { k: "peso_despues", t: "Después", f: (c) => pct(c.peso_despues) },
        ], r.clases),
        r.operaciones.length ? tabla([
          { k: "nombre", t: "Posición", izq: true, f: (o) => el("a", { href: "#/ficha/" + o.especie }, o.nombre || o.especie) },
          { k: "operacion", t: "Movimiento", izq: true, f: (o) => o.operacion === "aumentar" ? "Aumentar" : "Reducir" },
          { k: "cantidad", t: "Acciones", f: (o) => num(o.cantidad, 0) },
          { k: "precio", t: "Precio", f: (o) => num(o.precio, 0) },
          { k: "monto", t: "Monto", f: (o) => pesos(Math.abs(o.monto)) },
          { k: "comision", t: "Comisión est.", f: (o) => pesos(o.comision) },
        ], r.operaciones, { orden: "monto" }) : el("div", { class: "vacio" }, "Nada que mover: la cartera ya está en su objetivo con este modo."),
        el("p", { class: "desc" }, `Costo estimado ${pesos(r.costo_estimado)} · valor después ${pesos(r.valor_despues)}. Dentro de cada clase el monto se reparte entre las posiciones que ya tiene, en proporción a su valor y en acciones enteras; no se eligen acciones nuevas. Es un cálculo sobre el objetivo de su perfil con los precios del ${fecha(r.fecha)}, no una recomendación; el GMF y la retención no están incluidos.`));
    } catch (e) {
      salida.replaceChildren(el("div", { class: "aviso" }, e.message));
    }
  };
  return panel(["Calculadora de rebalanceo ", info("rebalanceo")],
    el("div", { class: "graf-controles" },
      el("label", { class: "graf-check" }, "Aporte (+) o retiro (−), en pesos", aporte),
      el("label", { class: "graf-check" }, "Modo", modo),
      el("label", { class: "graf-check" }, "Comisión %", comision),
      el("button", { type: "button", class: "boton", onclick: calcular }, "Calcular")),
    salida);
}

// Formularios genéricos sobre /api/usuario/<tabla>
function formulario(campos, alGuardar, inicial = {}) {
  const f = el("form", { class: "formulario" });
  const mensaje = el("span", { class: "mensaje" });
  for (const c of campos) {
    let control;
    if (c.opciones) control = el("select", { name: c.k }, c.opciones.map((o) => el("option", { value: Array.isArray(o) ? o[0] : o }, Array.isArray(o) ? o[1] : o)));
    else if (c.tipo === "textarea") control = el("textarea", { name: c.k });
    else control = el("input", { name: c.k, type: c.tipo || "text", step: c.tipo === "number" ? "any" : null, list: c.lista || null, placeholder: c.ayuda || "" });
    if (inicial[c.k] != null) control.value = inicial[c.k];
    f.append(el("label", {}, c.t + (c.obligatorio ? " *" : ""), control));
  }
  f.append(el("div", { class: "acciones" }, el("button", { type: "submit", class: "boton primario" }, "Guardar"), mensaje));
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const datos = Object.fromEntries(new FormData(f).entries());
    mensaje.className = "mensaje"; mensaje.textContent = "Guardando…";
    try {
      const r = await alGuardar(datos);
      if (r.ok) { mensaje.className = "mensaje ok"; mensaje.textContent = "Guardado."; await refrescarEstado(); setTimeout(ir, 500); }
      else { mensaje.className = "mensaje error"; mensaje.textContent = "No se guardó: " + r.problemas.join("; "); }
    } catch (e) { mensaje.className = "mensaje error"; mensaje.textContent = "Error: " + e.message; }
  });
  return f;
}
const hoyIso = () => new Date().toISOString().slice(0, 10);
const listaActivos = "lista-activos";
// Nemotécnico y nombre de una especie guardada por su código SFC (para mostrarla en historiales y tesis)
const etiquetaEspecie = (e) => {
  const a = (estado.activos || []).find((x) => x.especie === e);
  return a ? [a.nemotecnico, a.nombre_corto].filter(Boolean).join(" · ") || e : (e || "—");
};
// Lo escrito en el campo de acción: el código de la lista de sugerencias ("coc04paao008 ECOPETROL …") o, si no,
// el texto completo (nemotécnico o nombre), que el servidor convierte a la especie
const especieDe = (texto) => {
  const t = (texto || "").trim();
  if (!t) return null;
  const primero = t.split(" ")[0];
  return (estado.activos || []).some((x) => x.especie === primero) ? primero : t;
};

paginas.carteras = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Carteras y transacciones"), el("div", { class: "sub" }, "Se guarda en invest-data/usuario/ (repositorio privado) y se valida antes de escribir")));
  const carteras = await api("/api/usuario/dim_cartera");
  const perfiles = estado.info?.perfiles || [];
  v.append(el("div", { class: "fila" },
    panel("Carteras", carteras.filas.length ? tabla([
      { k: "nombre", t: "Nombre", izq: true }, { k: "tipo", t: "Tipo", izq: true }, { k: "perfil_id", t: "Perfil", izq: true },
      { k: "moneda_base", t: "Moneda", izq: true }, { k: "intermediario", t: "Intermediario", izq: true },
    ], carteras.filas) : el("div", { class: "vacio" }, "Sin carteras.")),
    panel("Nueva cartera", formulario([
      { k: "nombre", t: "Nombre", obligatorio: true }, { k: "tipo", t: "Tipo", opciones: [["real", "Real"], ["hipotetica", "Hipotética"]] },
      { k: "perfil_id", t: "Perfil", opciones: [["", "(sin perfil)"], ...perfiles.map((p) => [p.perfil_id, p.nombre])] },
      { k: "moneda_base", t: "Moneda base", opciones: ["COP", "USD"] }, { k: "intermediario", t: "Intermediario" },
    ], (d) => postear("/api/usuario/dim_cartera", { filas: [{ ...d, cartera_id: d.nombre.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), creada: hoyIso() }] })))));
  const eleccion = elegirCartera(v, () => ir());
  if (!eleccion) return;
  const trans = await api("/api/usuario/fact_transaccion");
  const mias = trans.filas.filter((t) => t.cartera_id === eleccion.actual).sort((a, b) => (b.fecha_operacion || "").localeCompare(a.fecha_operacion || ""));
  v.append(el("div", { class: "encabezado" }, el("h1", { style: { fontSize: "18px" } }, "Transacciones"), eleccion.sel));
  v.append(panel("Registrar transacción", formulario([
    { k: "fecha_operacion", t: "Fecha de operación", tipo: "date", obligatorio: true }, { k: "fecha_liquidacion", t: "Fecha de liquidación", tipo: "date" },
    { k: "tipo", t: "Tipo", opciones: [["compra", "Compra"], ["venta", "Venta"], ["dividendo", "Dividendo en efectivo"], ["dividendo_acciones", "Dividendo en acciones"], ["aporte", "Aporte"], ["retiro", "Retiro"], ["comision", "Comisión"], ["impuesto", "Impuesto"]] },
    { k: "especie", t: "Acción (si aplica)", lista: listaActivos, ayuda: "p. ej. ECOPETROL" }, { k: "cantidad", t: "Cantidad", tipo: "number" },
    { k: "precio", t: "Precio", tipo: "number" }, { k: "monto", t: "Monto (si no es cantidad × precio)", tipo: "number" },
    { k: "comision", t: "Comisión", tipo: "number" }, { k: "gmf", t: "GMF (4 × 1.000)", tipo: "number" }, { k: "retencion", t: "Retención", tipo: "number" },
    { k: "moneda", t: "Moneda", opciones: ["COP", "USD"] }, { k: "trm", t: "TRM aplicada (si es USD)", tipo: "number" }, { k: "notas", t: "Notas" },
  ], (d) => postear("/api/usuario/fact_transaccion", { filas: [{ ...d, especie: especieDe(d.especie), cartera_id: eleccion.actual }] }), { fecha_operacion: hoyIso() })));
  v.append(panel("Historial", mias.length ? tabla([
    { k: "fecha_operacion", t: "Fecha", izq: true, f: (r) => fecha(r.fecha_operacion) }, { k: "tipo", t: "Tipo", izq: true }, { k: "especie", t: "Activo", izq: true, f: (r) => r.especie ? etiquetaEspecie(r.especie) : "—" },
    { k: "cantidad", t: "Cantidad", f: (r) => num(r.cantidad, 0) }, { k: "precio", t: "Precio", f: (r) => num(r.precio, 2) },
    { k: "monto", t: "Monto", f: (r) => pesos(r.monto ?? (r.cantidad && r.precio ? r.cantidad * r.precio : null)) },
    { k: "comision", t: "Comisión", f: (r) => pesos(r.comision) },
    { k: "x", t: "", f: (r) => el("button", { type: "button", class: "boton", style: { height: "30px" }, onclick: async () => {
      if (!confirm("¿Borrar esta transacción?")) return;
      await postear("/api/usuario/fact_transaccion", { borrar: [{ transaccion_id: r.transaccion_id }] }); ir(); } }, "Borrar") },
  ], mias) : el("div", { class: "vacio" }, "Sin transacciones."),
  el("p", { class: "desc" }, "Para cargar muchas desde el extracto del comisionista: invest usuario --importar fact_transaccion archivo.csv (plantilla en invest-data/usuario/plantillas/).")));
};

paginas.perfiles = async (v) => {
  const perfiles = await api("/api/usuario/dim_perfil");
  const asig = await api("/api/usuario/dim_perfil_asignacion");
  v.append(el("div", {}, el("h1", {}, "Perfiles de inversionista"), el("div", { class: "sub" }, "Editar un perfil crea una versión nueva; las carteras usan la versión vigente en cada fecha")));
  const ultimos = Object.values(perfiles.filas.reduce((a, p) => { if (!a[p.perfil_id] || a[p.perfil_id].version < p.version) a[p.perfil_id] = p; return a; }, {}));
  v.append(panel("Perfiles", ultimos.length ? tabla([
    { k: "nombre", t: "Nombre", izq: true }, { k: "version", t: "Versión" }, { k: "objetivo", t: "Objetivo", izq: true },
    { k: "horizonte_anios", t: "Horizonte (años)" }, { k: "moneda_base", t: "Moneda", izq: true },
    { k: "perdida_maxima_aceptable", t: "Pérdida máx.", f: (r) => pct(r.perdida_maxima_aceptable, 0) },
    { k: "meta_retorno_real", t: "Meta real", f: (r) => pct(r.meta_retorno_real, 1) }, { k: "benchmark", t: "Benchmark", izq: true },
    { k: "vigente_desde", t: "Desde", f: (r) => fecha(r.vigente_desde) },
  ], ultimos) : el("div", { class: "vacio" }, "Sin perfiles.")));
  const campos = [
    { k: "perfil_id", t: "Identificador (sin espacios)", obligatorio: true }, { k: "nombre", t: "Nombre", obligatorio: true },
    { k: "objetivo", t: "Objetivo", opciones: [["crecimiento", "Crecimiento"], ["renta", "Renta"], ["preservacion", "Preservación"]] },
    { k: "horizonte_anios", t: "Horizonte (años)", tipo: "number" }, { k: "moneda_base", t: "Moneda base", opciones: ["COP", "USD"] },
    { k: "perdida_maxima_aceptable", t: "Pérdida máxima aceptable (0,25 = 25 %)", tipo: "number" }, { k: "volatilidad_objetivo", t: "Volatilidad objetivo", tipo: "number" },
    { k: "meta_retorno_real", t: "Meta de retorno real", tipo: "number" }, { k: "liquidez_reserva", t: "Liquidez de reserva", tipo: "number" },
    { k: "maximo_por_emisor", t: "Máximo por emisor", tipo: "number" },
    { k: "benchmark", t: "Benchmark", opciones: [["universo_igual", "Universo líquido (pesos iguales)"], ["universo_cap", "Universo por capitalización"]] },
    { k: "excluidos", t: "Activos excluidos" }, { k: "notas", t: "Notas" },
  ];
  v.append(panel("Crear o editar (nueva versión)", formulario(campos, (d) => {
    const previas = perfiles.filas.filter((p) => p.perfil_id === d.perfil_id);
    const version = previas.length ? Math.max(...previas.map((p) => p.version)) + 1 : 1;
    const cerrar = previas.filter((p) => !p.vigente_hasta).map((p) => ({ ...p, vigente_hasta: new Date(Date.now() - 864e5).toISOString().slice(0, 10) }));
    return postear("/api/usuario/dim_perfil", { filas: [...cerrar, { ...d, version, vigente_desde: hoyIso() }] });
  })));
  const perfilSel = el("select", { "aria-label": "Perfil", style: { height: "36px", background: "var(--fondo)", border: "1px solid var(--borde-boton)", borderRadius: "8px" } }, ultimos.map((p) => el("option", { value: p.perfil_id + "|" + p.version }, `${p.nombre} v${p.version}`)));
  if (!ultimos.length) return;
  const cajaAsig = el("div");
  const pintarAsig = () => {
    const [pid, ver] = perfilSel.value.split("|");
    const filas = asig.filas.filter((a) => a.perfil_id === pid && String(a.version) === ver);
    const suma = filas.reduce((a, x) => a + (x.peso_objetivo || 0), 0);
    cajaAsig.replaceChildren(filas.length ? tabla([
      { k: "clase_activo_id", t: "Clase", izq: true }, { k: "pais_id", t: "País", izq: true }, { k: "moneda_id", t: "Moneda", izq: true },
      { k: "peso_objetivo", t: "Objetivo", f: (r) => pct(r.peso_objetivo, 0) }, { k: "banda_minima", t: "Mín.", f: (r) => pct(r.banda_minima, 0) }, { k: "banda_maxima", t: "Máx.", f: (r) => pct(r.banda_maxima, 0) },
    ], filas) : el("div", { class: "vacio" }, "Sin asignación para esta versión."),
    el("p", { class: "desc" }, `Suma de objetivos: ${pct(suma, 0)}` + (Math.abs(suma - 1) > 0.001 ? " (debería ser 100 %)" : "")),
    formulario([
      { k: "clase_activo_id", t: "Clase", opciones: [["ACCION", "Acciones"], ["EFECTIVO", "Efectivo"], ["ETF", "ETF"], ["TES", "TES"], ["CDT", "CDT"], ["FIC", "FIC"], ["BONO", "Bonos"]] },
      { k: "pais_id", t: "País", opciones: ["CO", "US", "GLOBAL"] }, { k: "moneda_id", t: "Moneda", opciones: ["COP", "USD"] },
      { k: "peso_objetivo", t: "Peso objetivo (0,6 = 60 %)", tipo: "number", obligatorio: true }, { k: "banda_minima", t: "Banda mínima", tipo: "number" }, { k: "banda_maxima", t: "Banda máxima", tipo: "number" },
    ], (d) => postear("/api/usuario/dim_perfil_asignacion", { filas: [{ ...d, perfil_id: pid, version: +ver }] })));
  };
  perfilSel.addEventListener("change", pintarAsig);
  v.append(el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Asignación objetivo"), perfilSel), cajaAsig));
  pintarAsig();
};

paginas.tesis = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Tesis de inversión"), el("div", { class: "sub" }, "Una ficha por posición: por qué la tiene, qué la confirmaría y qué la invalidaría")));
  const eleccion = elegirCartera(v, () => ir());
  if (!eleccion) { v.append(panel(null, el("div", { class: "vacio" }, "Primero cree una cartera."))); return; }
  const t = await api("/api/usuario/dim_tesis");
  const mias = t.filas.filter((x) => x.cartera_id === eleccion.actual);
  v.append(el("div", { class: "encabezado" }, el("span"), eleccion.sel));
  v.append(panel("Tesis registradas", mias.length ? mias.map((x) => el("div", { class: "panel", style: { background: "var(--panel2)" } },
    el("div", { class: "encabezado" }, el("a", { href: "#/ficha/" + x.especie, style: { fontWeight: 700 } }, etiquetaEspecie(x.especie)),
      el("span", { class: "nota" }, "Revisar el " + fecha(x.fecha_revision) + (x.fecha_revision && x.fecha_revision < hoyIso() ? " · vencida" : ""))),
    el("p", { style: { margin: 0 } }, x.tesis),
    el("div", { class: "nota" }, `Catalizador: ${x.catalizador || "—"} · Precio objetivo: ${num(x.precio_objetivo, 0)} · Se invalida si: ${x.condicion_invalidacion || "—"} · Retorno esperado: ${pct(x.expectativa_retorno)} en ${x.horizonte_meses ?? "—"} meses`))) : el("div", { class: "vacio" }, "Sin tesis.")));
  v.append(panel("Nueva tesis o actualizar una", formulario([
    { k: "especie", t: "Acción", lista: listaActivos, obligatorio: true, ayuda: "nemotécnico o nombre" }, { k: "tesis", t: "Tesis", tipo: "textarea", obligatorio: true },
    { k: "catalizador", t: "Catalizador" }, { k: "precio_objetivo", t: "Precio objetivo", tipo: "number" },
    { k: "condicion_invalidacion", t: "Condición que la invalida" }, { k: "fecha_revision", t: "Fecha de revisión", tipo: "date" },
    { k: "expectativa_retorno", t: "Retorno esperado (0,15 = 15 %)", tipo: "number" }, { k: "horizonte_meses", t: "Horizonte (meses)", tipo: "number" },
  ], (d) => postear("/api/usuario/dim_tesis", { filas: [{ ...d, especie: especieDe(d.especie), cartera_id: eleccion.actual, creada: hoyIso(), actualizada: hoyIso() }] }))));
};

// ===== Alertas =====
// Automáticas (cartera, tesis, dividendos, valoración, datos) y propias (usuario/dim_alerta), calculadas al
// abrir la página (src/invest/alertas.py). Son avisos para mirar, no recomendaciones.
const ALERTA_TIPO = { cartera_banda: "Cartera", concentracion: "Cartera", caida_fuerte: "Precio", dividendo_ex: "Dividendo",
  tesis_objetivo: "Tesis", tesis_revision: "Tesis", valoracion_extremo: "Valoración", propia: "Mi alerta", datos: "Datos" };
paginas.alertas = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Alertas"), el("div", { class: "sub" }, "Lo que pide atención en sus carteras, tesis y acciones seguidas. Son avisos para mirar, no recomendaciones de compra o venta.")));
  const d = await api("/api/alertas");
  const item = (a) => el("div", { class: "panel", style: { background: "var(--panel2)", gap: "4px" } },
    el("div", { class: "encabezado" },
      el("span", { style: { display: "flex", gap: "8px", alignItems: "center" } },
        el("span", { class: "chip gris" }, ALERTA_TIPO[a.tipo] || a.tipo),
        a.enlace ? el("a", { href: a.enlace, style: { fontWeight: 600 } }, a.titulo) : el("strong", {}, a.titulo)),
      a.fecha ? el("span", { class: "nota" }, fecha(a.fecha)) : null),
    el("p", { style: { margin: 0, fontSize: "13px", color: "var(--texto2)" } }, a.detalle));
  const atencion = d.alertas.filter((a) => a.severidad === "atencion"), info2 = d.alertas.filter((a) => a.severidad !== "atencion");
  v.append(panel(`Para atender (${atencion.length})`, atencion.length ? atencion.map(item) : el("div", { class: "vacio" }, "Nada pendiente.")));
  v.append(panel(`Para saber (${info2.length})`, info2.length ? info2.map(item) : el("div", { class: "vacio" }, "Sin novedades.")));
  const condiciones = Object.entries(d.condiciones);
  v.append(panel("Mis alertas",
    d.reglas.length ? tabla([
      { k: "especie", t: "Acción", izq: true, f: (r) => el("a", { href: "#/ficha/" + r.especie }, etiquetaEspecie(r.especie)) },
      { k: "condicion", t: "Avisar cuando", izq: true, f: (r) => d.condiciones[r.condicion] || r.condicion },
      { k: "umbral", t: "Umbral", f: (r) => r.condicion === "rendimiento_dividendo_mayor_que" ? pct(r.umbral) : num(r.umbral, r.condicion.startsWith("precio") ? 0 : 2) },
      { k: "activa", t: "Activa", f: (r) => el("button", { type: "button", class: "boton", style: { height: "28px" }, onclick: async () => {
        await postear("/api/usuario/dim_alerta", { filas: [{ ...r, activa: r.activa === "si" ? "no" : "si" }] }); ir(); } }, r.activa === "si" ? "Sí" : "No") },
      { k: "nota", t: "Nota", izq: true, f: (r) => r.nota || "" },
      { k: "alerta_id", t: "", f: (r) => el("button", { type: "button", class: "boton", style: { height: "28px" }, onclick: async () => {
        if (!confirm("¿Borrar esta alerta?")) return;
        await postear("/api/usuario/dim_alerta", { borrar: [{ alerta_id: r.alerta_id }] }); ir(); } }, "Borrar") },
    ], d.reglas) : el("div", { class: "vacio" }, "Aún no tiene alertas propias."),
    el("p", { class: "desc" }, "Una alerta propia avisa cuando una acción cruza un umbral: precio, P/VL, su z frente a la media de 5 años o el rendimiento por dividendo (escríbalo como fracción: 0,08 = 8 %). Se revisa con los datos del último día cada vez que abre esta página y en la tarea diaria del PC, que muestra una notificación de Windows con las nuevas."),
    formulario([
      { k: "especie", t: "Acción", lista: listaActivos, obligatorio: true, ayuda: "p. ej. ECOPETROL" },
      { k: "condicion", t: "Avisar cuando", opciones: condiciones, obligatorio: true },
      { k: "umbral", t: "Umbral", tipo: "number", obligatorio: true },
      { k: "nota", t: "Nota" },
    ], (x) => postear("/api/usuario/dim_alerta", { filas: [{ ...x, especie: especieDe(x.especie), activa: "si", creada: hoyIso() }] }))));
};

// ===== Revisión de estados =====
// Cifras de los estados de compañías en que los dos lectores y el árbitro no se pusieron de acuerdo:
// la página del PDF con las cifras resaltadas y la decisión (se guarda en invest-data/revision/estados_compania.csv)
const COLOR_A = "#F5B54A", COLOR_B = "#4CC9F0", COLOR_ARB = "#B48CFF";
const NOMBRE_CONCEPTO = (c) => estado.variables[c]?.nombre || c.replaceAll("_", " ");
const TEXTO_DECISION = { a: "A es la correcta", b: "B es la correcta", corregido: "Otra cifra", rechazado: "Ninguna vale" };
paginas.revision = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Revisión de estados financieros"),
    el("div", { class: "sub" }, "Cifras en que los dos lectores y el árbitro no se pusieron de acuerdo, y documentos que no se pudieron leer. Lo que decida aquí se guarda al instante.")));
  const contenido = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  v.append(contenido);
  let aviso = "";  // se conserva entre repintadas: confirma lo último que se guardó
  const pintar = async () => {
    const filas = await api("/api/revision_estados");
    const pendientes = filas.filter((f) => !f.revision), decididas = filas.filter((f) => f.revision);
    const estadoTxt = el("span", { class: "nota", role: "status" }, aviso);
    const incorporar = el("button", { type: "button", class: "boton" + (decididas.length ? " primario" : ""), disabled: !decididas.length,
      title: "Corre la lectura de estados sin documentos nuevos ni API: solo incorpora lo decidido. Luego «Actualizar el modelo» en Salud de datos." }, "Incorporar lo decidido");
    // Corre una acción del servidor y vuelve a pintar al terminar
    const correrAccion = async (accion, boton, enCurso, listo) => {
      boton.disabled = true; estadoTxt.textContent = enCurso;
      const r = await postear("/api/acciones/" + accion);
      if (!r.ok) { estadoTxt.textContent = r.problemas.join("; "); boton.disabled = false; return; }
      const sondeo = setInterval(async () => {
        const t = await api("/api/acciones/" + r.trabajo);
        if (!t.fin) return;
        clearInterval(sondeo);
        const nota = [...t.salida].find((x) => /falta ANTHROPIC_API_KEY/.test(x));
        aviso = nota ? "No se leyó: falta la clave ANTHROPIC_API_KEY en esta ventana (cierre el aplicativo y ábralo de nuevo después de configurarla)."
          : t.codigo === 0 ? listo : "No se pudo: " + ([...t.salida].pop() || "").slice(0, 160);
        await pintar();
      }, 2000);
    };
    incorporar.onclick = () => correrAccion("incorporar_revision", incorporar, "Incorporando…",
      "Incorporado. Para verlo en las fichas: «Actualizar el modelo» en Salud de datos.");
    const guardar = async (f, revision, valor) => {
      const r = await postear("/api/revision_estados", { documento_id: f.documento_id, concepto: f.concepto, revision, valor_revisado: valor || "" });
      const quien = `${f.nombre || f.emisor_id} · ${NOMBRE_CONCEPTO(f.concepto)}`;
      aviso = revision ? `Guardado: ${quien} → ${TEXTO_DECISION[revision]}${r.fila?.valor_revisado ? " " + r.fila.valor_revisado : ""}. Cuando termine, «Incorporar lo decidido».`
        : `Deshecho: ${quien} vuelve a estar por decidir.`;
      const y = window.scrollY; await pintar(); window.scrollTo(0, y);
    };
    const tarjetas = [...pendientes, ...decididas].map((f) => tarjetaRevision(f, guardar));
    // Documentos que no se pudieron leer
    const sinLeer = await api("/api/revision_estados/sin_leer");
    const porLeer = sinLeer.filter((d) => d.decision === "paginas" && !mismasPaginas(d.paginas, d.paginas_leidas));
    const sinDecidir = sinLeer.filter((d) => !d.decision);
    const leer = el("button", { type: "button", class: "boton" + (porLeer.length ? " primario" : ""), disabled: !porLeer.length,
      title: "Envía a los dos lectores solo las páginas indicadas de esos documentos (llama a la API: dos lectores por documento, como la lectura diaria)." },
      `Leer las páginas indicadas${porLeer.length ? " (" + porLeer.length + ")" : ""}`);
    leer.onclick = () => correrAccion("leer_paginas_indicadas", leer, "Leyendo las páginas indicadas… (unos segundos por documento)",
      "Leídos. Lo que quedó en disputa aparece arriba; para verlo en las fichas: «Incorporar lo decidido» y «Actualizar el modelo».");
    const guardarSinLeer = async (d, decision, paginas) => {
      const r = await postear("/api/revision_estados/sin_leer", { documento_id: d.documento_id, decision, paginas: paginas || "" });
      const quien = `${d.nombre || d.emisor_id} · ${fecha(d.fecha_corte)}`;
      aviso = decision === "paginas" ? `Guardado: ${quien} → páginas ${r.fila.paginas}. Cuando termine, «Leer las páginas indicadas».`
        : decision === "sin_estados" ? `Guardado: ${quien} no trae estados; no se vuelve a intentar.`
        : `Deshecho: ${quien} vuelve a estar por decidir.`;
      const y = window.scrollY; await pintar(); window.scrollTo(0, y);
    };
    const tarjetasSinLeer = [...sinDecidir, ...sinLeer.filter((d) => d.decision)].map((d) => tarjetaSinLeer(d, guardarSinLeer));
    contenido.replaceChildren(
      el("section", { class: "panel" }, el("div", { class: "encabezado" },
        el("h2", {}, `${pendientes.length} por decidir · ${decididas.length} decidida${decididas.length === 1 ? "" : "s"}`),
        el("span", { style: { display: "inline-flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, incorporar, estadoTxt)),
        leyenda([[COLOR_A, "Lector A"], [COLOR_B, "Lector B"], [COLOR_ARB, "Árbitro"]]),
        el("p", { class: "desc" }, "Las cifras se resaltan en la página donde aparecen impresas. Si una no aparece resaltada, no está escrita así en el documento (pudo ser calculada). Lo decidido se guarda al instante; «Incorporar lo decidido» lo pasa a los estados.")),
      ...(filas.length ? tarjetas : [el("div", { class: "vacio" }, "No hay cifras en disputa.")]),
      el("section", { class: "panel" }, el("div", { class: "encabezado" },
        el("h2", {}, `Documentos que no se pudieron leer · ${sinDecidir.length} por decidir`),
        el("span", { style: { display: "inline-flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, leer)),
        el("p", { class: "desc" }, "No se encontraron las páginas del balance y de los resultados (o el PDF es escaneado y no tiene texto), así que no se envió a los lectores. Ábralo y elija: si los estados están, escriba las páginas (como las numera el visor del navegador, p. ej. 12-15) y luego «Leer las páginas indicadas»; si no los trae, «No trae estados» y no se vuelve a intentar. Los escaneados también se pueden leer así: los lectores ven la imagen de la página.")),
      ...(sinLeer.length ? tarjetasSinLeer : [el("div", { class: "vacio" }, "Todos los documentos se pudieron leer. (La lista se arma en cada lectura de estados: si acaba de actualizar, «Incorporar lo decidido» la crea.)")]));
  };
  await pintar();
};
// «4-6» frente a «4,5,6»: ¿ya se leyó con esas páginas?
function expandirPaginas(t) {
  const salida = new Set();
  for (const parte of String(t || "").split(/[,;\s]+/).filter(Boolean)) {
    const [a, b] = parte.split("-").map(Number);
    for (let i = a; i <= (b || a); i++) salida.add(i);
  }
  return [...salida].sort((x, y) => x - y).join(",");
}
const mismasPaginas = (indicadas, leidas) => expandirPaginas(indicadas) === expandirPaginas(leidas);
const MOTIVO_SIN_LEER = { sin_paginas: "No se encontraron las páginas de los estados", sin_texto: "Escaneado: el PDF no tiene texto" };
function tarjetaSinLeer(d, guardar) {
  const caja = el("section", { class: "panel tarjeta-revision" + (d.decision ? " decidida" : "") });
  const leido = d.decision === "paginas" && mismasPaginas(d.paginas, d.paginas_leidas);
  const chip = d.decision === "sin_estados" ? el("span", { class: "chip" }, "✓ No trae estados")
    : d.decision === "paginas" ? el("span", { class: "chip" }, leido ? `✓ Leído con las páginas ${d.paginas} · ${LECTURA_DOC[d.estado]?.[0] || d.estado}` : `✓ Páginas ${d.paginas} · por leer`)
    : el("span", { class: "chip gris" }, MOTIVO_SIN_LEER[d.estado] || d.estado);
  const archivos = String(d.archivo || "").split(";").filter(Boolean);
  const enlaces = el("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" } },
    archivos.map((a, i) => el("a", { href: `/api/documentos/archivo?ruta=${encodeURIComponent(a)}`, target: "_blank", rel: "noopener", class: "boton" },
      archivos.length > 1 ? `Abrir el PDF ${i + 1} de ${archivos.length}` : "Abrir el PDF")),
    el("span", { class: "nota" }, [archivos.map((a) => a.split("/").pop().replace(/^[0-9a-f]{16}_/, "")).join(" + "),
      d.paginas_total ? Math.round(Number(d.paginas_total)) + " páginas" + (archivos.length > 1 ? " en total, contadas seguidas del primer PDF al último" : "") : ""]
      .filter(Boolean).join(" · ")));
  const estadoTxt = el("span", { class: "nota", role: "status" });
  const enviar = async (boton, decision, paginas) => {
    if (decision === "paginas" && !String(paginas || "").trim()) { estadoTxt.textContent = "Escriba las páginas primero, p. ej. 12-15."; return; }
    caja.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const texto = boton.textContent; boton.textContent = "Guardando…";
    try { await guardar(d, decision, paginas); }
    catch (e) {
      estadoTxt.textContent = "No se guardó: " + String(e.message || e).replace(/^\d+ · /, "");
      boton.textContent = texto; caja.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    }
  };
  const boton = (texto, accion, primario) => { const b = el("button", { type: "button", class: "boton" + (primario ? " primario" : "") }, texto); b.onclick = () => accion(b); return b; };
  const paginas = el("input", { type: "text", placeholder: "páginas, p. ej. 12-15", "aria-label": "Páginas de los estados", value: d.decision === "paginas" ? d.paginas : "", style: { width: "170px", height: "36px" } });
  const controles = el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } },
    d.decision ? null : paginas,
    d.decision ? null : boton("Leer estas páginas", (b) => enviar(b, "paginas", paginas.value)),
    d.decision ? null : boton("No trae estados", (b) => enviar(b, "sin_estados")),
    d.decision ? boton("Deshacer", (b) => enviar(b, "")) : null,
    estadoTxt);
  caja.append(el("div", { class: "encabezado" }, el("h2", {}, `${d.nombre || d.emisor_id} · ${fecha(d.fecha_corte)}`), chip), enlaces, controles);
  return caja;
}
function tarjetaRevision(f, guardar) {
  const decidida = !!f.revision;
  const caja = el("section", { class: "panel tarjeta-revision" + (decidida ? " decidida" : "") });
  const cifra = (val, u) => val === "" || val == null ? "no la registra" : `${num(Number(val), Number(val) % 1 ? 2 : 0)} ${u ? "(" + u + ")" : ""}`;
  const fila = (color, quien, val, u, pag) => el("div", { class: "evento" }, el("i", { class: "muestra-media", style: { background: color } }),
    el("strong", { style: { minWidth: "90px" } }, quien), el("span", {}, cifra(val, u)), pag ? el("span", { class: "nota" }, "pág. " + pag) : null);
  const valores = [f.valor_a, f.valor_b, f.valor_arbitro].map((x) => x || "").join(",");
  const enviadas = (f.paginas_enviadas || "").split(",").filter(Boolean);
  const paginasVer = [...new Set([f.pagina_a, f.pagina_b, f.pagina_arbitro].filter(Boolean))];
  if (!paginasVer.length && enviadas.length) paginasVer.push(enviadas[0]);
  const figuras = () => el("div", { class: "imagenes-revision" }, paginasVer.map((pg) => {
    const src = (rec) => `/api/revision_estados/imagen?archivo=${encodeURIComponent(f.archivo)}&pagina=${pg}&valores=${encodeURIComponent(valores)}&recorte=${rec}`;
    return el("figure", {}, el("img", { src: src(1), alt: `Página ${pg} del documento`, loading: "lazy" }),
      el("figcaption", { class: "nota" }, `Página ${pg} · `, el("a", { href: src(0), target: "_blank", style: { color: "var(--acento)" } }, "ver la página completa")));
  }));
  // Las decididas quedan plegadas: la imagen solo se carga si se abre
  let imagenes;
  if (decidida) {
    imagenes = el("details", {}, el("summary", { class: "nota", style: { cursor: "pointer" } }, "Ver la página otra vez"));
    imagenes.addEventListener("toggle", () => { if (imagenes.open && imagenes.children.length === 1) imagenes.append(figuras()); }, { once: false });
  } else imagenes = figuras();
  const estadoTxt = el("span", { class: "nota", role: "status" });
  const enviar = async (boton, revision, valor) => {
    if (revision === "corregido" && !String(valor || "").trim()) { estadoTxt.textContent = "Escriba la cifra primero."; return; }
    caja.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    const texto = boton.textContent; boton.textContent = "Guardando…";
    try { await guardar(f, revision, valor); }
    catch (e) {
      estadoTxt.textContent = "No se guardó: " + String(e.message || e).replace(/^\d+ · /, "");
      boton.textContent = texto; caja.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    }
  };
  const boton = (texto, revision, valor) => {
    const elegido = decidida && f.revision === revision && (revision !== "corregido" || String(valor ?? f.valor_revisado) === String(f.valor_revisado));
    const b = el("button", { type: "button", class: "boton" + (elegido ? " primario" : ""), "aria-pressed": String(elegido) }, (elegido ? "✓ " : "") + texto);
    b.onclick = () => enviar(b, revision, typeof valor === "function" ? valor() : valor);
    return b;
  };
  const otra = el("input", { type: "text", inputmode: "decimal", placeholder: `cifra en ${f.unidades_a || "las unidades del documento"}`, style: { width: "190px", height: "36px" } });
  const esDocumento = f.concepto === "documento";
  const hayArbitro = !esDocumento && f.valor_arbitro !== "" && f.valor_arbitro != null && f.unidades_arbitro === f.unidades_a;
  const botones = el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" } },
    // Si un lector no registra la cifra, elegirlo no aporta nada: para eso está «Ninguna»
    esDocumento || (f.valor_a !== "" && f.valor_a != null) || f.revision === "a" ? boton(esDocumento ? "Vale la lectura A" : "A es la correcta", "a") : null,
    esDocumento || (f.valor_b !== "" && f.valor_b != null) || f.revision === "b" ? boton(esDocumento ? "Vale la lectura B" : "B es la correcta", "b") : null,
    hayArbitro ? boton("La del árbitro", "corregido", f.valor_arbitro) : null,
    esDocumento || decidida ? null : otra,
    esDocumento || decidida ? null : boton("Guardar otra cifra", "corregido", () => otra.value),
    boton("Ninguna", "rechazado"),
    decidida ? (() => { const b = el("button", { type: "button", class: "boton" }, "Deshacer"); b.onclick = () => enviar(b, ""); return b; })() : null,
    estadoTxt);
  const chip = decidida
    ? el("span", { class: "chip" }, "✓ Decidido: " + (TEXTO_DECISION[f.revision] || f.revision) + (f.revision === "corregido" && f.valor_revisado ? " " + num(Number(f.valor_revisado), Number(f.valor_revisado) % 1 ? 2 : 0) : ""))
    : el("span", { class: "chip gris" }, f.diferencia || "por decidir");
  caja.append(
    el("div", { class: "encabezado" }, el("h2", {}, `${f.nombre || f.emisor_id} · ${fecha(f.fecha_corte)} · ${esDocumento ? "encabezado del documento" : NOMBRE_CONCEPTO(f.concepto)}`), chip),
    esDocumento ? el("p", { class: "desc" }, f.diferencia) : el("div", {}, fila(COLOR_A, "Lector A", f.valor_a, f.unidades_a, f.pagina_a),
      fila(COLOR_B, "Lector B", f.valor_b, f.unidades_b, f.pagina_b),
      f.modelo_arbitro ? fila(COLOR_ARB, "Árbitro", f.valor_arbitro, f.unidades_arbitro, f.pagina_arbitro) : el("div", { class: "nota" }, "Aún sin árbitro.")),
    imagenes, botones);
  return caja;
}

// ===== Laboratorio de carteras =====
// Prueba una cartera por reglas con la historia (src/invest/backtest.py): pesos por activo, rebalanceo,
// costos y aportes; métricas frente a un benchmark y retornos de todas las ventanas de 3, 5 y 10 años.
const REBALANCEO_TXT = { mensual: "Cada mes", trimestral: "Cada trimestre", anual: "Cada año (diciembre)", bandas: "Cuando un peso se sale de la banda", nunca: "Nunca (comprar y mantener)" };
const COLOR_CARTERA = "#6E9BFF", COLOR_BENCH = "#9AA4B8";
let estadoLab = null;  // lo último que se probó: la página se repinta al cambiar el tamaño de la ventana
paginas.laboratorio = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Laboratorio de carteras"),
    el("div", { class: "sub" }, "Pruebe una mezcla de activos con la historia: cómo le habría ido, cuánto habría caído y qué tan distinto sale según cuándo empieza. Es una prueba con el pasado, no una predicción ni una recomendación.")));
  const [cat, guardados0, estado] = await Promise.all([api("/api/backtest/activos"), api("/api/backtest/escenarios"), api("/api/estado")]);
  const misCarteras = estado.carteras || [];
  let guardados = guardados0;
  const porId = new Map(cat.activos.map((a) => [a.id, a]));
  const etiqueta = (a) => a.id.startsWith("accion:") ? `${a.nombre} (desde ${a.desde?.slice(0, 4)})` : a.nombre;
  const lista = el("datalist", { id: "lab-activos" }, cat.activos.map((a) => el("option", { value: etiqueta(a) })));
  const porEtiqueta = new Map(cat.activos.map((a) => [etiqueta(a), a.id]));
  const filas = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } });
  const sumaTxt = el("span", { class: "nota", role: "status" });
  const pesosDe = () => {
    const pesos = {};
    for (const f of filas.children) {
      const id = porEtiqueta.get(f.querySelector("input[list]").value.trim()) || f.querySelector("input[list]").value.trim();
      const w = Number(String(f.querySelector("input[type=number]").value).replace(",", "."));
      if (id && w > 0) pesos[id] = (pesos[id] || 0) + w;
    }
    return pesos;
  };
  const actualizarSuma = () => {
    const total = Object.values(pesosDe()).reduce((a, b) => a + b, 0);
    sumaTxt.textContent = `Suma: ${num(total, 1)} %` + (Math.abs(total - 100) > 0.5 ? " · debe ser 100 %" : "");
    sumaTxt.style.color = Math.abs(total - 100) > 0.5 ? "var(--debil-texto)" : "";
  };
  const agregarFila = (id = "", peso = "") => {
    const a = porId.get(id);
    const activo = el("input", { type: "text", list: "lab-activos", placeholder: "Busque un activo o una acción", "aria-label": "Activo", value: a ? etiqueta(a) : id, style: { flex: "1 1 340px" } });
    const w = el("input", { type: "number", min: "0", max: "100", step: "1", "aria-label": "Peso en %", value: peso, style: { width: "90px" } });
    const quitar = el("button", { type: "button", class: "boton", "aria-label": "Quitar" }, "×");
    const f = el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } }, activo, w, el("span", { class: "nota" }, "%"), quitar);
    quitar.onclick = () => { f.remove(); actualizarSuma(); };
    activo.addEventListener("change", actualizarSuma); w.addEventListener("input", actualizarSuma);
    filas.append(f);
  };
  const cargarPesos = (pesos) => {
    filas.replaceChildren();
    const fraccion = Object.values(pesos).reduce((a, b) => a + b, 0) <= 1.5;  // los ejemplos vienen en fracción
    for (const [id, w] of Object.entries(pesos)) agregarFila(id, String(Math.round((fraccion ? w * 100 : w) * 10) / 10));
    actualizarSuma();
  };
  // Opciones
  const sel = (aria, opciones, valor) => { const x = el("select", { "aria-label": aria }, opciones.map(([k, t]) => el("option", { value: k }, t))); x.value = valor; return x; };
  const moneda = sel("Moneda", [["COP", "Pesos"], ["USD", "Dólares"]], "COP");
  const rebal = sel("Rebalanceo", Object.entries(REBALANCEO_TXT), "anual");
  const banda = el("input", { type: "number", min: "1", max: "50", step: "1", value: "5", "aria-label": "Banda en puntos", style: { width: "70px" } });
  const cajaBanda = el("span", { class: "control", hidden: true }, banda, el("span", { class: "nota" }, "puntos"));
  rebal.addEventListener("change", () => { cajaBanda.hidden = rebal.value !== "bandas"; });
  const desde = el("input", { type: "month", "aria-label": "Desde", style: { width: "150px" } });
  const hasta = el("input", { type: "month", "aria-label": "Hasta", style: { width: "150px" } });
  const inicial = el("input", { type: "number", min: "1", step: "1000000", value: "100000000", "aria-label": "Valor inicial", style: { width: "150px" } });
  const aporte = el("input", { type: "number", min: "0", step: "100000", value: "0", "aria-label": "Aporte mensual", style: { width: "130px" } });
  const costos = el("input", { type: "checkbox", checked: true, "aria-label": "Incluir costos" });
  const benchOpciones = [["", "Ninguno"], ["efectivo_cop", "Efectivo en pesos"], ["acciones_co_igual", "Acciones colombianas (pesos iguales)"],
    ...cat.ejemplos.map((e) => ["ej:" + e.id, "Ejemplo: " + e.nombre])];
  const bench = sel("Benchmark", benchOpciones, "efectivo_cop");
  const benchPesos = () => !bench.value ? null : bench.value.startsWith("ej:") ? cat.ejemplos.find((e) => "ej:" + e.id === bench.value).pesos : { [bench.value]: 1 };
  const parametros = () => ({ pesos: pesosDe(), rebalanceo: rebal.value, banda: Number(banda.value), moneda: moneda.value, desde: desde.value || null,
    hasta: hasta.value || null, valor_inicial: Number(inicial.value), aporte_mensual: Number(aporte.value), con_costos: costos.checked,
    benchmark: benchPesos(), benchmark_id: bench.value });
  const aplicar = (pr) => {
    cargarPesos(pr.pesos); rebal.value = pr.rebalanceo || "anual"; banda.value = pr.banda ?? 5; cajaBanda.hidden = rebal.value !== "bandas";
    moneda.value = pr.moneda || "COP"; desde.value = pr.desde || ""; hasta.value = pr.hasta || ""; inicial.value = pr.valor_inicial ?? 100000000;
    aporte.value = pr.aporte_mensual ?? 0; costos.checked = pr.con_costos !== false; bench.value = pr.benchmark_id ?? "efectivo_cop";
  };
  // Partir de un ejemplo o de un escenario guardado
  const partir = el("select", { "aria-label": "Partir de" });
  const pintarPartir = () => partir.replaceChildren(el("option", { value: "" }, "Partir de mi cartera, un ejemplo o un escenario guardado…"),
    misCarteras.length ? el("optgroup", { label: "Mis carteras (pesos de hoy)" }, misCarteras.map((c) => el("option", { value: "ca:" + c.cartera_id }, c.nombre))) : null,
    el("optgroup", { label: "Ejemplos (para comparar, no son recomendaciones)" }, cat.ejemplos.map((e) => el("option", { value: "ej:" + e.id }, e.nombre))),
    guardados.length ? el("optgroup", { label: "Escenarios guardados" }, guardados.map((e) => el("option", { value: "es:" + e.nombre }, e.nombre))) : null);
  pintarPartir();
  partir.addEventListener("change", async () => {
    if (partir.value.startsWith("ca:")) {
      try {
        const r = await api("/api/backtest/desde_cartera/" + encodeURIComponent(partir.value.slice(3)));
        cargarPesos(r.pesos);
        estadoTxt.textContent = `Pesos de la cartera al ${fecha(r.fecha)}.` + (r.avisos.length ? " " + r.avisos.join(" ") : "");
      } catch (e) { estadoTxt.textContent = "No se pudo: " + String(e.message || e).replace(/^\d+ · /, ""); }
      return;
    }
    if (partir.value.startsWith("ej:")) cargarPesos(cat.ejemplos.find((e) => "ej:" + e.id === partir.value).pesos);
    else if (partir.value.startsWith("es:")) aplicar(guardados.find((e) => "es:" + e.nombre === partir.value).parametros);
  });
  const nombreEsc = el("input", { type: "text", placeholder: "Nombre del escenario", "aria-label": "Nombre del escenario", style: { width: "220px" } });
  const estadoTxt = el("span", { class: "nota", role: "status" });
  const probar = el("button", { type: "button", class: "boton primario" }, "Probar con la historia");
  const guardar = el("button", { type: "button", class: "boton" }, "Guardar escenario");
  const borrar = el("button", { type: "button", class: "boton" }, "Borrar escenario");
  guardar.onclick = async () => {
    if (!nombreEsc.value.trim()) { estadoTxt.textContent = "Escriba un nombre para el escenario."; return; }
    try { guardados = (await postear("/api/backtest/escenarios", { nombre: nombreEsc.value.trim(), parametros: parametros() })).escenarios; pintarPartir(); estadoTxt.textContent = `Guardado «${nombreEsc.value.trim()}».`; }
    catch (e) { estadoTxt.textContent = "No se guardó: " + String(e.message || e).replace(/^\d+ · /, ""); }
  };
  borrar.onclick = async () => {
    const nombre = nombreEsc.value.trim() || (partir.value.startsWith("es:") ? partir.value.slice(3) : "");
    if (!nombre) { estadoTxt.textContent = "Elija o escriba el nombre del escenario que quiere borrar."; return; }
    try { guardados = (await api("/api/backtest/escenarios/" + encodeURIComponent(nombre), { method: "DELETE", headers: { "X-Invest": "1" } })).escenarios; pintarPartir(); estadoTxt.textContent = `Borrado «${nombre}».`; }
    catch (e) { estadoTxt.textContent = "No se borró: " + String(e.message || e).replace(/^\d+ · /, ""); }
  };
  const agregar = el("button", { type: "button", class: "boton" }, "Agregar activo");
  agregar.onclick = () => agregarFila();
  const control = (rotulo, ...hijos) => el("span", { class: "control" }, el("span", { class: "rotulo-control" }, rotulo), ...hijos);
  const resultados = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  v.append(lista, el("section", { class: "panel" },
    el("div", { class: "encabezado" }, el("h2", {}, "Cartera"), partir),
    filas, el("div", { style: { display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" } }, agregar, sumaTxt),
    el("div", { class: "controles-precio", style: { marginTop: "12px" } },
      control("Moneda", moneda), control("Rebalancear", rebal, cajaBanda), control("Benchmark", bench),
      control("Desde", desde), control("Hasta", hasta), control("Valor inicial", inicial), control("Aporte mensual", aporte),
      control("Costos", el("label", { style: { display: "inline-flex", gap: "6px", alignItems: "center" } }, costos, "incluir"))),
    el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", marginTop: "12px" } }, probar, nombreEsc, guardar, borrar, estadoTxt),
    el("p", { class: "desc" }, "Sin fechas, usa todo el periodo en que todos los activos tienen datos, hasta el último mes cerrado. Los costos son supuestos por activo (comisión y diferencial: 0,5 % en acciones); los activos «aprox.» se reconstruyen desde su tasa mientras llegan sus series.")),
    resultados);
  probar.onclick = async () => {
    probar.disabled = true; estadoTxt.textContent = "Calculando…";
    try {
      estadoLab = parametros();
      const r = await postear("/api/backtest", estadoLab);
      estadoTxt.textContent = "";
      pintarResultado(resultados, r, bench.options[bench.selectedIndex].text);
    } catch (e) { estadoTxt.textContent = "No se pudo: " + String(e.message || e).replace(/^\d+ · /, ""); }
    probar.disabled = false;
  };
  if (estadoLab) aplicar(estadoLab);
  else cargarPesos(cat.ejemplos.find((e) => e.id === "60_40")?.pesos || { efectivo_cop: 1 });
  probar.onclick();
};
function pintarResultado(caja, r, nombreBench) {
  const m = r.metricas, b = r.benchmark?.metricas;
  const per = r.periodo;
  const dinero = (x) => (r.moneda === "USD" ? "US$ " : "$ ") + num(x, 0);
  const reales = m.retorno_real_anual != null;
  const indicadores = el("section", { class: "indicadores", "aria-label": "Resultado" },
    kpi("Retorno anual", pct(m.retorno_anual), reales ? "real " + pct(m.retorno_real_anual) + (m.real_desde ? " desde " + fechaCorta(m.real_desde) : "") : null),
    kpi("Volatilidad anual", pct(m.volatilidad_anual)),
    kpi("Caída máxima", pct(m.caida_maxima), m.caida_maxima < 0 ? `${fechaCorta(m.caida_desde)} a ${fechaCorta(m.caida_hasta)} · ${m.meses_recuperacion == null ? "aún no se recupera" : m.meses_recuperacion + " meses para recuperarse"}` : null, "baja"),
    kpi("Sharpe", m.sharpe == null ? "—" : num(m.sharpe, 2), "frente al efectivo"),
    kpi("Valor final", dinero(r.valor_final), r.aportes ? "con " + dinero(r.aportes) + " de aportes" : `desde ${fechaCorta(per.desde)}`));
  const grafico = el("div", { class: "grafico" }), graficoCaidas = el("div", { class: "grafico" });
  const serie = (k) => r.serie.map((p) => ({ x: p.fecha, y: p[k] }));
  const series = [{ nombre: "Cartera", color: COLOR_CARTERA, puntos: serie("indice") }];
  if (r.benchmark) series.push({ nombre: nombreBench, color: COLOR_BENCH, discontinua: true, puntos: serie("indice_benchmark") });
  const seriesCaidas = [{ nombre: "Cartera", color: "#FF7A6B", puntos: r.serie.map((p) => ({ x: p.fecha, y: p.caida * 100 })) }];
  if (r.benchmark) seriesCaidas.push({ nombre: nombreBench, color: COLOR_BENCH, discontinua: true, puntos: r.serie.map((p) => ({ x: p.fecha, y: p.caida_benchmark * 100 })) });
  const fila = (t, k, f, varId) => ({ t, c: f(m[k]), b: b ? f(b[k]) : null, varId });
  const fp = (x) => pct(x, 1), fn = (x) => x == null ? "—" : num(x, 2);
  const metricasFilas = [
    fila("Retorno anual", "retorno_anual", fp), fila("Retorno real anual", "retorno_real_anual", fp), fila("Volatilidad anual", "volatilidad_anual", fp),
    fila("Caída máxima", "caida_maxima", fp), { t: "Meses para recuperarse", c: m.meses_recuperacion ?? "no se recupera", b: b ? (b.meses_recuperacion ?? "no se recupera") : null },
    fila("Sharpe", "sharpe", fn), fila("Sortino", "sortino", fn), fila("Peor 5 % de los meses (CVaR)", "cvar_95_mensual", fp),
    fila("Peor mes", "peor_mes", fp), fila("Meses positivos", "meses_positivos", (x) => pct(x, 0)),
    { t: "Peor año", c: m.peor_anio ? `${m.peor_anio[0]}: ${pct(m.peor_anio[1])}` : "—", b: b ? (b.peor_anio ? `${b.peor_anio[0]}: ${pct(b.peor_anio[1])}` : "—") : null },
    { t: "Mejor año", c: m.mejor_anio ? `${m.mejor_anio[0]}: ${pct(m.mejor_anio[1])}` : "—", b: b ? (b.mejor_anio ? `${b.mejor_anio[0]}: ${pct(b.mejor_anio[1])}` : "—") : null },
    fila("Rotación por año", "rotacion_anual", (x) => pct(x, 0)), fila("Costos por año", "costos_anuales", (x) => pct(x, 2)),
    { t: "Rebalanceos", c: m.rebalanceos, b: b ? b.rebalanceos : null }];
  const cols = [{ k: "t", t: "Métrica", izq: true }, { k: "c", t: "Cartera" }, ...(b ? [{ k: "b", t: nombreBench }] : [])];
  const ventanasFilas = r.ventanas.map((w) => ({ ...w, nombre: `${w.anios} años` }));
  const benchV = new Map((r.benchmark?.ventanas || []).map((w) => [w.anios, w]));
  const colsV = [{ k: "nombre", t: "Ventana", izq: true }, { k: "ventanas", t: "Ventanas" }, { k: "peor", t: "Peor", f: (w) => pct(w.peor) },
    { k: "mediana", t: "Mediana", f: (w) => pct(w.mediana) }, { k: "mejor", t: "Mejor", f: (w) => pct(w.mejor) },
    { k: "peor_real", t: "Peor real", f: (w) => pct(w.peor_real) }, { k: "reales_negativas", t: "Reales negativas", f: (w) => pct(w.reales_negativas, 0) },
    ...(r.benchmark ? [{ k: "bm", t: "Mediana " + nombreBench.toLowerCase(), f: (w) => pct(benchV.get(w.anios)?.mediana) }] : [])];
  const anualesB = new Map((r.benchmark?.anuales || []).map((x) => [x.anio, x.retorno]));
  const anuales = el("div", { class: "anuales" }, r.anuales.map((x) => el("div", { class: "anio " + (x.retorno >= 0 ? "sube" : "baja"), title: anualesB.size ? `${nombreBench}: ${pct(anualesB.get(x.anio))}` : "" },
    el("span", { class: "nota" }, String(x.anio)), el("strong", {}, pct(x.retorno, 1)))));
  const activosCols = [{ k: "nombre", t: "Activo", izq: true, f: (a) => [a.nombre, a.aproximado ? el("span", { class: "chip gris", style: { marginLeft: "6px" } }, "aprox.") : null] },
    { k: "peso", t: "Peso objetivo", f: (a) => pct(a.peso, 1) }, { k: "peso_final", t: "Peso al final", f: (a) => pct(a.peso_final, 1) },
    { k: "retorno_anual", t: "Retorno anual del activo", f: (a) => pct(a.retorno_anual) }, { k: "costo", t: "Costo por operación", f: (a) => pct(a.costo, 2) }];
  caja.replaceChildren(
    el("div", { class: "sub" }, `${fecha(per.desde)} a ${fecha(per.hasta)} · ${per.meses} meses · en ${r.moneda === "USD" ? "dólares" : "pesos"}`),
    indicadores,
    ...(r.avisos.length ? [el("section", { class: "panel" }, el("h2", {}, "Tenga en cuenta"), el("ul", { class: "desc" }, r.avisos.map((a) => el("li", {}, a))))] : []),
    el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Valor de 100 invertidos (sin aportes)"), leyenda(series.map((x) => [x.color, x.nombre]))), grafico),
    el("section", { class: "panel" }, el("h2", {}, "Caída desde el máximo anterior"), graficoCaidas),
    el("section", { class: "panel" }, el("h2", {}, "Métricas"), tabla(cols, metricasFilas)),
    el("section", { class: "panel" }, el("h2", {}, "Según cuándo empieza"),
      el("p", { class: "desc" }, "Retorno anual de todas las ventanas de 3, 5 y 10 años dentro del periodo, empezando cada mes. Muestra qué tanto depende el resultado del momento de entrada; «reales negativas» es la fracción de ventanas que perdieron contra la inflación."),
      ventanasFilas.length ? tabla(colsV, ventanasFilas) : el("div", { class: "vacio" }, "El periodo es muy corto para ventanas de 3 años.")),
    el("section", { class: "panel" }, el("h2", {}, "Retorno de cada año"), anuales),
    el("section", { class: "panel" }, el("h2", {}, "Activos"), tabla(activosCols, r.activos)));
  lineas(grafico, series, { alto: 280, titulo: "Valor de la cartera", fy: (x) => num(x, 0) });
  lineas(graficoCaidas, seriesCaidas, { alto: 180, titulo: "Caídas", max: 0, fy: (x) => num(x, 0) + " %" });
}

// ===== Asignación de activos (etapa 3) =====
// Supuestos de mercado por componentes y las tres carteras: optimizada (con vistas de Black-Litterman),
// HRP y benchmark del perfil (src/invest/asignacion.py). Carteras modelo para comparar, no recomendaciones.
const METODO_TXT = { optimizada: "Optimizada", hrp: "Paridad de riesgo jerárquica (HRP)", benchmark: "Benchmark del perfil" };
const COLORES_ACTIVO = ["#6E9BFF", "#3DDC97", "#FFB547", "#C792EA", "#FF7A6B", "#4FD1C5", "#F78FB3", "#A3BE8C"];
let estadoAsig = null;
paginas.asignacion = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Asignación de activos"),
    el("div", { class: "sub" }, "Tres maneras de repartir el dinero entre clases de activos, con los supuestos de retorno a la vista. Son carteras modelo para comparar y aprender, no una recomendación: cambie los supuestos y vea qué tanto se mueven.")));
  const [cat, estado] = await Promise.all([api("/api/backtest/activos"), api("/api/estado")]);
  const porId = new Map(cat.activos.map((a) => [a.id, a]));
  const nombre = (id) => porId.get(id)?.nombre || id;
  const color = (id, lista) => COLORES_ACTIVO[lista.indexOf(id) % COLORES_ACTIVO.length];
  const st = estadoAsig || { activos: ["efectivo_cop", "tes_10a", "acciones_co_igual", "efectivo_usd", "tesoro_10a"], moneda: "COP",
    volatilidad_objetivo: 10, maximo_por_activo: 60, vistas: [], ajustes: {}, perfil_id: "" };
  // Parámetros
  const perfil = el("select", { "aria-label": "Perfil" }, el("option", { value: "" }, "Sin perfil (parámetros a mano)"),
    (estado.perfiles || []).map((p) => el("option", { value: p.perfil_id }, p.nombre)));
  perfil.value = st.perfil_id || "";
  const moneda = el("select", { "aria-label": "Moneda" }, el("option", { value: "COP" }, "Pesos"), el("option", { value: "USD" }, "Dólares"));
  moneda.value = st.moneda;
  const vol = el("input", { type: "number", min: "1", max: "60", step: "0.5", value: String(st.volatilidad_objetivo), "aria-label": "Volatilidad objetivo", style: { width: "80px" } });
  const maximo = el("input", { type: "number", min: "5", max: "100", step: "5", value: String(st.maximo_por_activo), "aria-label": "Máximo por activo", style: { width: "80px" } });
  const control = (rotulo, ...hijos) => el("span", { class: "control" }, el("span", { class: "rotulo-control" }, rotulo), ...hijos);
  // Activos elegidos
  const elegidos = new Set(st.activos);
  const chips = el("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" } });
  const lista = el("datalist", { id: "asig-activos" }, cat.activos.map((a) => el("option", { value: a.nombre })));
  const porNombre = new Map(cat.activos.map((a) => [a.nombre, a.id]));
  const buscar = el("input", { type: "text", list: "asig-activos", placeholder: "Agregar un activo", "aria-label": "Agregar un activo", style: { width: "280px" } });
  buscar.addEventListener("change", () => { const id = porNombre.get(buscar.value.trim()); if (id) { elegidos.add(id); buscar.value = ""; pintarChips(); } });
  const pintarChips = () => chips.replaceChildren(...[...elegidos].map((id) => {
    const quitar = el("button", { type: "button", class: "boton", "aria-label": "Quitar " + nombre(id), style: { height: "26px", padding: "0 8px" } }, "×");
    quitar.onclick = () => { elegidos.delete(id); pintarChips(); };
    return el("span", { class: "chip gris", style: { display: "inline-flex", gap: "6px", alignItems: "center" } }, nombre(id), quitar);
  }), buscar);
  pintarChips();
  // Vistas
  const vistas = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } });
  const agregarVista = (x = {}) => {
    const act = el("select", { "aria-label": "Activo de la vista" }, [...elegidos].map((id) => el("option", { value: id }, nombre(id))));
    if (x.activo) act.value = x.activo;
    const ret = el("input", { type: "number", step: "0.5", "aria-label": "Retorno real anual esperado", value: x.retorno_real != null ? String(x.retorno_real * 100) : "", placeholder: "% real anual", style: { width: "110px" } });
    const conf = el("input", { type: "number", min: "1", max: "99", step: "5", "aria-label": "Confianza", value: String(x.confianza != null ? x.confianza * 100 : 50), style: { width: "80px" } });
    const quitar = el("button", { type: "button", class: "boton", "aria-label": "Quitar vista" }, "×");
    const fila = el("div", { class: "vista", style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
      act, el("span", { class: "nota" }, "rendirá"), ret, el("span", { class: "nota" }, "% real al año, con confianza de"), conf, el("span", { class: "nota" }, "%"), quitar);
    quitar.onclick = () => fila.remove();
    vistas.append(fila);
  };
  for (const x of st.vistas) agregarVista(x);
  const botonVista = el("button", { type: "button", class: "boton" }, "Agregar una vista");
  botonVista.onclick = () => agregarVista();
  const leerVistas = () => [...vistas.querySelectorAll(".vista")].map((f) => {
    const [act, ret, conf] = f.querySelectorAll("select, input");
    return { activo: act.value, retorno_real: ret.value === "" ? null : Number(ret.value) / 100, confianza: Number(conf.value) / 100 };
  }).filter((x) => x.retorno_real != null);
  const calcularBoton = el("button", { type: "button", class: "boton primario" }, "Calcular las tres carteras");
  const estadoTxt = el("span", { class: "nota", role: "status" });
  const supuestosCaja = el("div");
  const resultados = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  const ajustes = { ...st.ajustes };
  v.append(lista, el("section", { class: "panel" }, el("h2", {}, "Parámetros"),
    el("div", { class: "controles-precio" }, control("Perfil", perfil), control("Moneda", moneda),
      control("Volatilidad objetivo", vol, el("span", { class: "nota" }, "% anual")), control("Máximo por activo", maximo, el("span", { class: "nota" }, "%"))),
    el("div", { style: { marginTop: "12px" } }, el("span", { class: "rotulo-control" }, "Activos"), chips),
    el("p", { class: "desc" }, "Con un perfil, la volatilidad objetivo y la moneda salen de él (puede cambiarlas) y el benchmark es su asignación objetivo. Aún no hay acciones del exterior ni curva de TES: los TES y el Tesoro se aproximan desde su tasa.")),
    el("section", { class: "panel" }, el("h2", {}, "Vistas propias (opcional)"),
      el("p", { class: "desc" }, "Si cree que un activo rendirá distinto del supuesto, escríbalo con su confianza: Black-Litterman mezcla la vista con el supuesto según esa confianza y según cómo se mueve el activo con los demás."),
      vistas, el("div", { style: { marginTop: "8px" } }, botonVista)),
    el("div", { style: { display: "flex", gap: "12px", alignItems: "center" } }, calcularBoton, estadoTxt),
    supuestosCaja, resultados, seccionValidacion(() => parametros(), nombre));
  perfil.addEventListener("change", () => {
    const p = (estado.perfiles || []).find((x) => x.perfil_id === perfil.value);
    if (p) estadoTxt.textContent = "Al calcular se usan la volatilidad objetivo y la moneda del perfil, salvo que las cambie aquí.";
  });
  const parametros = () => ({ activos: [...elegidos], moneda: moneda.value, volatilidad_objetivo: Number(vol.value) / 100,
    maximo_por_activo: Number(maximo.value) / 100, vistas: leerVistas(), ajustes: { ...ajustes }, perfil_id: perfil.value || null });
  calcularBoton.onclick = async () => {
    calcularBoton.disabled = true; estadoTxt.textContent = "Calculando…";
    try {
      const par = parametros();
      estadoAsig = { ...par, volatilidad_objetivo: Number(vol.value), maximo_por_activo: Number(maximo.value), perfil_id: perfil.value };
      const r = await postear("/api/asignacion", par);
      estadoTxt.textContent = "";
      pintarSupuestos(r); pintarMetodos(r);
    } catch (e) { estadoTxt.textContent = "No se pudo: " + String(e.message || e).replace(/^\d+ · /, ""); }
    calcularBoton.disabled = false;
  };
  const pintarSupuestos = (r) => {
    const filas = Object.entries(r.supuestos).map(([id, s]) => ({ id, ...s }));
    const entrada = (f) => {
      const x = el("input", { type: "number", step: "0.25", value: (f.real * 100).toFixed(2), "aria-label": "Retorno real de " + nombre(f.id), style: { width: "90px" } });
      x.addEventListener("change", () => { ajustes[f.id] = Number(x.value) / 100; estadoTxt.textContent = "Supuesto cambiado: vuelva a calcular."; });
      return el("span", { style: { display: "inline-flex", gap: "6px", alignItems: "center" } }, x, "%", f.ajustado ? el("span", { class: "chip" }, "suyo") : null);
    };
    const cuenta = (f) => el("ul", { class: "desc", style: { margin: 0, paddingLeft: "18px", whiteSpace: "normal", minWidth: "320px" } }, f.componentes.map(([t, v]) => el("li", {}, `${t}: ${pct(v, 2)}`)), f.nota ? el("li", { class: "nota" }, "Datos: " + f.nota) : null);
    const restaurar = el("button", { type: "button", class: "boton" }, "Volver a los supuestos calculados");
    restaurar.onclick = () => { for (const k of Object.keys(ajustes)) delete ajustes[k]; calcularBoton.onclick(); };
    supuestosCaja.replaceChildren(el("section", { class: "panel" },
      el("div", { class: "encabezado" }, el("h2", {}, "Supuestos de mercado · retorno real anual esperado a 10 años"), Object.keys(ajustes).length ? restaurar : null),
      el("p", { class: "desc" }, `Por componentes con los datos de hoy, nunca el promedio histórico. Inflación esperada: ${pct(r.inflacion_esperada.COP, 1)} en Colombia y ${pct(r.inflacion_esperada.USD, 1)} en EE. UU. (config/supuestos_mercado.yaml). Escriba otro valor para usar el suyo.`),
      tabla([{ k: "id", t: "Activo", izq: true, f: (f) => nombre(f.id) }, { k: "real", t: "Central", f: entrada },
        { k: "rango", t: "Rango", f: (f) => `${pct(f.bajo, 1)} a ${pct(f.alto, 1)}` }, { k: "nominal", t: "Nominal", f: (f) => pct(f.nominal, 1) },
        { k: "componentes", t: "Cuenta", izq: true, f: cuenta }], filas)));
  };
  const pintarMetodos = (r) => {
    const lista = r.activos.concat(Object.keys(r.metodos.benchmark.pesos).filter((a) => !r.activos.includes(a)));
    const barra = (valor, c, texto) => el("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
      el("div", { style: { flex: "1 1 auto", background: "var(--panel2)", borderRadius: "4px", height: "10px", overflow: "hidden" } },
        el("div", { style: { width: `${Math.max(0, Math.min(100, valor * 100))}%`, background: c, height: "100%", borderRadius: "4px" } })),
      el("span", { class: "nota", style: { minWidth: "48px", textAlign: "right" } }, texto));
    const tarjeta = (clave) => {
      const m = r.metodos[clave];
      const ids = Object.keys(m.pesos).sort((a, b) => m.pesos[b] - m.pesos[a]);
      const probar = el("button", { type: "button", class: "boton" }, "Probar en el Laboratorio");
      probar.onclick = () => {
        estadoLab = { pesos: Object.fromEntries(ids.map((id) => [id, Math.round(m.pesos[id] * 1000) / 10])), rebalanceo: "anual", banda: 5,
          moneda: r.moneda, desde: null, hasta: null, valor_inicial: 100000000, aporte_mensual: 0, con_costos: true, benchmark_id: "efectivo_cop" };
        location.hash = "#/laboratorio";
      };
      return el("section", { class: "panel", style: { flex: "1 1 300px", minWidth: "280px" } },
        el("h2", {}, METODO_TXT[clave]), el("p", { class: "desc" }, m.nota),
        el("dl", { class: "resumen-metodo" },
          el("dt", {}, "Retorno real esperado"), el("dd", {}, el("strong", {}, pct(m.retorno_real, 1)),
            m.retorno_real_bajo != null ? el("span", { class: "nota" }, ` (${pct(m.retorno_real_bajo, 1)} a ${pct(m.retorno_real_alto, 1)})`) : null),
          el("dt", {}, "Volatilidad anual"), el("dd", {}, el("strong", {}, pct(m.volatilidad, 1))),
          el("dt", {}, "Peor 5 % de los meses (CVaR)"), el("dd", {}, el("strong", {}, pct(m.cvar_95_mensual, 1)))),
        el("h3", { class: "rotulo-control", style: { marginTop: "12px" } }, "Pesos"),
        ...ids.map((id) => el("div", {}, el("div", { class: "nota" }, nombre(id)), barra(m.pesos[id], color(id, lista), pct(m.pesos[id], 1)))),
        m.contribucion_riesgo ? el("h3", { class: "rotulo-control", style: { marginTop: "12px" } }, "Cuánto del riesgo aporta cada uno") : null,
        ...(m.contribucion_riesgo ? ids.filter((id) => m.contribucion_riesgo[id] != null).map((id) =>
          el("div", {}, el("div", { class: "nota" }, nombre(id)), barra(Math.max(0, m.contribucion_riesgo[id]), color(id, lista), pct(m.contribucion_riesgo[id], 0)))) : []),
        el("div", { style: { marginTop: "12px" } }, probar));
    };
    resultados.replaceChildren(
      ...(r.avisos.length ? [el("section", { class: "panel" }, el("h2", {}, "Tenga en cuenta"), el("ul", { class: "desc" }, r.avisos.map((a) => el("li", {}, a))))] : []),
      el("div", { style: { display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "stretch" } }, ...["optimizada", "hrp", "benchmark"].map(tarjeta)),
      el("p", { class: "desc" }, `Volatilidad, CVaR y contribución al riesgo salen de ${r.periodo_escenarios.meses} meses de historia (${fecha(r.periodo_escenarios.desde)} a ${fecha(r.periodo_escenarios.hasta)}) recentrados en los supuestos, con covarianza de Ledoit-Wolf. Una contribución negativa quiere decir que el activo baja el riesgo del conjunto. «Probar en el Laboratorio» muestra cómo le habría ido a esos pesos con la historia (dentro de muestra: la prueba fuera de muestra es la siguiente etapa).`));
  };
  calcularBoton.onclick();
};

// Etapa 4: ¿los métodos le habrían ganado a la mezcla simple, sin mirar al futuro?
const COLORES_METODO = { optimizada: "#6E9BFF", hrp: "#3DDC97", benchmark: "#FFB547", iguales: "#C792EA" };
function seccionValidacion(parametros, nombre) {
  const frecuencia = el("select", { "aria-label": "Rebalanceo de la validación" }, el("option", { value: "anual" }, "Cada año"),
    el("option", { value: "semestral" }, "Cada semestre"), el("option", { value: "trimestral" }, "Cada trimestre"));
  const boton = el("button", { type: "button", class: "boton primario" }, "Validar con la historia");
  const estado = el("span", { class: "nota", role: "status" });
  const caja = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  boton.onclick = async () => {
    boton.disabled = true; estado.textContent = "Recorriendo la historia: unos segundos…";
    try {
      const r = await postear("/api/asignacion/validacion", { ...parametros(), frecuencia: frecuencia.value });
      estado.textContent = ""; pintarValidacion(caja, r, nombre);
    } catch (e) { estado.textContent = "No se pudo: " + String(e.message || e).replace(/^\d+ · /, ""); }
    boton.disabled = false;
  };
  return el("section", { class: "panel" },
    el("h2", {}, "¿Funciona fuera de muestra?"),
    el("p", { class: "desc" }, "Recorre la historia como si estuviera en cada fecha: con los supuestos y la covarianza que se conocían ese día elige los pesos de cada método, los mantiene hasta el siguiente rebalanceo con los retornos que de verdad ocurrieron y paga los costos. Se compara con el benchmark y con pesos iguales (1/N), la vara que muchas optimizaciones no superan. Usa los activos, la moneda, la volatilidad y el máximo de arriba."),
    el("div", { style: { display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" } },
      el("span", { class: "control" }, el("span", { class: "rotulo-control" }, "Rebalancear"), frecuencia), boton, estado),
    caja);
}
function pintarValidacion(caja, r, nombre) {
  const metodos = ["optimizada", "hrp", "benchmark", "iguales"];
  const grafico = el("div", { class: "grafico" });
  const azar = (c) => c.t == null ? "—" : Math.abs(c.t) >= 2 ? `sí (t ${num(c.t, 2)})` : `no (t ${num(c.t, 2)})`;
  const filas = metodos.map((k) => {
    const m = r.metodos[k].metricas, c = r.metodos[k].contra_benchmark, c5 = r.metodos[k].contra_benchmark_5a || {};
    return { k, nombre: r.metodos[k].nombre, ret: m.retorno_anual, real: m.retorno_real_anual, vol: m.volatilidad_anual, dd: m.caida_maxima,
      sharpe: m.sharpe, rot: m.rotacion_anual, costos: m.costos_anuales, exceso: k === "benchmark" ? null : c.exceso_anual,
      azar: k === "benchmark" ? "" : azar(c), gana: k === "benchmark" ? null : c.ventanas_3a_gana, exceso5: k === "benchmark" ? null : c5.exceso_anual };
  });
  const cols = [{ k: "nombre", t: "Método", izq: true, f: (x) => el("span", {}, el("i", { class: "muestra-media", style: { background: COLORES_METODO[x.k] } }), " ", x.nombre) },
    { k: "ret", t: "Retorno anual", f: (x) => pct(x.ret, 1) }, { k: "real", t: "Real", f: (x) => pct(x.real, 1) },
    { k: "vol", t: "Volatilidad", f: (x) => pct(x.vol, 1) }, { k: "dd", t: "Caída máxima", f: (x) => pct(x.dd, 1) },
    { k: "sharpe", t: "Sharpe", f: (x) => x.sharpe == null ? "—" : num(x.sharpe, 2) },
    { k: "rot", t: "Rotación · costos por año", f: (x) => `${pct(x.rot, 0)} · ${pct(x.costos, 2)}` },
    { k: "exceso", t: "Contra el benchmark", f: (x) => x.exceso == null ? "—" : pct(x.exceso, 1) },
    { k: "azar", t: "¿Se distingue del azar?" }, { k: "gana", t: "Ventanas de 3 años que gana", f: (x) => x.gana == null ? "—" : pct(x.gana, 0) },
    { k: "exceso5", t: "Últimos 5 años", f: (x) => x.exceso5 == null ? "—" : pct(x.exceso5, 1) }];
  // Pesos de la optimizada en cada rebalanceo (cada año, o el primero de cada año)
  const vistos = new Set();
  const pesosAnuales = r.pesos.filter((p) => { const y = p.fecha.slice(0, 4); if (vistos.has(y)) return false; vistos.add(y); return true; });
  const activos = r.parametros.activos;
  const colsPesos = [{ k: "fecha", t: "Fecha", izq: true, f: (p) => fechaCorta(p.fecha) + (p.minima ? " *" : "") },
    ...activos.map((a) => ({ k: a, t: nombre(a).replace(/ \(.*\)$/, ""), f: (p) => p.optimizada[a] ? pct(p.optimizada[a], 0) : "·" }))];
  const supPorFecha = new Map(r.supuestos.map((s) => [s.fecha, s]));
  const colsSup = [{ k: "fecha", t: "Fecha", izq: true, f: (p) => fechaCorta(p.fecha) }, ...activos.map((a) => ({ k: a, t: nombre(a).replace(/ \(.*\)$/, ""), f: (p) => pct(supPorFecha.get(p.fecha)?.[a], 1) }))];
  const f = r.factores || {};
  const filaFactor = (nombreFila, d) => !d || !d.superior ? null : { nombre: nombreFila, desde: d.desde, meses: d.meses,
    sup: d.superior.retorno_anual_neto, uni: d.universo.retorno_anual_neto, exceso: d.exceso_neto_anual, azar: azar({ t: d.t }) };
  const filasF = [filaFactor("Todo el periodo", f.todo), filaFactor("Desde 2018 (fuera de muestra)", f.fuera_de_muestra)].filter(Boolean);
  caja.replaceChildren(
    el("div", { class: "sub" }, `${fecha(r.periodo.desde)} a ${fecha(r.periodo.hasta)} · ${r.periodo.meses} meses fuera de muestra · ${r.pesos.length} rebalanceos`),
    el("div", { class: "encabezado" }, el("h3", { class: "rotulo-control" }, "Valor de 100 invertidos"), leyenda(metodos.map((k) => [COLORES_METODO[k], r.metodos[k].nombre]))),
    grafico,
    tabla(cols, filas),
    el("p", { class: "desc" }, "«Contra el benchmark» es la diferencia de retorno por año; solo cuenta como ventaja si se distingue del azar (estadístico t de Newey-West de 2 o más). Un método con menos volatilidad puede rendir menos y aun así ser mejor por unidad de riesgo: compare también el Sharpe y la caída máxima."),
    el("details", {}, el("summary", { class: "nota", style: { cursor: "pointer" } }, "Pesos que eligió la optimizada en cada año (* = la volatilidad objetivo era imposible: mínima volatilidad)"), tabla(colsPesos, pesosAnuales)),
    el("details", {}, el("summary", { class: "nota", style: { cursor: "pointer" } }, "Supuestos de retorno real que se conocían en cada fecha"), tabla(colsSup, pesosAnuales)),
    el("h3", { class: "rotulo-control", style: { marginTop: "8px" } }, "El puntaje de factores dentro de las acciones"),
    el("p", { class: "desc" }, `Tercio superior del puntaje de cada mes contra todas las acciones con puntaje (unas ${f.acciones_por_mes || "—"} por mes), a pesos iguales y neto de ${pct(f.costo, 1)} por operación. Los factores se eligieron mirando 2008–2017: solo desde 2018 es una prueba limpia.`),
    filasF.length ? tabla([{ k: "nombre", t: "Periodo", izq: true }, { k: "meses", t: "Meses" }, { k: "sup", t: "Tercio superior", f: (x) => pct(x.sup, 1) },
      { k: "uni", t: "Todas", f: (x) => pct(x.uni, 1) }, { k: "exceso", t: "Diferencia por año", f: (x) => pct(x.exceso, 1) }, { k: "azar", t: "¿Se distingue del azar?" }], filasF)
      : el("div", { class: "vacio" }, f.error || "Sin puntajes mensuales."),
    el("ul", { class: "desc" }, r.avisos.filter((a) => !/se salta/.test(a)).map((a) => el("li", {}, a)),
      r.avisos.some((a) => /se salta/.test(a)) ? el("li", {}, "Fechas sin supuesto para algún activo (se saltan): " + r.avisos.filter((a) => /se salta/.test(a)).map((a) => a.slice(0, 7)).join(", ")) : null));
  lineas(grafico, metodos.map((k) => ({ nombre: r.metodos[k].nombre, color: COLORES_METODO[k], discontinua: k === "benchmark",
    puntos: r.serie.map((p) => ({ x: p.fecha, y: p[k] })) })), { alto: 260, titulo: "Validación fuera de muestra", fy: (x) => num(x, 0) });
}

// ===== Documentos =====
// Los PDF y anexos descargados (Superfinanciera, sitios de las compañías, puestos a mano), por categoría,
// activo y año; cada uno se abre en otra pestaña (de un ZIP, el PDF de los estados que trae adentro)
const LECTURA_DOC = { consenso: ["Leído", "b-bueno"], en_disputa: ["En disputa", "b-neutral"], sin_paginas: ["Sin estados adentro", "b-nd"],
  sin_texto: ["Escaneado (sin texto)", "b-nd"], error: ["Error al leer", "b-debil"], sin_consenso: ["Sin consenso", "b-neutral"] };
paginas.documentos = async (v) => {
  v.append(el("div", {}, el("h1", {}, "Documentos"),
    el("div", { class: "sub" }, "Lo que el sistema ha descargado: información relevante de la Superfinanciera y estados financieros de los sitios de las compañías.")));
  const docs = await api("/api/documentos");
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const unicos = (k) => [...new Set(docs.map((d) => d[k]).filter((x) => x != null && x !== ""))];
  const emisores = [...new Map(docs.map((d) => [d.emisor_id || "", d.emisor + (d.nemotecnico ? ` (${d.nemotecnico})` : "")])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  const selector = (nombre, opciones, todos) => {
    const s = el("select", { "aria-label": nombre, style: { height: "36px" } }, el("option", { value: "" }, todos),
      opciones.map(([val, txt]) => el("option", { value: val }, txt)));
    s.value = params.get(nombre) || ""; return s;
  };
  const fCategoria = selector("categoria", unicos("categoria").sort().map((c) => [c, c]), "Todas las categorías");
  const fActivo = selector("activo", emisores, "Todos los activos");
  const fAnio = selector("anio", unicos("anio").sort((a, b) => b - a).map((a) => [String(a), String(a)]), "Todos los años");
  const fOrigen = selector("origen", unicos("origen").sort().map((o) => [o, o]), "Todos los orígenes");
  const fTexto = el("input", { type: "search", placeholder: "Buscar en el título", "aria-label": "Buscar en el título", value: params.get("texto") || "", style: { height: "36px", width: "220px" } });
  const resumen = el("span", { class: "nota", role: "status" });
  const lista = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  const MAX = 400;
  const pintar = () => {
    const q = { categoria: fCategoria.value, activo: fActivo.value, anio: fAnio.value, origen: fOrigen.value, texto: fTexto.value.trim() };
    const hash = "#/documentos" + (Object.values(q).some(Boolean) ? "?" + new URLSearchParams(Object.entries(q).filter(([, x]) => x)) : "");
    history.replaceState(null, "", hash);
    const t = q.texto.toLowerCase();
    const vistos = docs.filter((d) => (!q.categoria || d.categoria === q.categoria) && (!q.activo || (d.emisor_id || "") === q.activo)
      && (!q.anio || String(d.anio) === q.anio) && (!q.origen || d.origen === q.origen) && (!t || (d.titulo || "").toLowerCase().includes(t)));
    resumen.textContent = `${vistos.length} de ${docs.length} documentos` + (vistos.length > MAX ? ` · se muestran los ${MAX} más recientes; afine los filtros` : "");
    // Agrupados por activo y, dentro, por año (lo más reciente primero)
    const grupos = new Map();
    for (const d of vistos.slice(0, MAX)) {
      const k = d.emisor_id || "";
      if (!grupos.has(k)) grupos.set(k, { nombre: d.emisor, nemotecnico: d.nemotecnico, anios: new Map() });
      const g = grupos.get(k), a = d.anio ?? "Sin fecha";
      if (!g.anios.has(a)) g.anios.set(a, []);
      g.anios.get(a).push(d);
    }
    const ordenados = [...grupos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    lista.replaceChildren(...(ordenados.length ? ordenados.map((g) => el("section", { class: "panel" },
      el("div", { class: "encabezado" }, el("h2", {}, g.nombre + (g.nemotecnico ? ` · ${g.nemotecnico}` : "")),
        el("span", { class: "chip gris" }, `${[...g.anios.values()].flat().length} documentos`)),
      [...g.anios.entries()].map(([anio, items]) => el("div", { class: "grupo-documentos" },
        el("h3", {}, String(anio)),
        el("ul", { class: "lista-documentos" }, items.map((d) => {
          const lect = LECTURA_DOC[d.lectura];
          const enlace = `/api/documentos/archivo?ruta=${encodeURIComponent(d.archivo)}`;
          return el("li", {},
            el("span", { class: "nota fecha-doc" }, d.fecha ? fecha(d.fecha) : "—"),
            el("a", { href: enlace, target: "_blank", rel: "noopener", class: "titulo-doc", title: d.archivo }, d.titulo || d.archivo),
            el("span", { class: "chip gris" }, d.categoria),
            lect ? el("span", { class: "chip " + lect[1], title: "Lectura de los estados financieros" }, lect[0]) : null,
            el("span", { class: "nota" }, `${d.origen} · ${d.tipo.toUpperCase()} · ${d.kb >= 1024 ? num(d.kb / 1024, 1) + " MB" : d.kb + " KB"}`));
        })))))) : [el("div", { class: "vacio" }, "Ningún documento con esos filtros.")]));
  };
  for (const f of [fCategoria, fActivo, fAnio, fOrigen]) f.addEventListener("change", pintar);
  fTexto.addEventListener("input", pintar);
  const limpiar = el("button", { type: "button", class: "boton" }, "Quitar filtros");
  limpiar.onclick = () => { for (const f of [fCategoria, fActivo, fAnio, fOrigen, fTexto]) f.value = ""; pintar(); };
  v.append(el("section", { class: "panel" },
    el("div", { class: "controles-precio" }, fCategoria, fActivo, fAnio, fOrigen, fTexto, limpiar),
    el("p", { class: "desc" }, "Los ZIP de la Superfinanciera se abren directamente en el PDF de los estados que traen. Los documentos son solo para consulta personal: no se redistribuyen."),
    resumen), lista);
  pintar();
};

paginas.salud = async (v) => {
  const d = await api("/api/salud");
  v.append(el("div", {}, el("h1", {}, "Salud de datos y señales"), el("div", { class: "sub" }, "Estado de cada fuente, últimas corridas, validación de factores y tamaño de las tablas")));
  const consola = el("div", { class: "consola", hidden: true });
  const lanzar = async (accion, boton) => {
    boton.disabled = true; consola.hidden = false; consola.textContent = "Iniciando…";
    const r = await postear("/api/acciones/" + accion);
    if (!r.ok) { consola.textContent = r.problemas.join("\n"); boton.disabled = false; return; }
    const sondeo = setInterval(async () => {
      const t = await api("/api/acciones/" + r.trabajo);
      consola.textContent = t.salida.join("\n") || "Corriendo…";
      consola.scrollTop = consola.scrollHeight;
      if (t.fin) { clearInterval(sondeo); boton.disabled = false; consola.textContent += `\n\nTerminó (código ${t.codigo}).`; refrescarEstado(); }
    }, 1500);
  };
  const b1 = el("button", { type: "button", class: "boton primario" }, "Leer la Bolsa de Colombia");
  const b2 = el("button", { type: "button", class: "boton" }, "Actualizar el modelo");
  const b3 = el("button", { type: "button", class: "boton" }, "Verificar el contrato");
  const b4 = el("button", { type: "button", class: "boton" }, "Leer estados de compañías (con ventana)");
  const b5 = el("button", { type: "button", class: "boton" }, "Ver precios de ahora");
  b5.onclick = () => lanzar("leer_en_curso", b5);
  b1.onclick = () => lanzar("leer_bvc", b1); b2.onclick = () => lanzar("actualizar_modelo", b2);
  b4.onclick = () => lanzar("leer_estados_ventana", b4);
  const contrato = el("div");
  b3.onclick = async () => { b3.disabled = true; contrato.textContent = "Verificando…"; const r = await api("/api/salud/contrato");
    contrato.replaceChildren(r.problemas.length ? el("div", { class: "estado-mal" }, r.problemas.join("; ")) : el("div", { class: "estado-ok" }, "Contrato sin problemas")); b3.disabled = false; };
  v.append(panel("Acciones",
    el("p", { class: "desc" }, "Leer la Bolsa: después de las 4:15 p. m. de un día bursátil se guarda el cierre del día; a cualquier hora recupera además los días de las últimas 10 sesiones que falten, con el filtro de fecha de la página (se abre una ventana de Chromium: la Bolsa no permite navegadores sin ventana). Ver precios de ahora: durante la sesión, el último precio con 15 minutos de retraso, guardado aparte del cierre. Actualizar el modelo: incorpora los precios nuevos (invest dims) y recalcula técnico, riesgo, valoración, puntajes, calendario y carteras, solo los pasos con datos nuevos (unos minutos si cambió todo, segundos si no; invest modelo --todo fuerza todo). Leer estados de compañías: abre una ventana en las páginas de inversionistas de Cementos Argos, Celsia, Nutresa y Grupo Argos (sitios que bloquean a los programas); si piden una verificación, resuélvala usted en la ventana; se guardan los PDF de estados consolidados y los que usted abra, y luego se leen con los dos agentes."),
    el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, b1, b5, b4, b2, b3), consola, contrato));
  const claseEstado = (e) => e === "al día" ? "estado-ok" : (e || "").startsWith("manual") || (e || "").startsWith("al día") ? "estado-medio" : "estado-mal";
  v.append(panel("Fuentes", tabla([
    { k: "fuente", t: "Fuente", izq: true }, { k: "ultimo_dato", t: "Último dato", f: (r) => fecha(r.ultimo_dato) },
    { k: "rezago_dias_habiles", t: "Rezago (días hábiles)" }, { k: "estado", t: "Estado", izq: true, f: (r) => el("span", { class: claseEstado(r.estado) }, r.estado) },
    { k: "estado_ultima_ejecucion", t: "Última corrida", izq: true },
  ], d.fuentes)));
  v.append(el("div", { class: "fila" },
    panel("Validación de factores", tabla([
      { k: "factor", t: "Factor", izq: true }, { k: "veredicto", t: "Veredicto", izq: true },
      { k: "ic_medio", t: "IC", f: (r) => num(r.ic_medio, 3) }, { k: "ic_t", t: "t", f: (r) => num(r.ic_t, 1) },
      { k: "ic_medio_fuera_muestra", t: "IC desde 2018", f: (r) => num(r.ic_medio_fuera_muestra, 3) },
      { k: "exceso_superior_neto", t: "Exceso neto", f: (r) => pct(r.exceso_superior_neto, 2) },
    ], d.validacion)),
    panel("Tablas del modelo", tabla([{ k: "tabla", t: "Tabla", izq: true }, { k: "capa", t: "Capa", izq: true }, { k: "megabytes", t: "MB", f: (r) => num(r.megabytes, 1) }, { k: "pagina", t: "Página", izq: true }], d.tablas, { orden: "megabytes" }))));
  v.append(panel("Últimas corridas", tabla([
    { k: "ts_utc", t: "Hora (UTC)", izq: true, f: (r) => (r.ts_utc || "").replace("T", " ").slice(0, 16) }, { k: "fuente_id", t: "Fuente", izq: true },
    { k: "estado", t: "Estado", izq: true }, { k: "filas_validas", t: "Filas" }, { k: "detalle", t: "Detalle", izq: true, f: (r) => (r.detalle || "").slice(0, 120) },
  ], d.ejecuciones)));
};

const NIVELES = { basico: "básico", intermedio: "intermedio", avanzado: "avanzado" };
paginas.aprender = async (v, id) => {
  v.append(el("div", {}, el("h1", {}, "Aprender"), el("div", { class: "sub" }, "Qué es, qué hace y para qué sirve cada variable del sistema. Los textos marcados como borrador están pendientes de revisión.")));
  v.append(await panelComoSeCalcula());
  const porCategoria = {};
  for (const x of Object.values(estado.variables)) (porCategoria[x.categoria] ||= []).push(x);
  for (const [cat, lista] of Object.entries(porCategoria).sort()) {
    v.append(panel(cat.replace("_", " "), el("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "12px" } },
      lista.map((x) => el("article", { id: "var-" + x.id, class: "panel", style: { background: "var(--panel2)", outline: x.id === id ? "2px solid var(--acento)" : null } },
        el("div", { class: "encabezado" }, el("strong", {}, x.nombre), el("span", { class: "chip gris" }, (NIVELES[x.nivel] || x.nivel) + (x.revisado ? "" : " · borrador"))),
        el("p", { style: { margin: 0, fontSize: "13px" } }, x.que_es),
        el("p", { style: { margin: 0, fontSize: "12.5px", color: "var(--texto2)" } }, el("strong", {}, "Para qué: "), x.para_que_sirve),
        el("p", { style: { margin: 0, fontSize: "12.5px", color: "var(--texto2)" } }, el("strong", {}, "Cómo leerla: "), x.como_leer),
        el("p", { class: "nota", style: { margin: 0 } }, "Fórmula: " + x.formula),
        x.relacionadas ? el("p", { class: "nota", style: { margin: 0 } }, "Relacionadas: ", x.relacionadas.split(", ").map((r, i) => [i ? ", " : "", el("a", { href: "#/aprender/" + r, style: { color: "var(--acento)" } }, estado.variables[r]?.nombre || r)])) : null)))));
  }
  if (id) requestAnimationFrame(() => document.getElementById("var-" + id)?.scrollIntoView({ block: "center" }));
};

// Aprender: el método del puntaje de 1 a 10, con las métricas de cada factor (config/escala.yaml)
async function panelComoSeCalcula() {
  let esc;
  try { esc = await api("/api/escala_puntaje"); } catch (_) { return el("div"); }
  const nombreVar = (m) => el("a", { href: "#/aprender/" + m, style: { color: "var(--acento)" } }, estado.variables[m]?.nombre || m);
  const lista = (metricas) => metricas.map((m, i) => [i ? " · " : "", nombreVar(m.metrica), m.direccion > 0 ? " (más es mejor)" : " (menos es mejor)",
    m.respaldo ? [" — mientras falte, ", nombreVar(m.respaldo)] : ""]);
  const p = (...h) => el("p", { style: { margin: 0, fontSize: "13px", lineHeight: 1.55 } }, ...h);
  return panel("Cómo se calcula el puntaje de 1 a 10",
    p(el("strong", {}, "1. Valor de cada métrica. "), "Cada variable se calcula como dice su fórmula (toque su nombre abajo). Si la acción no tiene el dato, esa métrica no cuenta: nunca se rellena con 5."),
    p(el("strong", {}, "2. Grupo de comparación. "), `El sector de la Superfinanciera si reúne ${esc.minimo_pares} acciones del universo líquido del mes y al menos ${esc.minimo_pares_metrica} con esa métrica; si no, todo el universo líquido (en la Bolsa de Colombia casi siempre es el universo). Las métricas de banco se comparan con los bancos del CUIF (al menos ${esc.minimo_bancos ?? 5}).`),
    p(el("strong", {}, "3. z robusto. "), "z = dirección × (valor − mediana del grupo) / (1,4826 × desviación absoluta mediana del grupo). La dirección es +1 si más es mejor y −1 si menos es mejor. Con la mediana y la desviación absoluta mediana un valor extremo no mueve la referencia. ",
      `z se limita a ±${esc.z_max}.`),
    p(el("strong", {}, "4. Factores, ejes y global. "), "El z de un factor es el promedio de los z de sus métricas con dato. El global promedia los z de los cinco factores con dato",
      Object.values(esc.pesos).every((w) => w === 1) ? " (todos pesan igual)" : " según sus pesos", `, y necesita al menos ${esc.minimo_factores_global} factores; el eje fundamental usa `,
      esc.fundamental.map((f) => NOMBRE_FACTOR[f] || f).join(", "), " y el técnico ", esc.tecnico.map((f) => NOMBRE_FACTOR[f] || f).join(", "), " (vacío si la acción no es líquida)."),
    p(el("strong", {}, "5. Escala. "), `Puntaje = ${num(esc.centro, 1)} + ${num(esc.pendiente, 1)} × z, entre 1 y 10: ${num(esc.centro, 1)} es la mediana del grupo; 8 o más, fuerte; 6 a 7,9, bueno; 4 a 5,9, neutral; menos de 4, débil.`),
    el("table", {}, el("thead", {}, el("tr", {}, el("th", { class: "izq" }, "Factor"), el("th", { class: "izq" }, "Métricas"), el("th", { class: "izq" }, "En bancos"))),
      el("tbody", {}, Object.entries(esc.factores).map(([f, ms]) => el("tr", {}, el("td", { class: "izq" }, NOMBRE_FACTOR[f] || f),
        el("td", { class: "izq", style: { whiteSpace: "normal", minWidth: "260px" } }, lista(ms)),
        el("td", { class: "izq", style: { whiteSpace: "normal", minWidth: "220px" } }, esc.bancos[f] ? lista(esc.bancos[f]) : "las mismas"))))),
    el("p", { class: "desc" }, "En la ficha de cada acción, el botón «¿cómo?» muestra esta cuenta con los números de esa acción: su valor, la mediana y la desviación del grupo, el z y el puntaje."));
}

// ===== Valoración (bandas) =====
// Página #/valoracion[/<especie>] y panel "Valoración frente a su historia" de la Ficha: P/VL y P/U de
// cada acción frente a su media y sus desviaciones estándar en 1, 3, 5 o 10 años (src/invest/bandas.py).
const BANDAS_COLOR = { serie: "#E6EAF2", media: "#9AA4B8", uno: "#6E9BFF", dos: "#B48CFF", quiebre: "#F5B54A", zona: "#16264A" };
const BANDAS_VENTANA = { "1a": "1 año", "3a": "3 años", "5a": "5 años", "10a": "10 años" };
const BANDAS_QUIEBRE = { escision: "Escisión", reparto_acciones: "Reparto de acciones", split: "Split", salto_vpa: "Salto del valor por acción" };
const BANDAS_QUIEBRE_CORTO = { escision: "Escisión", reparto_acciones: "Reparto", split: "Split", salto_vpa: "Salto VPA" };
const bandasSel = { indicador: "p_vl", ventana: "5a" };  // lo último elegido (página y ficha)
const zBanda = (z) => z == null ? "—" : (z > 0 ? "+" : z < 0 ? "−" : "") + NF(2).format(Math.abs(z));
const varBanda = (indicador) => indicador === "p_u" ? "z_p_u" : "z_p_vl";
function chipZ(z) {
  if (z == null) return el("span", { class: "nota-puntaje b-nd" }, "N/D");
  // Colores neutros: azul = por debajo de su media histórica, ámbar = por encima (no son "bueno" o "malo")
  const fondo = z <= -1 ? "var(--acento-fondo)" : z >= 1 ? "var(--neutral-fondo)" : "var(--activo)";
  const color = z <= -1 ? "var(--acento-suave)" : z >= 1 ? "var(--neutral)" : "var(--texto2)";
  return el("span", { class: "nota-puntaje", style: { background: fondo, color, minWidth: "54px" } }, zBanda(z));
}
function gruposBandas(ventanas, alCambiar) {
  const gi = el("div", { class: "grupo", role: "group", "aria-label": "Indicador" });
  const gv = el("div", { class: "grupo", role: "group", "aria-label": "Ventana" });
  const pintar = () => {
    gi.replaceChildren(...[["p_vl", "P/VL"], ["p_u", "P/U"]].map(([k, t]) => el("button", { type: "button", "aria-pressed": String(bandasSel.indicador === k),
      onclick: () => { bandasSel.indicador = k; pintar(); alCambiar(); } }, t)));
    gv.replaceChildren(...ventanas.map((k) => el("button", { type: "button", "aria-pressed": String(bandasSel.ventana === k),
      onclick: () => { bandasSel.ventana = k; pintar(); alCambiar(); } }, k.toUpperCase())));
  };
  pintar();
  return el("div", { style: { display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" } }, gi, gv);
}

// Gráfica de bandas: serie diaria, media, ±1 y ±2 desviaciones (constantes en la ventana) con rótulos a la
// derecha, quiebres como líneas verticales y crosshair con tooltip
function graficoBandas(caja, d, op = {}) {
  caja.replaceChildren();
  const b = d.banda || {};
  const serie = d.serie || [];
  const validos = serie.filter((p) => p.valor != null && isFinite(p.valor));
  if (!validos.length) { caja.append(el("div", { class: "vacio" }, "Sin serie diaria en la ventana.")); return; }
  const W = Math.max(caja.clientWidth || 640, 320), H = op.alto || 300, m = { l: 52, r: 104, t: 16, b: 24 };
  const xs = serie.map((p) => p.fecha);
  const X = (i) => m.l + (xs.length < 2 ? 0 : i / (xs.length - 1)) * (W - m.l - m.r);
  const hayBandas = b.media != null && b.desviacion != null && b.desviacion > 0;
  const niveles = hayBandas ? [2, 1, 0, -1, -2].map((k) => ({ k, y: b.media + k * b.desviacion })) : [];
  const ys = [...validos.map((p) => p.valor), ...niveles.map((n) => n.y)];
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
  const Y = (y) => H - m.b - (y - y0) / (y1 - y0) * (H - m.t - m.b);
  const fy = op.fy || ((x) => num(x, 2));
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": op.titulo || "Bandas de valoración" });
  for (let i = 0; i <= 4; i++) {
    const v = y0 + (y1 - y0) * i / 4;
    s.append(sv("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: "#1A2540" }), sv("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fy(v)));
  }
  const paso = Math.max(1, Math.ceil(xs.length / 7));
  let anterior = null;
  xs.forEach((x, i) => {
    if (i % paso !== 0) return;
    const rotulo = fechaCorta(x);
    if (rotulo === anterior) return;
    anterior = rotulo;
    s.append(sv("text", { x: X(i), y: H - 6, "text-anchor": "middle" }, rotulo));
  });
  if (hayBandas) {
    // Zona entre −1 y +1 desviaciones
    s.append(sv("rect", { x: m.l, width: W - m.l - m.r, y: Y(b.media + b.desviacion), height: Math.max(0, Y(b.media - b.desviacion) - Y(b.media + b.desviacion)), fill: BANDAS_COLOR.zona, opacity: 0.55 }));
    const rotulos = [];
    for (const n of niveles) {
      const color = n.k === 0 ? BANDAS_COLOR.media : Math.abs(n.k) === 1 ? BANDAS_COLOR.uno : BANDAS_COLOR.dos;
      s.append(sv("line", { x1: m.l, x2: W - m.r, y1: Y(n.y), y2: Y(n.y), stroke: color, "stroke-width": n.k === 0 ? 1.5 : 1.2, "stroke-dasharray": n.k === 0 ? null : (Math.abs(n.k) === 1 ? "6 4" : "2 4") }));
      rotulos.push({ y: Y(n.y), color, texto: (n.k === 0 ? "Media " : (n.k > 0 ? "+" : "−") + Math.abs(n.k) + " DE ") + fy(n.y) });
    }
    // Rótulos a la derecha sin encimarse (al menos 12 px entre uno y otro)
    for (let i = 1; i < rotulos.length; i++) if (rotulos[i].y - rotulos[i - 1].y < 12) rotulos[i].y = rotulos[i - 1].y + 12;
    const exceso = rotulos.length ? rotulos[rotulos.length - 1].y - (H - m.b + 4) : 0;
    if (exceso > 0) rotulos.forEach((r) => { r.y -= exceso; });
    for (const r of rotulos) s.append(sv("text", { x: W - m.r + 6, y: r.y + 4, style: `fill:${r.color}` }, r.texto));
  }
  // Quiebres: en la primera sesión de la serie desde la fecha del evento
  for (const q of d.quiebres || []) {
    const i = xs.findIndex((x) => x >= q.fecha);
    if (i < 0) continue;
    s.append(sv("line", { x1: X(i), x2: X(i), y1: m.t, y2: H - m.b, stroke: BANDAS_COLOR.quiebre, "stroke-dasharray": "3 3", "stroke-width": 1.25 }),
      sv("text", { x: Math.min(X(i) + 4, W - m.r - 60), y: m.t - 4 + 10, style: `fill:${BANDAS_COLOR.quiebre}` }, BANDAS_QUIEBRE[q.tipo] || q.tipo));
  }
  let dPath = "", abierto = false;
  serie.forEach((p, i) => {
    if (p.valor == null || !isFinite(p.valor)) { abierto = false; return; }
    dPath += (abierto ? "L" : "M") + X(i).toFixed(1) + "," + Y(p.valor).toFixed(1); abierto = true;
  });
  s.append(sv("path", { d: dPath, fill: "none", stroke: BANDAS_COLOR.serie, "stroke-width": 1.75, "stroke-linejoin": "round" }));
  const ult = serie.length - 1 - [...serie].reverse().findIndex((p) => p.valor != null && isFinite(p.valor));
  s.append(sv("circle", { cx: X(ult), cy: Y(serie[ult].valor), r: 3.5, fill: BANDAS_COLOR.serie, stroke: "#0B1220", "stroke-width": 1.5 }));
  const cruz = sv("line", { y1: m.t, y2: H - m.b, stroke: "#5B6B8C", visibility: "hidden" });
  const punto = sv("circle", { r: 4, fill: BANDAS_COLOR.serie, stroke: "#0B1220", "stroke-width": 1.5, visibility: "hidden" });
  s.append(cruz, punto);
  const zona = sv("rect", { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: "transparent" });
  const nombre = d.nombre_indicador || "Valor";
  zona.addEventListener("pointermove", (ev) => {
    const r = s.getBoundingClientRect();
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((ev.clientX - r.left - m.l) / (W - m.l - m.r) * (xs.length - 1))));
    const p = serie[i];
    cruz.setAttribute("x1", X(i)); cruz.setAttribute("x2", X(i)); cruz.setAttribute("visibility", "visible");
    if (p.valor != null && isFinite(p.valor)) { punto.setAttribute("cx", X(i)); punto.setAttribute("cy", Y(p.valor)); punto.setAttribute("visibility", "visible"); }
    else punto.setAttribute("visibility", "hidden");
    const filas = [[nombre, p.valor == null ? "—" : fy(p.valor)]];
    if (hayBandas && p.valor != null) filas.push(["Frente a la media", zBanda((p.valor - b.media) / b.desviacion) + " DE"], ["Media de la ventana", fy(b.media)]);
    const q = (d.quiebres || []).find((x) => x.fecha === p.fecha);
    if (q) filas.push(["Quiebre", BANDAS_QUIEBRE[q.tipo] || q.tipo]);
    mostrarTip(ev, fecha(p.fecha), filas);
  });
  zona.addEventListener("pointerleave", () => { cruz.setAttribute("visibility", "hidden"); punto.setAttribute("visibility", "hidden"); ocultarTip(); });
  s.append(zona);
  caja.append(s);
}

// Contenido del panel de bandas de una especie (página Valoración y Ficha)
function contenidoBandas(caja, d) {
  const nombreV = BANDAS_VENTANA[d.ventana] || d.ventana;
  if (!d.tiene) {
    const otras = (d.resumen || []).filter((r) => r.indicador === d.indicador);
    caja.replaceChildren(el("div", { class: "vacio" }, `Sin bandas de ${d.nombre_indicador} a ${nombreV}: hace falta historia con negocios y cifras por acción publicadas` +
      (otras.length ? ` (hay para ${otras.map((r) => r.ventana.toUpperCase()).join(", ")}).` : ".")));
    return;
  }
  const b = d.banda;
  const cajaG = el("div");
  const varId = varBanda(d.indicador);
  caja.replaceChildren(...[  // replaceChildren escribiría "null" con un hijo nulo: se filtran
    el("section", { class: "indicadores", "aria-label": "Bandas de valoración" },
      kpi(d.nombre_indicador + " actual", num(b.actual, 2), "al " + fecha(b.fecha_actual), "", d.indicador),
      kpi("Media " + nombreV, num(b.media, 2), "desviación " + num(b.desviacion, 2), "", "bandas_valoracion"),
      kpi("z", zBanda(b.z), b.z == null ? "sin z: poca cobertura" : (b.z < 0 ? "por debajo de su media" : "por encima de su media"), "", varId),
      kpi("Percentil en la ventana", b.percentil == null ? "—" : pct(b.percentil, 0), "mín. " + num(b.minimo, 2) + " · máx. " + num(b.maximo, 2)),
      kpi("Cobertura", pct(b.cobertura, 0), `${num(b.n_obs, 0)} de ${num(b.sesiones, 0)} sesiones`)),
    cajaG,
    leyenda([[BANDAS_COLOR.serie, d.nombre_indicador + " diario", "linea"], [BANDAS_COLOR.media, "Media", "linea"], [BANDAS_COLOR.uno, "±1 DE", "linea"],
      [BANDAS_COLOR.dos, "±2 DE", "linea"], [BANDAS_COLOR.quiebre, "Quiebre (escisión, split, salto del valor por acción)", "linea"]]),
    b.aviso ? el("div", { class: "aviso" }, b.aviso.charAt(0).toUpperCase() + b.aviso.slice(1) + ".") : null,
    el("p", { class: "desc" }, `Ventana del ${fecha(b.fecha_desde)} al ${fecha(b.fecha)}${b.recortada ? " (recortada al último quiebre)" : ""}. ` +
      "Cada día usa el valor patrimonial y la utilidad por acción que ya se conocían ese día. z = (actual − media) / desviación estándar (DE). " +
      "Es descriptivo: dice si la acción está por encima o por debajo de su media histórica, no si conviene tenerla.")].filter(Boolean));
  requestAnimationFrame(() => graficoBandas(cajaG, d, { alto: 300, titulo: `${d.nombre_indicador} con su media y bandas de ${nombreV}` }));
}

paginas.valoracion = async (v, pedida) => {
  let sector = "", soloUniverso = true, elegida = pedida || null, turno = 0;
  let d = await api(`/api/valoracion/bandas?indicador=${bandasSel.indicador}&ventana=${bandasSel.ventana}`);
  const sub = el("div", { class: "sub" });
  v.append(el("div", { class: "encabezado" }, el("div", {}, el("h1", {}, "Valoración frente a su historia"), sub)));
  const selSector = el("select", { "aria-label": "Sector", style: { height: "32px", background: "var(--fondo)", border: "1px solid var(--borde-boton)", borderRadius: "6px" }, onchange: (e) => { sector = e.target.value; pintar(); } });
  const chkU = el("input", { type: "checkbox", checked: true, onchange: (e) => { soloUniverso = e.target.checked; pintar(); } });
  const exportar = el("button", { type: "button", class: "boton" }, "Exportar CSV");
  const tituloGrafica = el("h2", {}, "Bandas");
  const cajaPanel = el("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } });
  const panelGrafica = el("section", { class: "panel" }, el("div", { class: "encabezado" }, tituloGrafica, el("a", { href: "#/ficha", style: { color: "var(--acento)", fontWeight: 600, fontSize: "13px" } }, "Abrir su ficha →")), cajaPanel);
  const cajaTabla = el("div");
  const descTabla = el("p", { class: "desc" });
  const recargar = async () => {
    d = await api(`/api/valoracion/bandas?indicador=${bandasSel.indicador}&ventana=${bandasSel.ventana}`);
    pintar();
  };
  const grupos = gruposBandas(d.ventanas || ["1a", "3a", "5a", "10a"], () => { recargar().catch((e) => cajaTabla.replaceChildren(el("p", { class: "mensaje error" }, String(e.message || e)))); });
  const cols = () => {
    const ind = d.indicadores.find((x) => x.id === d.indicador)?.nombre || d.indicador;
    return [
      { k: "nemotecnico", t: "Acción", izq: true, f: (r) => el("a", { href: "#/ficha/" + r.especie, style: { fontWeight: 600 }, onclick: (e) => e.stopPropagation() }, r.nemotecnico || r.nombre_corto || r.especie), v: (r) => r.nemotecnico || r.especie },
      { k: "nombre_corto", t: "Nombre", izq: true, f: (r) => (r.nombre_corto || r.nombre_sfc || "—").slice(0, 26), v: (r) => r.nombre_corto || r.nombre_sfc || "" },
      { k: "sector", t: "Sector", izq: true, f: (r) => (r.sector || r.sector_sfc || "—").slice(0, 24), v: (r) => r.sector || r.sector_sfc || "" },
      { k: "actual", t: ind + " actual", f: (r) => num(r.actual, 2), info: d.indicador },
      { k: "media", t: "Media", f: (r) => num(r.media, 2), info: "bandas_valoracion" },
      { k: "desviacion", t: "Desv.", f: (r) => num(r.desviacion, 2) },
      { k: "z", t: "z", f: (r) => chipZ(r.z), info: varBanda(d.indicador) },
      { k: "percentil", t: "Percentil", f: (r) => r.percentil == null ? "—" : pct(r.percentil, 0) },
      { k: "cobertura", t: "Cobertura", f: (r) => pct(r.cobertura, 0) },
      { k: "fecha_desde", t: "Desde", f: (r) => fecha(r.fecha_desde) },
      { k: "quiebre", t: "Quiebre", izq: true, f: (r) => r.quiebre ? el("span", { class: "aviso", title: r.aviso || "" }, (BANDAS_QUIEBRE_CORTO[r.tipo_quiebre] || r.tipo_quiebre) + " " + fechaCorta(r.quiebre)) : "—", v: (r) => r.quiebre || "" },
    ];
  };
  const abrir = async (especie, desplazar) => {
    elegida = especie;
    const mio = ++turno;  // si se hace clic en otra fila antes de que llegue esta, manda la última
    const fila = d.filas.find((r) => r.especie === especie);
    tituloGrafica.replaceChildren(`${fila?.nemotecnico || fila?.nombre_corto || especie} · ${d.indicadores.find((x) => x.id === d.indicador)?.nombre || d.indicador} · ${BANDAS_VENTANA[d.ventana] || d.ventana}`, info("bandas_valoracion"));
    panelGrafica.querySelector("a").setAttribute("href", "#/ficha/" + encodeURIComponent(especie));
    cajaPanel.replaceChildren(cargando());
    const datos = await api(`/api/ficha/${encodeURIComponent(especie)}/bandas?indicador=${d.indicador}&ventana=${d.ventana}`);
    if (mio !== turno) return;
    contenidoBandas(cajaPanel, datos);
    if (desplazar) panelGrafica.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const pintar = () => {
    const sectores = [...new Set(d.filas.map((r) => r.sector || r.sector_sfc).filter(Boolean))].sort();
    if (sector && !sectores.includes(sector)) sector = "";
    selSector.replaceChildren(el("option", { value: "" }, "Todos los sectores"), ...sectores.map((x) => el("option", { value: x }, x)));
    selSector.value = sector;
    let filas = d.filas;
    if (sector) filas = filas.filter((r) => (r.sector || r.sector_sfc) === sector);
    if (soloUniverso) filas = filas.filter((r) => r.en_universo);
    const conZ = filas.filter((r) => r.z != null).length;
    sub.textContent = d.fecha ? `Bandas al ${fecha(d.fecha)} · ${filas.length} acciones, ${conZ} con z (cobertura de ${pct(d.cobertura_minima, 0)} o más)` +
      (d.recortar_al_quiebre ? " · ventanas recortadas al último quiebre" : "") : "Todavía no hay bandas: corra invest modelo.";
    descTabla.textContent = "z = (actual − media) / desviación estándar del indicador diario en la ventana; percentil = parte de los días de la ventana con un valor menor. " +
      "Clic en una fila para ver su gráfica. Es descriptivo, no es una recomendación; que un z bajo anticipe retornos no está validado.";
    const c = cols();
    cajaTabla.replaceChildren(filas.length ? tabla(c, filas, { orden: "z", asc: true, clic: (r) => { abrir(r.especie, true).catch(() => {}); } })
      : el("div", { class: "vacio" }, d.filas.length ? "Ninguna acción cumple los filtros." : "Sin bandas para este indicador y ventana."));
    exportar.onclick = () => csv(`bandas_${d.indicador}_${d.ventana}_${d.fecha || "sin_fecha"}.csv`, [
      { k: "especie", t: "especie" }, ...c.map((x) => ({ ...x, v: x.v || ((r) => r[x.k]) })),
      { k: "n_obs", t: "n_obs" }, { k: "sesiones", t: "sesiones" }, { k: "aviso", t: "aviso" }], filas);
    const pedidaFila = elegida && d.filas.find((r) => r.especie === elegida || (r.nemotecnico || "").toUpperCase() === elegida.toUpperCase());
    // Por omisión, la de z más bajo sin quiebre en la ventana
    const objetivo = pedidaFila ? pedidaFila.especie
      : (filas.find((r) => r.z != null && !r.quiebre) || filas.find((r) => r.z != null) || filas[0])?.especie;
    if (objetivo) { panelGrafica.hidden = false; abrir(objetivo, false).catch(() => {}); }
    else panelGrafica.hidden = true;
  };
  v.append(el("section", { class: "panel" },
    el("div", { class: "encabezado" }, el("div", { style: { display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap" } }, grupos, selSector,
      el("label", { style: { fontSize: "12px", color: "var(--tenue)", display: "flex", gap: "6px", alignItems: "center" } }, chkU, "Solo universo líquido")), exportar)),
  panelGrafica, el("section", { class: "panel" }, el("h2", {}, "Todas las acciones", info(varBanda(bandasSel.indicador))), descTabla, cajaTabla));
  pintar();
};

// Panel de la Ficha
function panelBandasFicha(caja, especie) {
  const cuerpo = el("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } }, cargando());
  const resumen = el("div", { class: "nota" });
  const cargar = async () => {
    const d = await api(`/api/ficha/${encodeURIComponent(especie)}/bandas?indicador=${bandasSel.indicador}&ventana=${bandasSel.ventana}`);
    const deEste = (d.resumen || []).filter((r) => r.indicador === d.indicador);
    resumen.textContent = deEste.length ? "z por ventana: " + deEste.map((r) => `${r.ventana.toUpperCase()} ${zBanda(r.z)}`).join(" · ") : "";
    contenidoBandas(cuerpo, d);
    return d;
  };
  caja.replaceChildren(el("section", { class: "panel" },
    el("div", { class: "encabezado" }, el("h2", {}, "Valoración frente a su historia", info("bandas_valoracion")),
      gruposBandas(["1a", "3a", "5a", "10a"], () => { cargar().catch(() => caja.remove()); })),
    el("div", { class: "encabezado" }, resumen, el("a", { href: "#/valoracion/" + encodeURIComponent(especie), style: { color: "var(--acento)", fontWeight: 600, fontSize: "13px" } }, "Comparar con las demás acciones →")),
    cuerpo));
  cargar().catch(() => caja.remove());
}
// ===== fin Valoración (bandas) =====

// ===== Graficador =====
// Página #/graficador?series=ECOPETROL,ISA,universo_igual&metrica=retorno_total&periodo=1a[&log=1]
// Varias acciones (y los índices) en una sola gráfica, un solo eje. El color sigue a la acción: la
// posición en `series` es su ranura de color; al quitar una queda un hueco (",,") y las demás no cambian.
// Paleta categórica en orden fijo, validada para fondo oscuro (#111A2C) con validate_palette.js de la
// skill de visualización: luminosidad, croma, separación con daltonismo (adyacentes ΔE ≥ 8) y contraste ≥ 3:1.
const GRAF_COLORES = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#0ca30c"];
// Los índices van en tinta neutra y se distinguen por el trazo: no gastan ranuras de color
const GRAF_ESTILO_INDICE = { universo_igual: { color: "#E6EAF2", guiones: null }, universo_cap: { color: "#9AA4B8", guiones: "7 4" },
  colcap: { color: "#C3CAD8", guiones: "2 3" } };
const GRAF_PERIODOS = ["1s", "1m", "3m", "6m", "ytd", "1a", "3a", "5a", "10a", "max"].map((id) => [id, PERIODOS[id][0]]);
const GRAF_MAX = 6;

function grafBuscarActivo(texto) {
  const t = (texto || "").trim().toLowerCase();
  if (!t) return null;
  const A = estado.activos;
  return A.find((x) => x.especie === t) || A.find((x) => t.startsWith(x.especie + " "))
    || A.find((x) => (x.nemotecnico || "").toLowerCase() === t) || A.find((x) => (x.nombre_corto || "").toLowerCase() === t)
    || A.find((x) => `${x.nemotecnico || ""} ${x.nombre_corto || ""} ${x.nombre || ""}`.toLowerCase().includes(t)) || null;
}
const grafToken = (a) => a.nemotecnico || a.especie;
function grafHref(st) {
  const ranuras = [...st.ranuras];
  while (ranuras.length && !ranuras[ranuras.length - 1]) ranuras.pop();
  const tokens = [...ranuras.map((a) => a ? grafToken(a) : ""), ...st.indices];
  return "#/graficador?series=" + tokens.map(encodeURIComponent).join(",") + "&metrica=" + st.metrica + "&periodo=" + st.periodo + (st.log ? "&log=1" : "");
}
function grafLeerUrl(indicesValidos) {
  const p = new URLSearchParams(location.hash.split("?")[1] || "");
  const st = { ranuras: [], indices: [], metrica: p.get("metrica") || "retorno_total", periodo: p.get("periodo") || "1a", log: p.get("log") === "1", avisos: [] };
  for (const crudo of (p.get("series") || "").split(",")) {
    const t = crudo.trim();
    if (indicesValidos.includes(t.toLowerCase())) { if (!st.indices.includes(t.toLowerCase())) st.indices.push(t.toLowerCase()); continue; }
    if (!t) { st.ranuras.push(null); continue; }
    const a = grafBuscarActivo(t);
    if (!a) { st.avisos.push(`No se encontró «${t}».`); st.ranuras.push(null); continue; }
    if (st.ranuras.some((x) => x && x.especie === a.especie)) continue;
    if (st.ranuras.filter(Boolean).length >= GRAF_MAX) { st.avisos.push(`Máximo ${GRAF_MAX} acciones: se dejó por fuera «${t}».`); continue; }
    // Solo hay seis colores: pasada la sexta posición, la acción ocupa el primer hueco
    if (st.ranuras.length >= GRAF_MAX) st.ranuras[st.ranuras.indexOf(null)] = a; else st.ranuras.push(a);
  }
  while (st.ranuras.length && !st.ranuras[st.ranuras.length - 1]) st.ranuras.pop();
  return st;
}

// Enlace de la ficha: la especie y sus pares del sector (primero los líquidos), hasta 6
function grafEnlaceFicha(especie, pares) {
  const otros = (pares || []).filter((p) => p.especie !== especie);
  const orden = [...otros.filter((p) => p.en_universo), ...otros.filter((p) => !p.en_universo)];
  const tokens = [especie, ...orden.map((p) => p.especie)].slice(0, GRAF_MAX)
    .map((e) => { const a = estado.activos.find((x) => x.especie === e); return a ? grafToken(a) : e; });
  return el("a", { class: "boton", href: "#/graficador?series=" + tokens.map(encodeURIComponent).join(",") + "&metrica=retorno_total&periodo=1a",
    style: { display: "inline-flex", alignItems: "center" } }, "Comparar en el graficador");
}

// Formato del eje y del tooltip según la unidad de la métrica
function grafFormato(unidad, paso) {
  // Decimales que pide el paso de las marcas (2,5 → 1; 0,25 → 2; 20 → 0)
  const dec = (escala) => { if (paso == null) return null; const t = String(+(paso * escala).toPrecision(6)); return Math.min(3, t.includes(".") ? t.split(".")[1].length : 0); };
  switch (unidad) {
    case "indice": return { eje: (v) => num(v, dec(1) ?? 0), tip: (v) => num(v, 1) };
    case "veces": return { eje: (v) => veces(v, dec(1) ?? 1), tip: (v) => veces(v, 2) };
    case "porcentaje": return { eje: (v) => pct(v, dec(100) ?? 0), tip: (v) => pct(v, 1) };
    case "puntaje": return { eje: (v) => num(v, dec(1) ?? 1), tip: (v) => num(v, 1) };
    default: return { eje: (v) => num(v, 2), tip: (v) => num(v, 2) };
  }
}
function grafVariacion(r, m) {
  if (r.variacion == null) return "—";
  const signo = r.variacion > 0 ? "+" : "";
  if (m.variacion === "relativa") return signo + pct(r.variacion);
  if (m.unidad === "porcentaje") return signo + num(r.variacion * 100, 1) + " pp";
  return signo + num(r.variacion, 1);
}
function grafTicks(y0, y1, n = 5) {
  const crudo = (y1 - y0) / n, p = Math.pow(10, Math.floor(Math.log10(crudo)));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= crudo) || 10 * p;
  const t = [];
  for (let v = Math.ceil(y0 / paso - 1e-9) * paso; v <= y1 + paso * 1e-9; v += paso) t.push(+v.toPrecision(12));
  return { t, paso };
}
function grafTicksLog(y0, y1, Y) {
  const cand = [];
  for (let e = Math.floor(Math.log10(y0)); e <= Math.ceil(Math.log10(y1)); e++) for (const k of [1, 1.5, 2, 3, 5, 7]) cand.push(+(k * 10 ** e).toPrecision(6));
  const t = []; let ultimo = null;
  for (const v of cand.filter((v) => v >= y0 && v <= y1)) { if (ultimo == null || Math.abs(Y(v) - Y(ultimo)) >= 28) { t.push(v); ultimo = v; } }
  return { t, paso: null };
}
// Eje de fechas: inicios de mes (o de año) que quepan, sin rótulos repetidos (misma regla que lineas())
function grafTicksFecha(xs, X, ancho) {
  const max = Math.max(2, Math.floor(ancho / 80));
  // Periodos cortos (hasta 4 meses): un rótulo por día cada tantas sesiones
  if (xs.length > 1 && diasEntre(xs[0], xs[xs.length - 1]) <= 125) {
    const cada = Math.max(1, Math.ceil(xs.length / max));
    const marcas = []; let xAnterior = -Infinity;
    xs.forEach((x, i) => { if (i % cada === 0 && X(i) - xAnterior >= 56) { marcas.push({ i, rotulo: fechaDia(x) }); xAnterior = X(i); } });
    return marcas;
  }
  const meses = []; let previo = null;
  xs.forEach((x, i) => { const k = x.slice(0, 7); if (k !== previo) { meses.push({ i, x, a: +x.slice(0, 4), m: +x.slice(5, 7) }); previo = k; } });
  const paso = [1, 2, 3, 6, 12, 24, 60, 120].find((p) => meses.length / p <= max) || 120;
  const marcas = []; let rotuloAnterior = null, xAnterior = -Infinity;
  for (const c of meses) {
    if ((c.a * 12 + c.m - 1) % paso !== 0) continue;
    const rotulo = paso >= 12 ? String(c.a) : fechaCorta(c.x);
    if (rotulo === rotuloAnterior || X(c.i) - xAnterior < 56) continue;  // dos marcas en el mismo mes repetían el rótulo
    rotuloAnterior = rotulo; xAnterior = X(c.i);
    marcas.push({ i: c.i, rotulo });
  }
  return marcas;
}
// Escala logarítmica: solo para series positivas que se comparan en proporción (base 100 y múltiplos)
const grafLogPermitido = (m) => m.base100 || m.unidad === "veces";
function grafMuestra(color, guiones) {
  const s = sv("svg", { width: 18, height: 8, viewBox: "0 0 18 8", "aria-hidden": "true" });
  s.append(sv("line", { x1: 1, x2: 17, y1: 4, y2: 4, stroke: color, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-dasharray": guiones }));
  return s;
}
function grafTip(cx, cy, titulo, filas) {
  // Valor primero (fuerte) y nombre después (tenue), con la muestra de la línea de cada serie
  tip.replaceChildren(el("b", {}, titulo), ...filas.map((f) => el("div", { class: "graf-fila" }, grafMuestra(f.color, f.guiones), el("strong", { class: f.v == null ? "graf-sin" : null }, f.valor), el("span", {}, f.nombre))));
  tip.style.display = "block";
  tip.style.left = Math.max(8, Math.min(cx + 14, innerWidth - tip.offsetWidth - 8)) + "px";
  tip.style.top = Math.max(8, Math.min(cy + 14, innerHeight - tip.offsetHeight - 8)) + "px";
}

// Gráfica multi-línea: un solo eje y, escala lineal o logarítmica, crosshair con tooltip de todas las series
function grafDibujar(caja, d, estilo, op) {
  caja.replaceChildren();
  const series = d.series.filter((s) => (d.valores[s.id] || []).some((v) => v != null));
  const xs = d.fechas;
  if (!series.length || !xs.length) { caja.append(el("div", { class: "vacio" }, "Sin datos para esta métrica y periodo.")); return; }
  const m = d.metrica;
  const conRotulos = series.length <= 4;
  const W = Math.max(caja.clientWidth || 600, 320), H = op.alto || 360;
  const mg = { l: 60, r: conRotulos ? 118 : 18, t: 24, b: 26 };
  const pw = W - mg.l - mg.r, ph = H - mg.t - mg.b;
  const todos = series.flatMap((s) => d.valores[s.id].filter((v) => v != null));
  const log = op.log && grafLogPermitido(m) && Math.min(...todos) > 0;
  let y0 = Math.min(...todos), y1 = Math.max(...todos);
  if (m.base100 && d.fecha_base) { y0 = Math.min(y0, 100); y1 = Math.max(y1, 100); }
  let Y, ticks;
  if (log) {
    y0 /= 1.04; y1 *= 1.04;
    Y = (v) => mg.t + ph - (Math.log(v) - Math.log(y0)) / (Math.log(y1) - Math.log(y0)) * ph;
    ticks = grafTicksLog(y0, y1, Y);
  } else {
    if (y0 === y1) { y0 -= Math.abs(y0) * 0.1 || 1; y1 += Math.abs(y1) * 0.1 || 1; }
    const pad = (y1 - y0) * 0.06; y0 -= pad; y1 += pad;
    if (m.unidad !== "indice" && y0 < 0 && Math.min(...todos) >= 0) y0 = 0;  // múltiplos y porcentajes no bajan de 0
    Y = (v) => mg.t + ph - (v - y0) / (y1 - y0) * ph;
    ticks = grafTicks(y0, y1);
  }
  const X = (i) => mg.l + (xs.length < 2 ? pw / 2 : i / (xs.length - 1) * pw);
  const fmt = grafFormato(m.unidad, ticks.paso);
  if (log) fmt.eje = m.unidad === "veces" ? (v) => veces(v, v >= 10 || Number.isInteger(v) ? 0 : 1) : (v) => num(v, v >= 10 ? 0 : 1);
  const s = sv("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: 0,
    "aria-label": `${m.nombre}: ${series.map((x) => x.nombre).join(", ")}. Use las flechas para recorrer las fechas.` });
  for (const v of ticks.t) {
    s.append(sv("line", { x1: mg.l, x2: mg.l + pw, y1: Y(v), y2: Y(v), stroke: "#1A2540" }),
      sv("text", { x: mg.l - 8, y: Y(v) + 4, "text-anchor": "end" }, fmt.eje(v)));
  }
  if (m.base100 && d.fecha_base) s.append(sv("line", { x1: mg.l, x2: mg.l + pw, y1: Y(100), y2: Y(100), stroke: "#2A3A5C" }));
  for (const t of grafTicksFecha(xs, X, pw)) s.append(sv("text", { x: X(t.i), y: H - 7, "text-anchor": "middle" }, t.rotulo));
  const iBase = d.fecha_base ? xs.indexOf(d.fecha_base) : -1;
  if (iBase > 0) {
    const xb = X(iBase);
    s.append(sv("line", { x1: xb, x2: xb, y1: mg.t - 4, y2: mg.t + ph, stroke: "#2A3A5C" }),
      sv("text", { x: Math.min(xb, mg.l + pw), y: mg.t - 9, "text-anchor": xb > mg.l + pw - 120 ? "end" : "middle" }, "base 100 · " + fecha(d.fecha_base)));
  }
  // Cada serie une sus propios datos (una fecha sin dato no se rellena: el tooltip dice "sin dato"); si entre
  // dos datos pasa mucho tiempo (más de 45 días en series diarias, 100 en mensuales) la línea se corta
  const dia = (x) => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10)) / 864e5;
  const hueco = m.frecuencia === "mensual" ? 100 : 45;
  for (const se of series) {
    const e = estilo(se);
    const tramos = []; let previo = null;
    d.valores[se.id].forEach((v, i) => {
      if (v == null) return;
      if (previo == null || dia(xs[i]) - dia(xs[previo]) > hueco) tramos.push([]);
      tramos[tramos.length - 1].push([X(i).toFixed(1), Y(v).toFixed(1)]);
      previo = i;
    });
    const dd = tramos.map((t) => t.map(([x, y], k) => (k ? "L" : "M") + x + "," + y).join("")).join("");
    // Un dato aislado (sin vecino cercano) se ve como punto
    for (const t of tramos) if (t.length === 1) s.append(sv("circle", { cx: t[0][0], cy: t[0][1], r: 2.5, fill: e.color }));
    s.append(sv("path", { d: dd, fill: "none", stroke: e.color, "stroke-width": 2, "stroke-dasharray": e.guiones, "stroke-linejoin": "round", "stroke-linecap": "round" }));
  }
  if (conRotulos) {
    // Rótulo al final de cada línea, separados al menos 14 px y dentro del área
    const fin = series.map((se) => { const vals = d.valores[se.id]; let i = vals.length - 1; while (vals[i] == null) i--; return { se, i, y: Y(vals[i]), ty: Y(vals[i]) }; })
      .sort((a, b) => a.y - b.y);
    for (let k = 1; k < fin.length; k++) fin[k].ty = Math.max(fin[k].ty, fin[k - 1].ty + 14);
    const limite = mg.t + ph;
    for (let k = fin.length - 1; k >= 0; k--) fin[k].ty = Math.min(fin[k].ty, k === fin.length - 1 ? limite : fin[k + 1].ty - 14);
    for (const f of fin) {
      const e = estilo(f.se), xf = X(f.i);
      s.append(sv("circle", { cx: xf, cy: f.y, r: 3.5, fill: e.color, stroke: "#111A2C", "stroke-width": 2 }));
      // Al final de la línea va el nemotécnico (distingue la ordinaria de la preferencial); el nombre, en la leyenda
      const corto = f.se.nemotecnico || f.se.nombre;
      const nombre = corto.length > 16 ? corto.slice(0, 15) + "…" : corto;
      s.append(sv("text", { x: mg.l + pw + 8, y: f.ty + 4, class: "et2" }, nombre));
    }
  }
  const cruz = sv("line", { y1: mg.t, y2: mg.t + ph, stroke: "#5B6B8C", visibility: "hidden" });
  s.append(cruz);
  const puntos = series.map((se) => { const c = sv("circle", { r: 4, fill: estilo(se).color, stroke: "#111A2C", "stroke-width": 2, visibility: "hidden" }); s.append(c); return c; });
  let actual = null;
  const marcar = (i, cx, cy) => {
    actual = i;
    const x = X(i);
    cruz.setAttribute("x1", x); cruz.setAttribute("x2", x); cruz.setAttribute("visibility", "visible");
    const filas = series.map((se, k) => {
      const v = d.valores[se.id][i];
      if (v == null) puntos[k].setAttribute("visibility", "hidden");
      else { puntos[k].setAttribute("cx", x); puntos[k].setAttribute("cy", Y(v)); puntos[k].setAttribute("visibility", "visible"); }
      return { v, nombre: se.nombre, valor: v == null ? "sin dato" : fmt.tip(v), ...estilo(se) };
    }).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    grafTip(cx, cy, fecha(xs[i]), filas);
  };
  const soltar = () => { actual = null; cruz.setAttribute("visibility", "hidden"); puntos.forEach((p) => p.setAttribute("visibility", "hidden")); ocultarTip(); };
  const zona = sv("rect", { x: mg.l, y: mg.t, width: pw, height: ph, fill: "transparent" });
  zona.addEventListener("pointermove", (ev) => {
    const r = s.getBoundingClientRect();
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((ev.clientX - r.left - mg.l) / pw * (xs.length - 1))));
    marcar(i, ev.clientX, ev.clientY);
  });
  zona.addEventListener("pointerleave", soltar);
  s.addEventListener("keydown", (ev) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
    ev.preventDefault();
    const n = xs.length - 1, salto = ev.shiftKey ? 20 : 1;
    const i = ev.key === "Home" ? 0 : ev.key === "End" ? n : Math.max(0, Math.min(n, (actual ?? n) + (ev.key === "ArrowLeft" ? -salto : salto)));
    const r = s.getBoundingClientRect();
    marcar(i, r.left + X(i), r.top + mg.t + 10);
  });
  s.addEventListener("blur", soltar);
  s.append(zona);
  caja.append(s);
}

paginas.graficador = async (v) => {
  const opciones = await api("/api/graficador/opciones");
  const idsIndices = opciones.indices.map((i) => i.id);
  const st = grafLeerUrl(idsIndices);
  if (!opciones.metricas.some((m) => m.id === st.metrica)) { st.avisos.push(`Métrica desconocida «${st.metrica}»: se muestra el retorno total.`); st.metrica = "retorno_total"; }
  if (!opciones.periodos.includes(st.periodo)) st.periodo = "1a";
  const metricaDe = (id) => opciones.metricas.find((m) => m.id === id);
  const estilo = (se) => se.tipo === "indice" ? (GRAF_ESTILO_INDICE[se.id] || { color: "#9AA4B8", guiones: null })
    : { color: GRAF_COLORES[st.ranuras.findIndex((a) => a && a.especie === se.id)] || "#9AA4B8", guiones: null };

  v.append(el("div", { class: "encabezado" }, el("div", {}, el("h1", {}, "Graficador"),
    el("div", { class: "sub" }, `Compare hasta ${GRAF_MAX} acciones y los índices en una misma gráfica · datos al ${fecha(estado.info?.ultimo_precio)} · educativo: trayectorias pasadas, no recomendaciones`))));

  // Controles: una fila de selección y una de métrica, periodo e índices
  const mensaje = el("span", { class: "nota", role: "status" });
  const entrada = el("input", { type: "search", list: listaActivos, placeholder: "Agregar: nemotécnico o nombre", autocomplete: "off", "aria-label": "Agregar acción" });
  const chips = el("div", { class: "graf-chips" });
  const selMetrica = el("select", { class: "graf-select", "aria-label": "Métrica" }, opciones.metricas.map((m) => el("option", { value: m.id }, m.nombre)));
  const periodos = el("div", { class: "grupo", role: "group", "aria-label": "Periodo" });
  const indices = el("div", { class: "grupo", role: "group", "aria-label": "Índices" });
  const chkLog = el("input", { type: "checkbox", id: "graf-log" });
  const etiquetaLog = el("label", { for: "graf-log", class: "graf-check" }, chkLog, "Escala logarítmica");
  const agregar = () => {
    const a = grafBuscarActivo(entrada.value);
    if (!entrada.value.trim()) return;
    if (!a) { mensaje.textContent = `No se encontró «${entrada.value.trim()}».`; return; }
    entrada.value = "";
    if (st.ranuras.some((x) => x && x.especie === a.especie)) { mensaje.textContent = `${nombreActivo(a)} ya está en la gráfica.`; return; }
    if (st.ranuras.filter(Boolean).length >= GRAF_MAX) { mensaje.textContent = `Máximo ${GRAF_MAX} acciones: quite una para agregar otra.`; return; }
    const hueco = st.ranuras.indexOf(null);
    if (hueco >= 0) st.ranuras[hueco] = a; else st.ranuras.push(a);
    mensaje.textContent = "";
    cambiar();
  };
  entrada.addEventListener("change", agregar);
  entrada.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); agregar(); } });
  selMetrica.addEventListener("change", () => { st.metrica = selMetrica.value; cambiar(); });
  chkLog.addEventListener("change", () => { st.log = chkLog.checked; cambiar(); });

  const pintarControles = () => {
    const elegidas = st.ranuras.filter(Boolean);
    const repetido = (a) => elegidas.filter((b) => nombreActivo(b) === nombreActivo(a)).length > 1;
    chips.replaceChildren(...st.ranuras.map((a, i) => a && el("span", { class: "graf-chip", title: a.especie },
      grafMuestra(GRAF_COLORES[i], null), nombreActivo(a) + (repetido(a) ? ` (${grafToken(a)})` : ""),
      el("button", { type: "button", "aria-label": "Quitar " + nombreActivo(a), onclick: () => {
        st.ranuras[st.ranuras.indexOf(a)] = null;
        while (st.ranuras.length && !st.ranuras[st.ranuras.length - 1]) st.ranuras.pop();
        cambiar();
      } }, "✕"))).filter(Boolean));
    if (!elegidas.length) chips.append(el("span", { class: "nota" }, "Sin acciones elegidas."));
    entrada.disabled = elegidas.length >= GRAF_MAX;
    entrada.placeholder = entrada.disabled ? `Máximo ${GRAF_MAX} acciones` : "Agregar: nemotécnico o nombre";
    selMetrica.value = st.metrica;
    const m = metricaDe(st.metrica);
    chkLog.checked = st.log && grafLogPermitido(m); chkLog.disabled = !grafLogPermitido(m);
    etiquetaLog.style.opacity = grafLogPermitido(m) ? "1" : ".5";
    periodos.replaceChildren(...GRAF_PERIODOS.map(([id, t]) => el("button", { type: "button", "aria-pressed": String(st.periodo === id), onclick: () => { st.periodo = id; cambiar(); } }, t)));
    indices.replaceChildren(...opciones.indices.map((i) => el("button", { type: "button", "aria-pressed": String(st.indices.includes(i.id)), disabled: !m.base100,
      title: `${i.nota}; datos desde el ${fecha(i.desde)}` + (m.base100 ? "" : " (solo en las métricas en base 100)"),
      onclick: () => { st.indices = st.indices.includes(i.id) ? st.indices.filter((x) => x !== i.id) : [...st.indices, i.id]; cambiar(); } },
      el("span", { style: { display: "inline-flex", alignItems: "center", gap: "6px" } }, grafMuestra(GRAF_ESTILO_INDICE[i.id]?.color || "#9AA4B8", GRAF_ESTILO_INDICE[i.id]?.guiones),
        i.nombre + (i.observaciones < 250 ? ` (desde ${fechaCorta(i.desde)})` : "")))));
  };
  v.append(el("section", { class: "panel" },
    el("div", { class: "graf-controles" }, entrada, el("button", { type: "button", class: "boton", onclick: agregar }, "Agregar"), chips),
    el("div", { class: "graf-controles" }, el("label", { class: "graf-check" }, "Métrica", selMetrica), periodos, etiquetaLog),
    el("div", { class: "graf-controles" }, el("span", { class: "graf-check" }, "Índices de referencia (base 100)"), indices),
    st.avisos.length ? el("div", { class: "aviso" }, st.avisos.join(" ")) : null, mensaje));

  const titulo = el("h2", {});
  const leyendaCaja = el("div", { class: "leyenda" });
  const caja = el("div", { class: "graf-caja" });
  const notas = el("div", { style: { display: "flex", flexDirection: "column", gap: "4px" } });
  v.append(el("section", { class: "panel" }, el("div", { class: "encabezado" }, titulo, leyendaCaja), caja, notas));
  const cajaTabla = el("div");
  const exportar = el("button", { type: "button", class: "boton", disabled: true }, "Exportar resumen CSV");
  const exportarSerie = el("button", { type: "button", class: "boton", disabled: true }, "Exportar series CSV");
  v.append(el("section", { class: "panel" }, el("div", { class: "encabezado" }, el("h2", {}, "Resumen del periodo"),
    el("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } }, exportar, exportarSerie)), cajaTabla));

  let pedido = 0;
  const pintar = async () => {
    pintarControles();
    const m = metricaDe(st.metrica);
    const etiquetaPeriodo = GRAF_PERIODOS.find(([id]) => id === st.periodo)[1];
    titulo.replaceChildren(m.nombre + " · " + etiquetaPeriodo, ...(m.variable && estado.variables[m.variable] ? [info(m.variable)] : []));
    const elegidas = st.ranuras.filter(Boolean);
    const tokens = [...elegidas.map((a) => a.especie), ...(m.base100 ? st.indices : [])];
    if (!tokens.length) {
      leyendaCaja.replaceChildren(); notas.replaceChildren();
      caja.replaceChildren(el("div", { class: "vacio" }, "Agregue acciones con el buscador de arriba o active un índice. Desde la ficha de una acción, «Comparar en el graficador» la abre con sus pares del sector."));
      cajaTabla.replaceChildren(el("div", { class: "vacio" }, "Sin series."));
      exportar.disabled = exportarSerie.disabled = true;
      return;
    }
    const n = ++pedido;
    caja.classList.add("cargando");  // mientras llega lo nuevo queda la gráfica anterior, atenuada
    if (!caja.children.length) caja.append(cargando());
    let d;
    try {
      d = await api(`/api/graficador?series=${tokens.map(encodeURIComponent).join(",")}&metrica=${st.metrica}&periodo=${st.periodo}`);
    } catch (e) {
      if (n !== pedido) return;
      caja.classList.remove("cargando");
      caja.replaceChildren(el("p", { class: "mensaje error" }, "No se pudo graficar: " + e.message));
      return;
    }
    if (n !== pedido) return;
    caja.classList.remove("cargando");
    const conDatos = d.series.filter((s) => s.observaciones > 0);
    leyendaCaja.replaceChildren(...(conDatos.length >= 2 ? conDatos.map((s) => { const e = estilo(s); return el("span", {}, grafMuestra(e.color, e.guiones), s.nombre); }) : []));
    grafDibujar(caja, d, estilo, { log: st.log, alto: 360 });
    notas.replaceChildren(el("p", { class: "desc" }, m.descripcion + (m.frecuencia === "mensual" ? " Un dato por fin de mes." : "")
      + (d.periodo.desde ? ` Periodo: ${fecha(d.periodo.desde)} a ${fecha(d.periodo.hasta)}.` : "")),
      ...d.avisos.map((a) => el("p", { class: "desc" }, a.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (x) => fecha(x)))));
    const nombre = Object.fromEntries(d.series.map((s) => [s.id, s]));
    const fmt = grafFormato(m.unidad, null);
    const filas = d.resumen.map((r) => ({ ...r, serie: nombre[r.id] }));
    const cols = [
      { k: "nombre", t: "Serie", izq: true, v: (r) => r.serie.nombre, f: (r) => el("span", { style: { display: "inline-flex", alignItems: "center", gap: "8px" } },
        grafMuestra(estilo(r.serie).color, estilo(r.serie).guiones),
        r.serie.tipo === "accion" ? el("a", { href: "#/ficha/" + r.serie.especie, style: { fontWeight: 600 } }, r.serie.nombre) : r.serie.nombre) },
      { k: "fecha_inicial", t: "Desde", izq: true, f: (r) => r.fecha_inicial ? fecha(r.fecha_inicial) : "—" },
      { k: "inicial", t: "Inicial", f: (r) => r.inicial == null ? "—" : fmt.tip(r.inicial) },
      { k: "final", t: "Final", f: (r) => r.final == null ? "—" : fmt.tip(r.final) },
      // Verde o rojo solo para retornos; subir o bajar un múltiplo o una volatilidad no es bueno ni malo en sí
      { k: "variacion", t: "Variación", f: (r) => el("span", { class: r.variacion == null || !m.base100 ? "" : r.variacion >= 0 ? "sube" : "baja" }, grafVariacion(r, m)) },
      { k: "maximo", t: "Máximo", f: (r) => r.maximo == null ? "—" : `${fmt.tip(r.maximo)} · ${fecha(r.fecha_maximo)}` },
      { k: "minimo", t: "Mínimo", f: (r) => r.minimo == null ? "—" : `${fmt.tip(r.minimo)} · ${fecha(r.fecha_minimo)}` },
      { k: "observaciones", t: "Datos", f: (r) => num(r.observaciones, 0) },
    ];
    cajaTabla.replaceChildren(tabla(cols, filas), el("p", { class: "desc" }, m.variacion === "relativa"
      ? "Variación = final / inicial − 1, entre el primer y el último dato de cada serie en el periodo."
      : "Variación = final − inicial" + (m.unidad === "porcentaje" ? ", en puntos porcentuales." : ", en puntos.")));
    const archivo = `graficador_${st.metrica}_${st.periodo}_${d.periodo.hasta || ""}`;
    exportar.disabled = exportarSerie.disabled = false;
    exportar.onclick = () => csv(archivo + "_resumen.csv", [
      { k: "id", t: "Serie" }, { k: "nombre", t: "Nombre", v: (r) => r.serie.nombre }, { k: "fecha_inicial", t: "Fecha inicial" }, { k: "inicial", t: "Inicial" },
      { k: "fecha_final", t: "Fecha final" }, { k: "final", t: "Final" }, { k: "variacion", t: m.variacion === "relativa" ? "Variación (fracción)" : "Variación (puntos)" },
      { k: "maximo", t: "Máximo" }, { k: "fecha_maximo", t: "Fecha máximo" }, { k: "minimo", t: "Mínimo" }, { k: "fecha_minimo", t: "Fecha mínimo" },
      { k: "observaciones", t: "Datos" }], filas);
    exportarSerie.onclick = () => csv(archivo + "_series.csv", [{ k: "fecha", t: "Fecha" }, ...d.series.map((s) => ({ k: s.id, t: s.nombre }))],
      d.fechas.map((f, i) => Object.fromEntries([["fecha", f], ...d.series.map((s) => [s.id, d.valores[s.id][i]])])));
  };
  const cambiar = () => { history.replaceState(null, "", grafHref(st)); pintar(); };
  // La URL queda con la selección resuelta (nemotécnicos y huecos), lista para compartir o volver
  if (location.hash.includes("?")) history.replaceState(null, "", grafHref(st));
  requestAnimationFrame(pintar);
};
// ===== fin Graficador =====

// ------------------------------------------------------------------ navegación
async function refrescarEstado() {
  estado.info = await api("/api/estado");
  $("#aviso-reiniciar").hidden = !estado.info.reiniciar;
  $("#pie-lateral").replaceChildren("Datos al " + fecha(estado.info.ultimo_precio), el("br"), "Puntajes al " + fecha(estado.info.fecha_matriz), el("br"),
    `${estado.info.carteras.length} carteras · ${estado.info.perfiles.length} perfiles`);
  // Número de alertas "para atender" junto a la entrada del menú
  try {
    const n = (await api("/api/alertas")).alertas.filter((a) => a.severidad === "atencion").length;
    const enlace = document.querySelector('#menu a[data-ruta="alertas"]');
    enlace.querySelector(".insignia")?.remove();
    if (n) enlace.append(el("span", { class: "insignia", "aria-label": n + " alertas para atender" }, String(n)));
  } catch (_) { /* sin base todavía */ }
}

async function ir() {
  const [ruta, parametro] = (location.hash.replace(/^#\/?/, "").split("?")[0] || "mercado").split("/");  // ?… lo lee la página
  const nombre = paginas[ruta] ? ruta : "mercado";
  document.querySelectorAll("#menu a").forEach((a) => { if (a.dataset.ruta !== nombre) a.removeAttribute("aria-current"); else a.setAttribute("aria-current", "page"); });
  const vista = $("#vista");
  vista.replaceChildren(cargando());
  ocultarTip(); cerrarPop();
  const nueva = el("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } });
  try {
    await paginas[nombre](nueva, parametro ? decodeURIComponent(parametro) : null);
    vista.replaceChildren(nueva);
  } catch (e) {
    vista.replaceChildren(panel("Error", el("p", { class: "mensaje error" }, String(e.message || e)),
      el("p", { class: "desc" }, "Si falta una tabla, corra invest modelo (o el botón Actualizar el modelo en Salud de datos).")));
  }
}

async function arrancar() {
  const aprendizaje = localStorage.getItem("aprendizaje") !== "no";
  const boton = $("#modo-aprendizaje");
  const aplicar = (on) => { document.body.classList.toggle("sin-aprendizaje", !on); boton.setAttribute("aria-checked", String(on)); };
  aplicar(aprendizaje);
  boton.addEventListener("click", () => { const on = boton.getAttribute("aria-checked") !== "true"; localStorage.setItem("aprendizaje", on ? "si" : "no"); aplicar(on); });
  try {
    const [vars, activos] = await Promise.all([api("/api/variables"), api("/api/activos"), refrescarEstado()]);
    setInterval(() => refrescarEstado().catch(() => {}), 60000);  // avisa si el código se actualizó
    estado.variables = Object.fromEntries(vars.map((x) => [x.id, x]));
    estado.activos = activos;
    $("#lista-activos").replaceChildren(...activos.map((a) => el("option", { value: `${a.especie} ${a.nemotecnico || ""} ${a.nombre_corto || ""}`.trim() })));
  } catch (e) { $("#pie-lateral").textContent = "Sin conexión con el modelo: " + e.message; }
  const buscar = $("#buscar");
  buscar.addEventListener("change", () => {
    const t = buscar.value.trim().toLowerCase(); if (!t) return;
    const a = estado.activos.find((x) => t.startsWith(x.especie)) || estado.activos.find((x) => (x.nemotecnico || "").toLowerCase() === t)
      || estado.activos.find((x) => `${x.nemotecnico || ""} ${x.nombre_corto || ""} ${x.nombre || ""}`.toLowerCase().includes(t));
    if (a) { location.hash = "#/ficha/" + a.especie; buscar.value = ""; }
  });
  $("#nota-datos").textContent = "Herramienta educativa: no son recomendaciones de compra o venta.";
  addEventListener("hashchange", ir);
  let espera; addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(ir, 300); });
  ir();
}
arrancar();
