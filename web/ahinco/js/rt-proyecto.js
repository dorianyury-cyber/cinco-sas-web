// Página del proyecto, organizada en secciones del menú lateral: Resumen,
// Datos del proyecto, Literales a) a x), Hallazgos (o pendientes) y
// Documentos. La sección visible sale del #hash de la dirección.
import { iniciarPagina, leerProyecto, leerCalculos, actualizarProyecto, eliminarProyecto, calcularProyecto, estadoModulo, clavesDe, tituloCalculo, exportarProyecto, validarImportacion, ORDEN_MODULOS, esc, mostrarAlerta, limpiarAlerta, errorAmigable, listarVersiones, guardarVersion, restaurarVersion, fechaCorta, radicarInforme } from "./rt-core.js";
import { compararVersiones } from "./rt-versiones.js";
import { MODULOS, AREAS } from "./rt-modulos.js";
import { estadoLiteral, normalizarTipoDiseno, textosDe, esquemaDe, esRetilap } from "./rt-literales.js";
import { hallazgos, supuestos, modoDe, esVerificacion, SEVERIDADES, resumenSeveridad } from "./rt-hallazgos.js";
import { menuProyecto, marcarSeccion, urlCalculo } from "./rt-shell.js";
import { AYUDA, ayudaHallazgos } from "./rt-ayuda.js";
import { PASOS, ID_PASOS, SECCIONES_PASO, PASO_DE_SECCION, VEREDICTOS, veredictoDe, ajustarConcepto, siguienteVersion, estadoPasos, pasoSiguiente } from "./rt-pasos.js";

const ctx = await iniciarPagina();
const id = new URLSearchParams(location.search).get("id");
const alerta = document.getElementById("alerta");
const SECCIONES = ["resumen", "datos", "literales", "textos", "hallazgos", "documentos", "versiones"];

if (ctx) {
  const proyecto = id ? await leerProyecto(id) : null;
  if (!proyecto) mostrarAlerta(alerta, "El proyecto no existe o no tienes acceso.");
  else iniciar(proyecto, await leerCalculos(id));
}

function tablaHtml(encabezados, filas, clase = "") {
  return `<div class="tabla-scroll"><table class="rt-tabla-res ${clase}"><thead><tr>${encabezados.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${filas.map((f) => `<tr>${f.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function iniciar(proyecto, guardados) {
  const resultados = calcularProyecto(proyecto, guardados);
  let literales = structuredClone(proyecto.literales || {});
  const aside = menuProyecto(ctx, { proyecto, guardados, resultados, activo: "resumen" });
  // Literales del RETIE o, si el alcance es solo iluminación, capítulos del RETILAP.
  const esq = () => esquemaDe(proyecto);

  // ---- secciones
  // En una revisión (verificación) la página va por pasos: cada paso muestra
  // una o varias secciones. En un diseño, una sección por #hash como antes.
  let pasoActual = null;
  function mostrar() {
    const h = location.hash.slice(1);
    let secs, nombre, ayuda;
    if (esVerificacion(proyecto)) {
      const p = ID_PASOS.includes(h) ? h : PASO_DE_SECCION[h] || pasoSiguiente(estadosVerif());
      if (p !== h) history.replaceState(null, "", `#${p}`);
      pasoActual = p; secs = SECCIONES_PASO[p];
      const i = ID_PASOS.indexOf(p);
      nombre = `Paso ${i + 1} de 5 · ${PASOS[i].titulo}`;
      ayuda = AYUDA[`paso_${p}`];
    } else {
      const s = SECCIONES.includes(h) ? h : "resumen";
      pasoActual = null; secs = [s];
      nombre = { resumen: "Resumen", datos: "Datos del proyecto", literales: esq().nombre, textos: "Textos del informe", hallazgos: modoDe(proyecto).hallazgos, documentos: "Documentos", versiones: "Versiones" }[s];
      ayuda = s === "hallazgos" ? ayudaHallazgos(false) : AYUDA[s];
    }
    document.querySelectorAll(".rt-seccion").forEach((el) => el.classList.toggle("visible", el.dataset.seccion.split(" ").some((x) => secs.includes(x))));
    document.getElementById("ayudaSeccion").innerHTML = `<strong>${esc(nombre)}:</strong> ${esc(ayuda)} <a href="guia.html">Cómo usar AHÍNCO →</a>`;
    marcarSeccion(pasoActual || secs[0]);
    pintarWizard();
    aside.classList.remove("ip-menu-abierto");
    window.scrollTo(0, 0);
  }
  // Datos que usan el resumen, los pasos y el concepto.
  function contexto() {
    const hall = hallazgos(proyecto, resultados), calcs = Object.values(resultados), items = esq().items;
    const estados = items.map((l) => estadoLiteral(l, literales[l.l], resultados, proyecto.tipoDiseno, hall));
    const listos = estados.filter((e) => e.clase !== "warn" && e.texto !== "No aplica sin justificación").length;
    return { hall, calcs, listos, nItems: items.length, estados };
  }
  const estadosVerif = () => estadoPasos({ ...proyecto, literales }, contexto());
  const resumenV = () => ({ calculos: Object.keys(guardados).length, hallazgos: hallazgos(proyecto, resultados).length });
  const esSugerencia = (h) => /^OB-|\(sugerencia\)/i.test(h.criterio || "");
  // Barra de pasos arriba y «Anterior / Siguiente» abajo.
  function pintarWizard() {
    const w = document.getElementById("wizard"), nav = document.getElementById("wizardNav");
    w.hidden = nav.hidden = !pasoActual;
    if (!pasoActual) return;
    const est = estadosVerif(), i = ID_PASOS.indexOf(pasoActual);
    w.innerHTML = PASOS.map((p, k) => `<li class="${k === i ? "actual" : ""}${est[p.id].hecho ? " hecho" : ""}"><a href="#${p.id}"${k === i ? ' aria-current="step"' : ""}><span class="rt-paso-marca">${est[p.id].hecho && k !== i ? "✓" : k + 1}</span><span><strong>${esc(p.titulo)}</strong><small>${esc(est[p.id].estado)}</small></span></a></li>`).join("");
    const ant = PASOS[i - 1], sig = PASOS[i + 1];
    nav.innerHTML = `${ant ? `<a class="btn secondary" href="#${ant.id}">← ${esc(ant.titulo)}</a>` : "<span></span>"}${sig ? `<a class="btn" href="#${sig.id}">Siguiente: ${esc(sig.titulo)} →</a>` : ""}`;
  }
  // Lo propio de una revisión: tarjetas del paso 1, concepto (paso 4) y lista antes de emitir (paso 5).
  const proyectoVacio = () => !Object.keys(guardados).length && !(proyecto.hallazgosManuales || []).length && !Object.values(literales).some((l) => (l?.texto || "").trim());
  function pintarVerif() {
    if (!esVerificacion(proyecto)) return;
    const c = contexto(), est = estadoPasos({ ...proyecto, literales }, c), e = esq();
    // Paso 1
    const nLit = Object.values(literales).filter((l) => (l?.texto || "").trim()).length;
    const vacio = proyectoVacio();
    document.getElementById("estadoCarga").innerHTML = vacio ? "Este trabajo todavía está vacío."
      : `Ya tiene <b>${Object.keys(guardados).length}</b> cálculo${Object.keys(guardados).length === 1 ? "" : "s"}, <b>${(proyecto.hallazgosManuales || []).length}</b> hallazgos manuales y <b>${nLit}</b> ${esc(e.plural)} escritos. Si carga otro archivo, AHÍNCO guarda antes una copia en el historial.`;
    document.getElementById("dropRevision").classList.toggle("cargado", !vacio);
    const vAct = proyecto.versionDiseno || "versión actual", vSig = siguienteVersion(proyecto.versionDiseno);
    document.getElementById("txtNuevaVersion").innerHTML = est.informe.hecho
      ? `Cuando el diseñador entregue la <b>${esc(vSig)}</b>, toque aquí. La revisión de la ${esc(vAct)} (informe ${esc(proyecto.radicado)}) queda guardada en el historial, y al revisar la nueva AHÍNCO le muestra qué hallazgos se cerraron, cuáles siguen y cuáles son nuevos.`
      : `Primero emita el informe de la ${esc(vAct)} (paso 5). Cuando llegue la <b>${esc(vSig)}</b>, toque aquí: la revisión actual queda guardada en el historial y en la nueva verá qué hallazgos se cerraron, cuáles siguen y cuáles son nuevos.`;
    // Paso 4
    const ver = veredictoDe(proyecto);
    document.getElementById("veredictos").innerHTML = VEREDICTOS.map((v) => `<label class="rt-modo-op${ver === v.valor ? " activo" : ""}"><input type="radio" name="veredicto" value="${v.valor}"${ver === v.valor ? " checked" : ""}><span><strong>${esc(v.titulo)}</strong><small>${esc(v.desc)}</small></span></label>`).join("");
    const cumplen = c.calcs.filter((r) => estadoModulo(r).clase === "ok").length;
    const abiertos = c.hall.filter((h) => !esSugerencia(h)), sugs = c.hall.length - abiertos.length;
    const sev = resumenSeveridad(abiertos), sup = supuestos({ ...proyecto, literales }, guardados);
    document.getElementById("soporteConcepto").innerHTML = `<ul class="rt-soporte">
      <li class="${c.calcs.length && cumplen === c.calcs.length ? "ok" : c.calcs.length ? "mal" : ""}">${c.calcs.length ? `${cumplen} de ${c.calcs.length} cálculos cumplen` : "Sin cálculos (revisión documental)"}</li>
      <li class="${abiertos.length ? "mal" : "ok"}">${abiertos.length ? `${abiertos.length} hallazgo${abiertos.length === 1 ? "" : "s"} por atender${sev ? ` (${sev})` : ""}` : "Sin hallazgos por atender"}</li>
      ${sugs ? `<li>${sugs} sugerencia${sugs === 1 ? "" : "s"}: no condicionan el concepto</li>` : ""}
      <li class="${c.listos === c.nItems ? "ok" : ""}">${c.listos} de ${c.nItems} ${esc(e.plural)} desarrollados</li>
      ${sup.length ? `<li>${sup.length} supuesto${sup.length === 1 ? "" : "s"} «(S)» por confirmar</li>` : ""}</ul>
      ${ver === "conforme" && abiertos.length ? '<p class="rt-aviso">Hay hallazgos por atender: revise si el concepto debe ser «Conforme con consideraciones pendientes».</p>' : ""}`;
    // Paso 5
    document.getElementById("listaRevision").innerHTML = PASOS.slice(0, 4).map((p) => `<li class="${est[p.id].hecho ? "ok" : "pend"}"><a href="#${p.id}">${esc(p.titulo)}</a>: ${esc(est[p.id].estado)}</li>`).join("")
      + `<li class="${est.informe.hecho ? "ok" : "pend"}">Informe: ${est.informe.hecho ? `radicado ${esc(proyecto.radicado)}; quedó guardado en el historial` : "al radicarlo, AHÍNCO guarda sola una versión fija de la revisión"}</li>`;
    pintarWizard();
  }
  window.addEventListener("hashchange", mostrar);

  // ---- encabezado
  const pintarEncabezado = () => {
    const modo = modoDe(proyecto);
    document.title = `${proyecto.nombre} — AHÍNCO`;
    document.getElementById("migas").innerHTML = `<span class="rt-modo rt-modo-${esVerificacion(proyecto) ? "verificacion" : "diseno"}">${esc(modo.nombre)}</span> ${esc(proyecto.cliente || "")}`;
    document.getElementById("titulo").textContent = proyecto.nombre;
    document.getElementById("subtitulo").textContent = [proyecto.ubicacion, proyecto.tipoDiseno].filter(Boolean).join(" · ");
  };
  pintarEncabezado();

  // ---- resumen
  function pintarResumen() {
    const modo = modoDe(proyecto);
    const hall = hallazgos(proyecto, resultados);
    const calcs = Object.values(resultados);
    const cumplen = calcs.filter((r) => estadoModulo(r).clase === "ok").length;
    const items = esq().items;
    const estados = items.map((l) => estadoLiteral(l, literales[l.l], resultados, proyecto.tipoDiseno, hall));
    const listos = estados.filter((e) => e.clase !== "warn" && e.texto !== "No aplica sin justificación").length;
    const kpi = (valor, etiqueta, clase = "") => `<div class="rt-kpi ${clase}"><div class="valor">${valor}</div><div class="etiqueta">${esc(etiqueta)}</div></div>`;
    pintarPasos(hall, calcs, listos);
    const conAlto = estados.filter((e) => e.clase === "danger" && e.hallazgos).length, conObs = estados.filter((e) => e.clase === "obs").length;
    const detalleLit = conAlto + conObs ? `${conAlto + conObs} con hallazgos${conAlto ? ` (${conAlto} alto${conAlto === 1 ? "" : "s"})` : ""}` : "";
    document.getElementById("kpis").innerHTML = kpi(calcs.length, "Cálculos") + kpi(cumplen, "Cumplen", "ok") + kpi(hall.length, modo.hallazgos, hall.length ? "mal" : "ok") + kpi(`${listos}/${items.length}`, `${esq().plural[0].toUpperCase()}${esq().plural.slice(1)} desarrollados${detalleLit ? ` · ${detalleLit}` : ""}`, listos === items.length && !conAlto ? "ok" : "");
    document.getElementById("tituloHallResumen").textContent = `${modo.hallazgos} principales`;
    document.getElementById("accesoHallTitulo").textContent = modo.hallazgos;
    document.getElementById("accesoHall").textContent = hall.length ? `${hall.length} por resolver` : "Sin incumplimientos";
    // Una línea por hallazgo, los más graves primero; el detalle completo está en Hallazgos.
    const peso = (h) => ({ Alta: 0, Media: 1, Baja: 2 }[h.severidad] ?? (h.manual ? 3 : 0));
    const ordenHall = [...hall].sort((a, b) => peso(a) - peso(b));
    document.getElementById("hallResumen").innerHTML = hall.length
      ? `<ul class="rt-hall-lineas">${ordenHall.map((h) => `<li title="${esc(`${h.criterio} — ${h.valor} frente a ${h.limite}`)}"><span class="rt-hall-cod">${h.codigo}</span><span class="rt-sev-chip rt-sev-chip-${esc(h.severidad || "na")}">${esc(h.severidad || "—")}</span><span class="rt-hall-titulo">${esc(h.criterio)}</span><span class="rt-hall-lit">${esc(esq().col.toLowerCase())} ${esc(h.literales || "—")}</span></li>`).join("")}</ul>`
      : `<p class="rt-vacio">✔ Todos los criterios verificados cumplen.</p>`;
    document.getElementById("chipsLit").innerHTML = items.map((l, i) => `<a href="#literales" class="rt-chip rt-chip-${estados[i].clase}" title="${esc(esq().cod(l))} ${esc(l.texto)} — ${esc(estados[i].texto)}">${l.l}</a>`).join("");
    const orden = Object.values(resultados).sort((a, b) => ORDEN_MODULOS.indexOf(a.modulo) - ORDEN_MODULOS.indexOf(b.modulo));
    document.getElementById("calcResumen").innerHTML = orden.length ? orden.map((r) => {
      const e = estadoModulo(r);
      return `<a class="rt-calc-item ${AREAS[MODULOS[r.modulo].area].clase}" href="${urlCalculo(proyecto.id, r.clave)}"><span class="rt-modulo-icono">${MODULOS[r.modulo].icono}</span><span class="rt-calc-texto"><strong>${esc(MODULOS[r.modulo].titulo)}</strong><small>${esc(r.etiqueta || AREAS[MODULOS[r.modulo].area].nombre)}</small></span><span class="badge ${e.clase}">${esc(e.texto)}</span></a>`;
    }).join("") : `<p class="rt-vacio">${esVerificacion(proyecto) ? "Esta revisión no tiene cálculos. Si quiere verificar alguno con los datos del diseño, use «＋ Agregar cálculo»." : "Este proyecto todavía no tiene cálculos. Use «＋ Agregar cálculo»."}</p>`;
    pintarVerif();
  }
  // Guía «Cómo avanzar»: los pasos del tipo de proyecto, marcados según lo que ya está hecho.
  function pintarPasos(hall, calcs, listos) {
    const verif = esVerificacion(proyecto), n = esq().items.length;
    const lit = { titulo: `${verif ? "Comentar" : "Escribir"} los ${esq().nombre.toLowerCase()}`, hecho: listos === n, estado: `${listos} de ${n} desarrollados`, href: "#literales" };
    const pasos = verif ? [
      { titulo: "Datos del diseño revisado", hecho: !!(proyecto.autorDiseno && proyecto.documentosRevisados), estado: proyecto.autorDiseno && proyecto.documentosRevisados ? "Autor y documentos registrados" : "Falta el autor del diseño o los documentos revisados", href: "#datos" },
      { titulo: "Registrar los hallazgos", hecho: hall.length > 0, estado: hall.length ? `${hall.length} registrados` : "Agréguelos a mano en Hallazgos, o cargue los cálculos del diseñador con «Agregar cálculo» y AHÍNCO marca los que no cumplen", href: "#hallazgos" },
      lit,
      { titulo: "Escribir el concepto de la revisión", hecho: !!(proyecto.textos?.concepto || "").trim(), estado: (proyecto.textos?.concepto || "").trim() ? "Concepto escrito" : "Concepto, aspectos conformes y limitaciones en «Textos del informe»", href: "#textos" },
      { titulo: "Emitir el informe", hecho: !!proyecto.radicado, estado: proyecto.radicado ? `Radicado ${proyecto.radicado}` : "Descárguelo en PDF o Word, o radíquelo en Informes", href: "#documentos" },
      { titulo: "Cuando llegue otra revisión del diseñador", hecho: false, estado: "Guarde una versión y actualice; luego compare qué hallazgos se cerraron", href: "#versiones", opcional: true }
    ] : [
      { titulo: "Datos del proyecto", hecho: !!(proyecto.disenador && proyecto.matricula), estado: proyecto.disenador && proyecto.matricula ? "Diseñador y matrícula registrados" : "Falta el diseñador o la matrícula", href: "#datos" },
      { titulo: "Agregar los cálculos", hecho: calcs.length > 0, estado: calcs.length ? `${calcs.length} cálculos en el proyecto` : "Todavía no hay cálculos", accion: "calc" },
      lit,
      { titulo: "Corregir los pendientes", hecho: calcs.length > 0 && hall.length === 0, estado: !calcs.length ? "Aparecen cuando haya cálculos" : hall.length ? `${hall.length} criterios no cumplen` : "Todos los criterios cumplen", href: "#hallazgos" },
      { titulo: "Descargar la memoria", hecho: false, estado: "PDF y Word para radicar, Excel formulado", href: "#documentos" }
    ];
    // En diseño, «Descargar la memoria» no se marca como hecho: no cuenta en el avance.
    const obligatorios = pasos.filter((p) => !p.opcional && (verif || p.href !== "#documentos"));
    document.getElementById("pasosAvance").textContent = `${obligatorios.filter((p) => p.hecho).length} de ${obligatorios.length} listos`;
    const siguiente = pasos.find((p) => !p.hecho);
    document.getElementById("pasos").innerHTML = pasos.map((p, i) => `<li class="${p.hecho ? "hecho" : ""}${p === siguiente ? " siguiente" : ""}${p.opcional ? " opcional" : ""}">
        <a href="${p.href || "#"}"${p.accion ? ` data-accion="${p.accion}"` : ""}><span class="rt-paso-marca">${p.hecho ? "✓" : i + 1}</span><span><strong>${esc(p.titulo)}</strong><small>${esc(p.estado)}</small></span></a></li>`).join("");
  }
  document.getElementById("pasos").addEventListener("click", (e) => {
    if (!e.target.closest('[data-accion="calc"]')) return;
    e.preventDefault(); document.getElementById("rtSelector").showModal();
  });
  document.getElementById("agregarDesdeResumen").addEventListener("click", (e) => { e.preventDefault(); document.getElementById("rtSelector").showModal(); });

  // ---- datos del proyecto
  const form = document.getElementById("datosForm");
  form.querySelectorAll("[data-p]").forEach((el) => { el.value = el.dataset.p === "tipoDiseno" ? normalizarTipoDiseno(proyecto.tipoDiseno) : el.dataset.p === "alcance" ? proyecto.alcance || "retie" : proyecto[el.dataset.p] ?? ""; });
  const radios = document.querySelectorAll('input[name="modo"]');
  const pintarModo = (modo) => {
    radios.forEach((r) => { r.checked = r.value === modo; r.closest(".rt-modo-op").classList.toggle("activo", r.value === modo); });
    document.body.classList.toggle("rt-verificacion", modo === "verificacion");
    document.getElementById("lblFirma").textContent = modo === "verificacion" ? "Interventor que verifica (firma el documento)" : "Diseñador (ingeniero responsable)";
  };
  pintarModo(esVerificacion(proyecto) ? "verificacion" : "diseno");
  radios.forEach((r) => r.addEventListener("change", () => pintarModo(r.value)));
  document.getElementById("guardarDatosBtn").addEventListener("click", async () => {
    const datos = { modo: document.querySelector('input[name="modo"]:checked')?.value || "diseno" };
    form.querySelectorAll("[data-p]").forEach((el) => { datos[el.dataset.p] = el.type === "number" ? Number(el.value) || 0 : el.value.trim(); });
    if (!datos.nombre) { mostrarAlerta(alerta, "El proyecto debe tener nombre."); return; }
    try {
      const cambiaEsquema = (datos.alcance || "retie") !== (proyecto.alcance || "retie") || datos.modo !== (proyecto.modo || "diseno");
      await actualizarProyecto(proyecto.id, datos, ctx.user);
      // Cambiar entre literales RETIE y capítulos RETILAP rehace toda la página.
      if (cambiaEsquema) { location.reload(); return; }
      Object.assign(proyecto, datos);
      pintarEncabezado(); pintarResumen(); pintarTextos(); pintarHallazgos(); pintarDocumentos();
      menuProyecto(ctx, { proyecto, guardados, resultados, activo: "datos" });
      mostrarAlerta(alerta, "Datos guardados.", "success");
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });
  document.getElementById("eliminarBtn").addEventListener("click", async () => {
    if (!confirm(`¿Eliminar el proyecto «${proyecto.nombre}» con todos sus cálculos? No se puede deshacer.`)) return;
    try { await eliminarProyecto(proyecto.id); window.location.href = "inicio.html"; } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });

  // ---- literales a) a x) (o capítulos del RETILAP)
  function pintarEsquema() {
    const e = esq();
    document.getElementById("fuenteLiterales").textContent = `Fuente: ${e.fuente}.`;
    document.getElementById("tituloLiterales").textContent = esRetilap(proyecto) ? "Revisión del diseño de iluminación por capítulos del RETILAP" : "Diseño detallado según el RETIE: literales a) a x)";
    document.getElementById("lblHmLit").textContent = `${e.singular[0].toUpperCase()}${e.singular.slice(1)}(s)`;
    document.getElementById("hmLit").placeholder = e.ayudaCita;
  }
  const tabla = document.getElementById("literales");
  const estadoLit = document.getElementById("estadoLit");
  const badgeMod = (m) => {
    const claves = clavesDe(m, guardados);
    if (!claves.length) return `<span class="rt-lit-calc rt-lit-calc-nulo">${MODULOS[m].icono} ${esc(MODULOS[m].titulo)}</span>`;
    return claves.map((k) => { const e = estadoModulo(resultados[k]); return `<a class="rt-lit-calc" href="${urlCalculo(proyecto.id, k)}"><span class="rt-punto rt-punto-${e.clase === "ok" ? "ok" : e.clase === "danger" ? "mal" : "nulo"}"></span>${esc(tituloCalculo(resultados[k]))}</a>`; }).join("");
  };
  function pintarLiterales() {
    const hallLit = hallazgos(proyecto, resultados);
    tabla.innerHTML = `<colgroup><col data-ancho="4"><col data-ancho="28"><col data-ancho="22"><col data-ancho="8"><col data-ancho="38"></colgroup>
      <thead><tr><th>${esq().col}</th><th>Contenido exigido</th><th>Cálculos</th><th>Aplica</th><th>Desarrollo / justificación si no aplica</th></tr></thead>
      <tbody>${esq().items.map((lit) => {
        const d = literales[lit.l] || {};
        const e = estadoLiteral(lit, d, resultados, proyecto.tipoDiseno, hallLit);
        return `<tr><td><strong>${esc(esq().cod(lit))}</strong><br><span class="rt-punto rt-punto-${e.clase === "ok" ? "ok" : e.clase === "danger" ? "mal" : e.clase === "obs" ? "obs" : e.clase === "warn" ? "pend" : "nulo"}" title="${esc(e.texto)}"></span></td>
          <td>${lit.ref ? `${esc(lit.texto.replace(/\.$/, ""))} <span class="text-muted">(${esc(lit.ref)})</span>` : esc(lit.texto)}${lit.guia ? `<span class="rt-nota">${esc(lit.guia)}</span>` : ""}</td>
          <td>${lit.modulos.length ? lit.modulos.map(badgeMod).join("") : '<span class="text-muted">Desarrollo escrito</span>'}<span class="badge ${e.clase}">${esc(e.texto)}</span></td>
          <td><select data-l="${lit.l}" data-c="aplica"><option${d.aplica !== "No" ? " selected" : ""}>Sí</option><option${d.aplica === "No" ? " selected" : ""}>No</option></select></td>
          <td><textarea data-l="${lit.l}" data-c="texto" rows="3" placeholder="${d.aplica === "No" ? "Razón por la que no aplica" : lit.modulos.length ? "Texto complementario (opcional)" : `Desarrollo del ${esq().singular}`}">${esc(d.texto || "")}</textarea></td></tr>`;
      }).join("")}</tbody>`;
    tabla.querySelectorAll("col[data-ancho]").forEach((c) => { c.style.width = `${c.dataset.ancho}%`; });
  }
  const pendiente = () => { estadoLit.textContent = "● Cambios sin guardar"; estadoLit.className = "rt-estado-guardado pendiente"; };
  tabla.addEventListener("change", (e) => {
    const el = e.target;
    if (!el.dataset.l) return;
    literales[el.dataset.l] = { ...(literales[el.dataset.l] || {}), [el.dataset.c]: el.value };
    pendiente();
    if (el.dataset.c === "aplica") pintarLiterales();
  });
  tabla.addEventListener("input", (e) => {
    const el = e.target;
    if (el.dataset.l && el.dataset.c === "texto") { literales[el.dataset.l] = { ...(literales[el.dataset.l] || {}), texto: el.value }; pendiente(); }
  });
  document.getElementById("guardarLitBtn").addEventListener("click", async () => {
    try {
      await actualizarProyecto(proyecto.id, { literales }, ctx.user);
      proyecto.literales = structuredClone(literales);
      estadoLit.textContent = "Guardado"; estadoLit.className = "rt-estado-guardado";
      pintarLiterales(); pintarResumen(); pintarHallazgos();
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });

  // ---- hallazgos y supuestos
  // Severidad: editable en los hallazgos manuales; los de cálculo no la tienen.
  // Lista de una línea por hallazgo y ficha de detalle (editable) al lado; arranca con el primero seleccionado.
  const RX_COD = /^([A-Z]{1,4}-\d+)\.\s+/;
  const codigoDe = (h) => (h.criterio.match(RX_COD) || [])[1] || h.codigo;
  const tituloDe = (h) => h.criterio.replace(RX_COD, "");
  let hallSel = null, hallFiltro = "todos";
  function detalleHall(h) {
    if (!h) return "";
    const campo = (et, v) => `<p><span class="rt-det-et">${esc(et)}:</span> ${v}</p>`;
    if (!h.manual) return `<h3>${esc(codigoDe(h))}. ${esc(tituloDe(h))}</h3>
      ${campo("Sale del cálculo", h.clave ? `<a href="${urlCalculo(proyecto.id, h.clave)}">${esc(h.calculo)}</a>` : esc(h.calculo))}
      ${campo("En el diseño", esc(h.valor))}${campo("Se espera", esc(h.limite))}${campo("Norma", esc(h.norma || "—"))}${campo(esq().col, esc(h.literales || "—"))}
      <label for="hdNota">Nota del revisor (sale en el informe)</label><textarea id="hdNota" rows="5" maxlength="1200" placeholder="Contexto o acción requerida">${esc(h.nota)}</textarea>
      <div class="rt-acciones"><button type="button" class="btn" data-hguardar="${esc(h.llave)}">Guardar nota</button></div>`;
    const sel = SEVERIDADES.map((s) => `<option${h.severidad === s ? " selected" : ""}>${s}</option>`).join("");
    const limpio = (v) => (v === "—" ? "" : v || "");
    return `<h3>${esc(codigoDe(h))}${h.criterio.match(RX_COD) ? "" : ` · ${esc(tituloDe(h))}`}</h3>
      <div class="rt-form-grid rt-hall-form">
        <div class="rt-ancho"><label for="hdTitulo">Hallazgo (número y título)</label><input id="hdTitulo" maxlength="200" value="${esc(h.criterio)}"></div>
        <div class="rt-ancho"><label for="hdValor">Lo que dice el diseño</label><textarea id="hdValor" rows="2" maxlength="1200">${esc(limpio(h.valor))}</textarea></div>
        <div class="rt-ancho"><label for="hdLimite">Lo que corresponde</label><textarea id="hdLimite" rows="2" maxlength="1200">${esc(limpio(h.limite))}</textarea></div>
        <div class="rt-ancho"><label for="hdNorma">Norma o soporte</label><input id="hdNorma" maxlength="300" value="${esc(h.norma)}"></div>
        <div><label for="hdLit">${esc(esq().col)}</label><input id="hdLit" maxlength="80" value="${esc(h.literales)}"></div>
        <div><label for="hdSev">Severidad</label><select id="hdSev"><option value="">Sin clasificar</option>${sel}</select></div>
        <div class="rt-ancho"><label for="hdDetalle">Detalle y acción requerida</label><textarea id="hdDetalle" rows="5" maxlength="2000">${esc(h.nota)}</textarea></div>
      </div>
      <div class="rt-acciones"><button type="button" class="btn" data-hguardar="${esc(h.llave)}">Guardar cambios</button><button type="button" class="btn danger" data-quitar="${esc(h.llave)}">Quitar</button></div>
      <p class="rt-nota">Mantenga el número y el título entre revisiones: así AHÍNCO reconoce en la versión siguiente qué se cerró.</p>`;
  }
  function pintarHallazgos() {
    const verif = esVerificacion(proyecto), modo = modoDe(proyecto);
    const hall = hallazgos(proyecto, resultados), sup = supuestos({ ...proyecto, literales }, guardados);
    const sev = resumenSeveridad(hall);
    document.getElementById("tituloHall").textContent = modo.hallazgos;
    document.getElementById("introHall").textContent = verif
      ? `${hall.length ? `${hall.length} hallazgos${sev ? ` (${sev})` : ""}. Toque uno para ver el detalle y editarlo. ` : ""}Salen de dos fuentes: los que usted agrega a mano (formulario de abajo) y los criterios que no cumplen en los cálculos. Cada hallazgo marca los ${esq().plural} que cita. La tabla sale al inicio del informe PDF y Word.`
      : "Criterios que todavía no cumplen. Corríjalos en cada cálculo antes de entregar la memoria.";
    const nS = hall.filter(esSugerencia).length;
    if (!nS) hallFiltro = "todos";
    const vis = hall.filter((h) => hallFiltro === "todos" || (hallFiltro === "sug") === esSugerencia(h));
    if (!vis.some((h) => h.llave === hallSel)) hallSel = vis[0]?.llave ?? null;
    document.getElementById("tablaHall").innerHTML = hall.length
      ? `${nS ? `<div class="rt-hall-filtros">${[["todos", `Todos (${hall.length})`], ["cons", `Consideraciones (${hall.length - nS})`], ["sug", `Sugerencias (${nS})`]].map(([k, t]) => `<button type="button" data-filtro="${k}" class="${hallFiltro === k ? "activo" : ""}">${t}</button>`).join("")}</div>` : ""}
        <div class="rt-hall-panel">
          <div class="tabla-scroll"><table class="rt-tabla-lista rt-tabla-hall2"><colgroup><col style="width:72px"><col><col style="width:70px"><col style="width:22%"></colgroup>
            <thead><tr><th>N.º</th><th>Hallazgo</th><th>Sev.</th><th>${esc(esq().col)}</th></tr></thead>
            <tbody>${vis.map((h) => `<tr data-id="${esc(h.llave)}" class="${h.llave === hallSel ? "rt-fila-sel" : ""}"><td><b>${esc(codigoDe(h))}</b></td><td title="${esc(tituloDe(h))}">${esc(tituloDe(h))}</td><td>${h.severidad ? `<span class="rt-sev-chip rt-sev-chip-${esc(h.severidad)}">${esc(h.severidad)}</span>` : "—"}</td><td title="${esc(h.literales)}">${esc(h.literales || "—")}</td></tr>`).join("")}</tbody></table></div>
          <div class="card rt-hall-detalle" id="hallDetalle">${detalleHall(hall.find((h) => h.llave === hallSel))}</div>
        </div>`
      : `<p class="rt-vacio">✔ Todos los criterios verificados cumplen.</p>`;
    document.getElementById("introSup").textContent = verif
      ? "Valores marcados con «(S)» en los literales y en los cálculos: son supuestos de la interventoría y deben confirmarse con el contratista o el operador de red."
      : "Valores marcados con «(S)»: confírmelos antes de firmar la memoria.";
    document.getElementById("tablaSup").innerHTML = sup.length
      ? tablaHtml(["Origen", "Supuesto"], sup.map((s) => [esc(s.origen), esc(s.texto)]), "rt-tabla-sup")
      : `<p class="rt-vacio">No hay valores marcados con «(S)».</p>`;
  }

  // ---- textos libres del informe
  let textos = { ...(proyecto.textos || {}) };
  const estadoTextos = document.getElementById("estadoTextos");
  function pintarTextos() {
    document.getElementById("textosInforme").innerHTML = textosDe(esVerificacion(proyecto)).map((t) => `<div>
        <label for="tx-${t.clave}">${esc(t.titulo)}</label><small>${esc(t.guia)}</small>
        <textarea id="tx-${t.clave}" data-tx="${t.clave}" rows="4">${esc(textos[t.clave] || "")}</textarea></div>`).join("");
  }
  document.getElementById("textosInforme").addEventListener("input", (e) => {
    const k = e.target.dataset.tx;
    if (!k) return;
    textos[k] = e.target.value;
    estadoTextos.textContent = "● Cambios sin guardar"; estadoTextos.className = "rt-estado-guardado pendiente";
  });
  document.getElementById("guardarTextosBtn").addEventListener("click", async () => {
    try {
      await actualizarProyecto(proyecto.id, { textos }, ctx.user);
      proyecto.textos = { ...textos };
      estadoTextos.textContent = "Guardado"; estadoTextos.className = "rt-estado-guardado";
      // El concepto escrito a mano manda: si cambió la frase inicial, el veredicto la sigue.
      if (esVerificacion(proyecto)) { const v = veredictoDe({ textos }); if (v && v !== proyecto.veredicto) { await actualizarProyecto(proyecto.id, { veredicto: v }, ctx.user); proyecto.veredicto = v; } }
      pintarResumen();
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });

  // ---- documentos
  function pintarDocumentos() {
    document.getElementById("descPdf").textContent = esVerificacion(proyecto)
      ? `Informe de verificación: tabla de hallazgos al inicio y desarrollo por ${esq().nombre.toLowerCase()}.`
      : `Memoria de cálculo completa, organizada por ${esq().nombre.toLowerCase()}, lista para radicar.`;
    document.getElementById("estadoRadicado").textContent = proyecto.informeId
      ? `Radicado ${proyecto.radicado}: está en la lista del módulo Informes. Si corrigió algo de esta misma revisión, actualícelo; si es una revisión nueva del diseñador, radique un informe nuevo.`
      : "Toma el siguiente número RD del mismo consecutivo del módulo Informes y deja el informe en esa lista, desde donde también se descarga. Solo pueden radicar los administradores y coadministradores.";
    document.getElementById("actualizarRadicadoBtn").classList.toggle("hidden", !proyecto.informeId);
  }
  async function radicar(btn, actualizar) {
    limpiarAlerta(alerta);
    const pregunta = actualizar
      ? `¿Actualizar el informe ${proyecto.radicado} en Informes con el contenido actual del proyecto? Conserva el mismo radicado.`
      : `¿Radicar un informe nuevo en Informes? Se toma el siguiente número RD${proyecto.informeId ? ` (el ${proyecto.radicado} queda como estaba, para la revisión anterior)` : ""}.`;
    if (!confirm(pregunta)) return;
    btn.disabled = true;
    try {
      const { informeParaRadicar } = await import("./rt-memoria.js");
      const informe = await informeParaRadicar({ proyecto: { ...proyecto, literales }, resultados, guardados });
      const r = await radicarInforme(proyecto.id, informe, ctx.user, { informeId: actualizar ? proyecto.informeId : null });
      Object.assign(proyecto, { radicado: r.radicado, informeId: r.informeId });
      document.getElementById("dRadicado").value = r.radicado;
      // Cada emisión queda como versión fija en el historial (base para comparar la próxima versión del diseño).
      let guardada = true;
      try { await guardarVersion(proyecto.id, { ...proyecto, literales }, guardados, ctx.user, `${actualizar ? "Informe actualizado" : "Informe emitido"} ${r.radicado}${proyecto.versionDiseno ? ` · diseño ${proyecto.versionDiseno}` : ""}`, resumenV()); } catch (e) { console.error(e); guardada = false; }
      pintarDocumentos(); pintarResumen(); pintarVersiones();
      mostrarAlerta(alerta, `${actualizar ? `Informe ${r.radicado} actualizado en Informes.` : `Informe radicado como ${r.radicado}. Ya aparece en el módulo Informes.`} ${guardada ? "La revisión quedó guardada en el historial." : "No se pudo guardar la copia en el historial."}`, "success");
    } catch (err) {
      mostrarAlerta(alerta, err?.code?.includes("permission-denied") ? "Solo los administradores y coadministradores pueden radicar en Informes." : `No se pudo radicar: ${errorAmigable(err)}`);
    } finally { btn.disabled = false; }
  }
  document.getElementById("radicarBtn").addEventListener("click", (e) => radicar(e.currentTarget, false));
  document.getElementById("actualizarRadicadoBtn").addEventListener("click", (e) => radicar(e.currentTarget, true));
  const pendientesSinJustificar = () => esq().items.filter((l) => literales[l.l]?.aplica === "No" && !(literales[l.l]?.texto || "").trim()).map(esq().cod);
  async function generar(tipo, btn) {
    limpiarAlerta(alerta);
    // Una verificación solo documental (hallazgos de revisión y literales escritos, sin cálculos) también genera informe.
    const soloDocumental = (proyecto.hallazgosManuales || []).length || esq().items.some((l) => (literales[l.l]?.texto || "").trim());
    if (!Object.keys(resultados).length && !soloDocumental && tipo !== "excel" && tipo !== "verExcel") { mostrarAlerta(alerta, "Todavía no hay cálculos guardados en este proyecto."); return; }
    const sinJust = pendientesSinJustificar();
    if (tipo !== "verMemoria" && tipo !== "verExcel" && sinJust.length && !confirm(`Los ${esq().plural} ${sinJust.join(", ")} están marcados «No aplica» sin justificación (el RETIE exige mencionarla). ¿Generar de todas formas?`)) return;
    btn.disabled = true; btn.classList.add("generando");
    try {
      const datos = { proyecto: { ...proyecto, literales }, resultados, guardados };
      if (tipo === "verMemoria") {
        const [{ verPdf }, M] = await Promise.all([import("./rt-visor.js"), import("./rt-memoria.js")]);
        await verPdf({ titulo: `Vista previa — ${proyecto.nombre}`, generar: () => M.pdfMemoria(datos), nombre: M.nombreMemoria(datos), acciones: [{ texto: "⬇ Word", fn: () => M.descargarMemoria(datos, "word") }] });
      } else if (tipo === "verExcel") {
        const [{ verLibro }, X] = await Promise.all([import("./rt-visor.js"), import("./rt-excel.js")]);
        await verLibro(await X.construirLibro(datos), X.nombreExcel(datos));
      } else if (tipo === "excel") {
        const { descargarExcel } = await import("./rt-excel.js");
        await descargarExcel(datos);
      } else {
        const { descargarMemoria } = await import("./rt-memoria.js");
        await descargarMemoria(datos, tipo);
      }
    } catch (err) {
      console.error(err);
      mostrarAlerta(alerta, `No se pudo generar: ${errorAmigable(err)}`);
    } finally {
      btn.disabled = false; btn.classList.remove("generando");
    }
  }
  // ---- versiones: copias del proyecto para comparar, ver su memoria o restaurar
  let versiones = [];
  const actual = () => ({ proyecto: { ...proyecto, literales }, calculos: guardados });
  const hallazgosDe = (p, g) => hallazgos(p, calcularProyecto(p, g));
  const nombreV = (v) => `V${v.numero}${v.nota ? ` — ${v.nota}` : ""} (${fechaCorta(v.creadoEn)})`;
  const descargarJson = (obj, nombre) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
    a.download = nombre.replace(/[\\/:*?"<>|]/g, "-"); document.body.appendChild(a); a.click(); a.remove();
  };
  async function pintarVersiones() {
    const lista = document.getElementById("listaVersiones");
    try { versiones = await listarVersiones(proyecto.id); } catch (err) { lista.innerHTML = `<p class="alert error">${esc(errorAmigable(err))}</p>`; return; }
    const modo = modoDe(proyecto);
    document.getElementById("ultimaVersion").textContent = versiones.length ? nombreV(versiones[0]) : "Sin versiones guardadas";
    document.getElementById("tituloVersiones").textContent = esVerificacion(proyecto) ? "Historial de la revisión" : "Versiones guardadas";
    lista.innerHTML = versiones.length
      ? tablaHtml(["N.º", "Fecha", "Autor", "Nota", "Cálculos", modo.hallazgos, "Acciones"], versiones.map((v) => [`<b>V${v.numero}</b>`, esc(fechaCorta(v.creadoEn)), esc(v.creadoPor || ""), esc(v.nota || "—"), String(Object.keys(v.calculos || {}).length), String(v.resumen?.hallazgos ?? "—"),
        `<span class="rt-version-acciones"><button type="button" data-vcomp="${esc(v.id)}">Comparar con la actual</button><button type="button" data-vver="${esc(v.id)}">Ver memoria</button><button type="button" data-vexp="${esc(v.id)}">Exportar</button><button type="button" data-vres="${esc(v.id)}">Restaurar</button></span>`]), "rt-tabla-versiones")
      : '<p class="rt-vacio">Todavía no hay versiones guardadas.</p>';
    const opciones = ['<option value="actual">Estado actual</option>', ...versiones.map((v) => `<option value="${esc(v.id)}">${esc(nombreV(v))}</option>`)].join("");
    const a = document.getElementById("compA"), b = document.getElementById("compB");
    a.innerHTML = opciones; b.innerHTML = opciones;
    a.value = versiones[0]?.id || "actual"; b.value = "actual";
    pintarCompAnterior();
  }
  // Paso 3 de una revisión: cuando llegó una versión nueva del diseño, compara con la revisión guardada de la anterior.
  function pintarCompAnterior() {
    const card = document.getElementById("compAnterior");
    const base = esVerificacion(proyecto) && proyecto.versionDiseno ? versiones.find((v) => v.proyecto?.versionDiseno && v.proyecto.versionDiseno !== proyecto.versionDiseno) : null;
    card.classList.toggle("hidden", !base);
    if (!base) return;
    const h = compararVersiones(snapshot(base.id), actual(), { hallazgosDe }).hallazgos;
    const li = (xs) => `<ul>${xs.map((x) => `<li>${esc(x.criterio)}</li>`).join("")}</ul>`;
    card.innerHTML = `<div class="rt-card-cabeza"><h2>Frente a la ${esc(base.proyecto.versionDiseno)} (V${base.numero} del historial)</h2><a href="#informe" class="rt-link">Comparación completa →</a></div>
      <div class="rt-comp-kpis"><div class="rt-kpi ok"><div class="valor">${h.cerrados.length}</div><div class="etiqueta">Cerrados</div></div><div class="rt-kpi ${h.siguen.length ? "mal" : ""}"><div class="valor">${h.siguen.length}</div><div class="etiqueta">Siguen abiertos</div></div><div class="rt-kpi ${h.nuevos.length ? "mal" : ""}"><div class="valor">${h.nuevos.length}</div><div class="etiqueta">Nuevos</div></div></div>
      <p class="text-muted">Un hallazgo se cierra cuando lo quita de la lista (o el cálculo ya cumple); se reconoce por su número y título. Si solo se redujo, déjelo y ajuste el texto.</p>
      ${h.cerrados.length ? `<details><summary>Cerrados (${h.cerrados.length})</summary>${li(h.cerrados)}</details>` : ""}
      ${h.siguen.length ? `<details><summary>Siguen abiertos (${h.siguen.length})</summary>${li(h.siguen)}</details>` : ""}
      ${h.nuevos.length ? `<details open><summary>Nuevos (${h.nuevos.length})</summary>${li(h.nuevos)}</details>` : ""}`;
  }
  const snapshot = (vid) => (vid === "actual" ? actual() : (() => { const v = versiones.find((x) => x.id === vid); return { proyecto: { ...v.proyecto, id: proyecto.id }, calculos: v.calculos || {} }; })());
  const etiquetaDe = (vid) => (vid === "actual" ? "estado actual" : `V${versiones.find((x) => x.id === vid)?.numero}`);
  function pintarComparacion(aId, bId) {
    const r = compararVersiones(snapshot(aId), snapshot(bId), { hallazgosDe });
    const modo = modoDe(proyecto), cont = document.getElementById("resultadoComparacion");
    const lista = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
    const h = r.hallazgos;
    cont.innerHTML = `<p class="text-muted">De <b>${esc(etiquetaDe(aId))}</b> a <b>${esc(etiquetaDe(bId))}</b>.</p>
      <div class="rt-comp-kpis"><div class="rt-kpi"><div class="valor">${h.antes} → ${h.despues}</div><div class="etiqueta">${esc(modo.hallazgos)}</div></div><div class="rt-kpi ok"><div class="valor">${h.cerrados.length}</div><div class="etiqueta">Cerrados</div></div><div class="rt-kpi ${h.nuevos.length ? "mal" : ""}"><div class="valor">${h.nuevos.length}</div><div class="etiqueta">Nuevos</div></div><div class="rt-kpi"><div class="valor">${r.cambiados.length + r.agregados.length + r.quitados.length}</div><div class="etiqueta">Cálculos con cambios</div></div></div>
      ${h.cerrados.length ? `<div class="rt-comp-bloque"><h3 class="rt-comp-cerrado">✔ ${esc(modo.hallazgos)} cerrados</h3>${lista(h.cerrados.map((x) => `<b>${esc(x.calculo)}</b>: ${esc(x.criterio)} (${esc(x.valor)}; límite ${esc(x.limite)})`))}</div>` : ""}
      ${h.nuevos.length ? `<div class="rt-comp-bloque"><h3 class="rt-comp-nuevo">✖ ${esc(modo.hallazgos)} nuevos</h3>${lista(h.nuevos.map((x) => `<b>${esc(x.calculo)}</b>: ${esc(x.criterio)} (${esc(x.valor)}; límite ${esc(x.limite)})`))}</div>` : ""}
      ${h.siguen.length ? `<div class="rt-comp-bloque"><h3>Siguen abiertos (${h.siguen.length})</h3>${lista(h.siguen.map((x) => `${esc(x.calculo)}: ${esc(x.criterio)}`))}</div>` : ""}
      ${r.sinCambios ? '<p class="rt-vacio">No hay diferencias en los datos.</p>' : ""}
      ${r.proyecto.length ? `<div class="rt-comp-bloque"><h3>Datos del proyecto</h3>${tablaHtml(["Dato", "Antes", "Después"], r.proyecto.map((x) => [esc(x.campo), esc(x.antes), esc(x.despues)]))}</div>` : ""}
      ${r.literales.length ? `<div class="rt-comp-bloque"><h3>Literales</h3>${lista(r.literales.map((x) => `${esc(/^R\d/.test(x.literal) ? x.literal : `${x.literal})`)} ${esc(x.cambio)}`))}</div>` : ""}
      ${r.agregados.length ? `<div class="rt-comp-bloque"><h3>Cálculos agregados</h3>${lista(r.agregados.map(esc))}</div>` : ""}
      ${r.quitados.length ? `<div class="rt-comp-bloque"><h3>Cálculos quitados</h3>${lista(r.quitados.map(esc))}</div>` : ""}
      ${r.cambiados.map((c) => `<div class="rt-comp-bloque"><h3>${esc(c.titulo)}</h3>
        ${c.campos.length ? tablaHtml(["Dato", "Antes", "Después"], c.campos.map((x) => [esc(x.campo), esc(x.antes), esc(x.despues)])) : ""}
        ${c.tablas.map((t) => `<p><b>${esc(t.tabla)}</b>: ${t.antes} → ${t.despues} filas${t.celdas.length ? `; ${t.celdas.length} celda${t.celdas.length === 1 ? "" : "s"} cambiada${t.celdas.length === 1 ? "" : "s"}` : ""}.</p>${t.celdas.length ? tablaHtml(["Fila", "Columna", "Antes", "Después"], t.celdas.slice(0, 40).map((x) => [String(x.fila), esc(x.columna), esc(x.antes), esc(x.despues)])) : ""}`).join("")}</div>`).join("")}`;
  }
  document.getElementById("guardarVersionBtn").addEventListener("click", async (e) => {
    const btn = e.currentTarget; btn.disabled = true; limpiarAlerta(alerta);
    try {
      const n = await guardarVersion(proyecto.id, { ...proyecto, literales }, guardados, ctx.user, document.getElementById("notaVersion").value.trim(), { calculos: Object.keys(guardados).length, hallazgos: hallazgos(proyecto, resultados).length });
      document.getElementById("notaVersion").value = "";
      mostrarAlerta(alerta, `Versión V${n} guardada.`, "success");
      await pintarVersiones();
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); } finally { btn.disabled = false; }
  });
  const repintarTodo = () => { pintarHallazgos(); pintarResumen(); pintarLiterales(); pintarCompAnterior(); menuProyecto(ctx, { proyecto, guardados, resultados, activo: pasoActual || "hallazgos" }); };
  document.getElementById("tablaHall").addEventListener("click", async (e) => {
    const fila = e.target.closest("tr[data-id]");
    if (fila) { hallSel = fila.dataset.id; pintarHallazgos(); return; }
    const f = e.target.closest("[data-filtro]");
    if (f) { hallFiltro = f.dataset.filtro; pintarHallazgos(); return; }
    const g = e.target.closest("[data-hguardar]");
    if (g) {
      const llave = g.dataset.hguardar, v = (id) => document.getElementById(id)?.value.trim() ?? "";
      limpiarAlerta(alerta);
      try {
        if (llave.startsWith("manual|")) {
          if (!v("hdTitulo")) { mostrarAlerta(alerta, "El hallazgo debe tener título."); return; }
          const lista = (proyecto.hallazgosManuales || []).map((m) => (`manual|${m.id}` === llave ? { ...m, titulo: v("hdTitulo"), valor: v("hdValor"), limite: v("hdLimite"), norma: v("hdNorma"), literales: v("hdLit"), severidad: v("hdSev"), detalle: v("hdDetalle") } : m));
          await actualizarProyecto(proyecto.id, { hallazgosManuales: lista }, ctx.user);
          proyecto.hallazgosManuales = lista;
        } else {
          const notas = { ...(proyecto.notasHallazgos || {}) };
          if (v("hdNota")) notas[llave] = v("hdNota"); else delete notas[llave];
          await actualizarProyecto(proyecto.id, { notasHallazgos: notas }, ctx.user);
          proyecto.notasHallazgos = notas;
        }
        repintarTodo();
        mostrarAlerta(alerta, "Hallazgo guardado.", "success");
      } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
      return;
    }
    const b = e.target.closest("[data-quitar]");
    if (!b || !confirm("¿Quitar este hallazgo? Si es porque el diseñador lo corrigió, quedará como «cerrado» al comparar con la versión anterior.")) return;
    const lista = (proyecto.hallazgosManuales || []).filter((m) => `manual|${m.id}` !== b.dataset.quitar);
    try { await actualizarProyecto(proyecto.id, { hallazgosManuales: lista }, ctx.user); proyecto.hallazgosManuales = lista; hallSel = null; repintarTodo(); } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });
  document.getElementById("hallManualForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = (id) => document.getElementById(id).value.trim();
    const nuevoId = `m${Date.now().toString(36)}`;
    const lista = [...(proyecto.hallazgosManuales || []), { id: nuevoId, titulo: v("hmTitulo"), valor: v("hmValor"), limite: v("hmLimite"), norma: v("hmNorma"), literales: v("hmLit"), severidad: v("hmSev"), detalle: v("hmDetalle") }];
    try {
      await actualizarProyecto(proyecto.id, { hallazgosManuales: lista }, ctx.user);
      proyecto.hallazgosManuales = lista;
      e.target.reset();
      hallSel = `manual|${nuevoId}`; hallFiltro = "todos";
      repintarTodo();
      document.getElementById("hallDetalle")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      mostrarAlerta(alerta, "Hallazgo agregado.", "success");
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });
  document.getElementById("actualizarBtn").addEventListener("click", () => document.getElementById("actualizarArchivo").click());
  // Cargar un .ahinco.json en este trabajo. Si está vacío no se guarda copia (no tiene sentido una versión vacía);
  // si tiene datos, antes se guarda una copia en el historial.
  async function cargarArchivo(f) {
    limpiarAlerta(alerta);
    try {
      const json = JSON.parse(await f.text());
      const nuevos = validarImportacion(json);
      const nC = Object.keys(nuevos).length, nH = (json.proyecto.hallazgosManuales || []).length;
      const nL = Object.values(json.proyecto.literales || {}).filter((l) => (l?.texto || "").trim()).length;
      const vacio = proyectoVacio(), lo = `${nC} cálculo${nC === 1 ? "" : "s"}, ${nH} hallazgo${nH === 1 ? "" : "s"} y ${nL} ${esq().plural} escritos`;
      if (!confirm(vacio
        ? `Se cargará «${json.proyecto.nombre}»: ${lo}. ¿Continuar?`
        : `Este trabajo ya tiene ${Object.keys(guardados).length} cálculos y ${(proyecto.hallazgosManuales || []).length} hallazgos manuales. Se reemplazan por los del archivo «${json.proyecto.nombre}» (${lo}). Antes se guarda una copia del estado actual en el historial. ¿Continuar?`)) return;
      if (!vacio) await guardarVersion(proyecto.id, { ...proyecto, literales }, guardados, ctx.user, `Copia antes de cargar «${f.name}»`, resumenV());
      // Lo que el archivo no trae se limpia (hallazgos y notas); la versión del diseño, la fecha de recibo y el radicado se conservan.
      const p = { hallazgosManuales: [], notasHallazgos: {}, ...json.proyecto };
      ["radicado", "versionDiseno", "fechaRecepcion"].forEach((k) => { if (!String(p[k] ?? "").trim()) delete p[k]; });
      await restaurarVersion(proyecto.id, { proyecto: p, calculos: nuevos }, guardados, ctx.user);
      location.reload();
    } catch (err) { mostrarAlerta(alerta, err instanceof SyntaxError ? "El archivo no es un JSON válido." : errorAmigable(err)); }
  }
  document.getElementById("actualizarArchivo").addEventListener("change", (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (f) cargarArchivo(f);
  });
  document.getElementById("cargarRevisionBtn").addEventListener("click", () => document.getElementById("actualizarArchivo").click());
  const drop = document.getElementById("dropRevision");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("encima"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("encima"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("encima"); const f = e.dataTransfer.files[0]; if (f) cargarArchivo(f); });
  // Llegó una versión nueva del diseño: la revisión actual queda fija en el historial y el trabajo pasa a la nueva versión.
  document.getElementById("nuevaVersionBtn").addEventListener("click", async (e) => {
    const btn = e.currentTarget, est = estadosVerif();
    const vAct = proyecto.versionDiseno || "v01";
    if (!est.informe.hecho && !confirm(`Todavía no ha emitido el informe de la ${vAct}. Si sigue, la revisión queda guardada tal como está ahora. ¿Continuar?`)) return;
    const nueva = prompt(`¿Cómo se llama la versión nueva del diseño? (la que se revisó es la ${vAct})`, siguienteVersion(vAct));
    if (!nueva?.trim()) return;
    btn.disabled = true; limpiarAlerta(alerta);
    try {
      await guardarVersion(proyecto.id, { ...proyecto, literales, versionDiseno: vAct }, guardados, ctx.user, `Revisión de la ${vAct}${proyecto.radicado ? ` (informe ${proyecto.radicado})` : ""}`, resumenV());
      const anteriores = [...(proyecto.radicadosAnteriores || []), ...(proyecto.radicado ? [{ radicado: proyecto.radicado, informeId: proyecto.informeId || null, versionDiseno: vAct }] : [])];
      const d = new Date(), hoy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      await actualizarProyecto(proyecto.id, { versionDiseno: nueva.trim(), fechaRecepcion: hoy, radicado: "", informeId: null, veredicto: "", radicadosAnteriores: anteriores }, ctx.user);
      location.hash = "recibido"; location.reload();
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); btn.disabled = false; }
  });
  // Concepto: al elegir, se guarda y se ajusta la frase inicial del texto.
  document.getElementById("veredictos").addEventListener("change", async (e) => {
    const r = e.target.closest('input[name="veredicto"]');
    if (!r) return;
    const c = contexto();
    if (r.value === "conforme" && c.hall.some((h) => !esSugerencia(h)) && !confirm("Hay hallazgos por atender. ¿Marcar el diseño como «Conforme» de todas formas?")) { pintarVerif(); return; }
    textos = { ...textos, concepto: ajustarConcepto(textos.concepto, r.value) };
    try {
      await actualizarProyecto(proyecto.id, { veredicto: r.value, textos }, ctx.user);
      Object.assign(proyecto, { veredicto: r.value, textos: { ...textos } });
      estadoTextos.textContent = "Guardado"; estadoTextos.className = "rt-estado-guardado";
      pintarTextos(); pintarResumen();
    } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
  });
  document.getElementById("compararBtn").addEventListener("click", () => pintarComparacion(document.getElementById("compA").value, document.getElementById("compB").value));
  document.getElementById("listaVersiones").addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const v = versiones.find((x) => x.id === (b.dataset.vcomp || b.dataset.vver || b.dataset.vexp || b.dataset.vres));
    if (!v) return;
    limpiarAlerta(alerta);
    if (b.dataset.vcomp) { document.getElementById("compA").value = v.id; document.getElementById("compB").value = "actual"; pintarComparacion(v.id, "actual"); document.getElementById("resultadoComparacion").scrollIntoView({ behavior: "smooth" }); }
    if (b.dataset.vexp) descargarJson(exportarProyecto(v.proyecto, v.calculos || {}), `${proyecto.nombre} - V${v.numero}.ahinco.json`);
    if (b.dataset.vver) {
      try {
        const [{ verPdf }, M] = await Promise.all([import("./rt-visor.js"), import("./rt-memoria.js")]);
        const p = { ...v.proyecto, id: proyecto.id }, datos = { proyecto: p, resultados: calcularProyecto(p, v.calculos || {}), guardados: v.calculos || {} };
        await verPdf({ titulo: `Memoria de la versión V${v.numero}${v.nota ? ` — ${v.nota}` : ""}`, generar: () => M.pdfMemoria(datos), nombre: M.nombreMemoria(datos).replace(/\.pdf$/, ` - V${v.numero}.pdf`), acciones: [{ texto: "⬇ Word", fn: () => M.descargarMemoria(datos, "word") }] });
      } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); }
    }
    if (b.dataset.vres) {
      if (!confirm(`¿Restaurar la versión V${v.numero}? Los datos y cálculos actuales se reemplazan por los de esa versión; antes se guarda una copia del estado actual como versión nueva.`)) return;
      b.disabled = true;
      try {
        await guardarVersion(proyecto.id, { ...proyecto, literales }, guardados, ctx.user, `Copia automática antes de restaurar la V${v.numero}`, { calculos: Object.keys(guardados).length, hallazgos: hallazgos(proyecto, resultados).length });
        await restaurarVersion(proyecto.id, v, guardados, ctx.user);
        location.reload();
      } catch (err) { mostrarAlerta(alerta, errorAmigable(err)); b.disabled = false; }
    }
  });
  pintarVersiones();

  document.getElementById("verMemoriaBtn").addEventListener("click", (e) => generar("verMemoria", e.currentTarget));
  document.getElementById("verExcelBtn").addEventListener("click", (e) => generar("verExcel", e.currentTarget));
  document.getElementById("pdfBtn").addEventListener("click", (e) => generar("pdf", e.currentTarget));
  document.getElementById("wordBtn").addEventListener("click", (e) => generar("word", e.currentTarget));
  document.getElementById("excelBtn").addEventListener("click", (e) => generar("excel", e.currentTarget));
  document.getElementById("exportarBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(exportarProyecto({ ...proyecto, literales }, guardados), null, 1)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${String(proyecto.nombre || "proyecto").replace(/[\\/:*?"<>|]/g, "-").slice(0, 80)}.ahinco.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  });

  pintarEsquema(); pintarResumen(); pintarLiterales(); pintarTextos(); pintarHallazgos(); pintarDocumentos();
  mostrar();
}
