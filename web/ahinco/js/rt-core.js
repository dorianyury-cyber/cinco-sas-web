// Núcleo de AHÍNCO (web/ahinco/*): sesión, perfil, proyectos y cálculo
// encadenado entre módulos. Vive en el proyecto Firebase "cinco-sas" y usa
// el mismo ingreso de Cinco S.A.S. (cuenta propia o la de Cinco Conecta) y
// el perfil de la colección "empleados" (debe estar activo).
//
// Datos: rtProyectos/{id} (datos generales del proyecto) y
// rtProyectos/{id}/calculos/{clave} = { entradas, etiqueta?, actualizadoEn, actualizadoPor }.
// La clave es el id del módulo ("aislamiento") o, para repetir un cálculo
// en el mismo proyecto, el id con un número ("aislamiento-2", "aislamiento-3").
// La barrera real está en firestore.rules (match /rtProyectos).

import { signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc, serverTimestamp, query, orderBy, runTransaction } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { auth, db, obtenerPerfil } from "../../js/control/firebase-control.js";
import { CALCULOS } from "./rt-calculos.js";
import { MODULOS, entradasPorDefecto, tablasFaltantes } from "./rt-modulos.js";

export { auth, db };
export const NOMBRE_APP = "AHÍNCO";
const CLAVE_TEMA = "ip-theme";

// Anchos de columna proporcionales al contenido real (encabezado y celdas), como
// calcularAnchosColumna() de los informes: las columnas cortas (Resultado, Valor) no
// ocupan lo mismo que las de texto largo (Criterio, Norma). Devuelve el <colgroup> con
// data-ancho (%); aplicarAnchos() lo pasa a estilo después de insertar el HTML (CSP).
export function colgroupProporcional(encabezados, filas, { min = 6, max = 45 } = {}) {
  const largo = (v) => String(v ?? "").replace(/<[^>]*>/g, "").length;
  const palabra = (v) => Math.max(0, ...String(v ?? "").replace(/<[^>]*>/g, "").split(/[\s/]+/).map((x) => x.length));
  // Lineal hasta 14 caracteres (columnas cortas: Valor, Resultado) y comprimido en textos largos.
  const peso = (n) => (n <= 14 ? n : 14 + Math.sqrt(n - 14) * 3);
  const pesos = encabezados.map((h, j) => {
    const celdas = filas.map((f) => largo(f[j])).sort((a, b) => a - b);
    const p80 = celdas.length ? celdas[Math.min(celdas.length - 1, Math.floor(celdas.length * 0.8))] : 0;
    const minPalabra = Math.max(palabra(h) * 1.2, ...filas.map((f) => palabra(f[j]))); // la palabra más larga no se parte
    return Math.max(minPalabra + 2, peso(p80) + 2, 4);
  });
  const total = pesos.reduce((s, x) => s + x, 0) || 1;
  let pct = pesos.map((x) => Math.min(max, Math.max(min, (x / total) * 100)));
  const suma = pct.reduce((s, x) => s + x, 0);
  pct = pct.map((x) => (x / suma) * 100);
  return `<colgroup>${pct.map((x) => `<col data-ancho="${x.toFixed(1)}">`).join("")}</colgroup>`;
}
export function aplicarAnchos(raiz) {
  raiz.querySelectorAll("col[data-ancho]").forEach((col) => { col.style.width = `${col.dataset.ancho}%`; });
}

export function esc(texto) {
  return String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
export function fechaCorta(v) {
  const d = v?.toDate ? v.toDate() : v ? new Date(v) : null;
  return d && !isNaN(d) ? d.toLocaleDateString("es-CO", { year: "numeric", month: "short", day: "2-digit" }) : "—";
}
export function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function mostrarAlerta(el, texto, tipo = "error") { if (el) { el.textContent = texto; el.className = `alert ${tipo}`; } }
export function limpiarAlerta(el) { if (el) { el.textContent = ""; el.className = "alert"; } }
export function errorAmigable(err) {
  const code = err?.code || "";
  if (code.includes("permission-denied")) return "No tienes permiso para esta acción.";
  if (code.includes("unavailable")) return "Sin conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
  return err?.message || "Ocurrió un error inesperado.";
}

// ---------------------------------------------------------------- tema claro / oscuro (compartido con Interventoría PRO)
(function iniciarTema() {
  let tema = "light";
  try { tema = localStorage.getItem(CLAVE_TEMA) || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"); } catch (e) { /* sin almacenamiento */ }
  document.documentElement.setAttribute("data-theme", tema);
  const crear = () => {
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "theme-toggle"; btn.title = "Cambiar modo claro/oscuro";
    const pintar = () => { btn.textContent = document.documentElement.getAttribute("data-theme") === "dark" ? "☀️" : "🌙"; };
    pintar();
    btn.addEventListener("click", () => {
      const nuevo = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nuevo);
      try { localStorage.setItem(CLAVE_TEMA, nuevo); } catch (e) { /* sin almacenamiento */ }
      pintar();
    });
    document.body.appendChild(btn);
  };
  if (document.body) crear(); else document.addEventListener("DOMContentLoaded", crear);
})();

// ---------------------------------------------------------------- sesión
function esperarUsuario() {
  return new Promise((resolve) => { const c = onAuthStateChanged(auth, (u) => { c(); resolve(u); }); });
}
export async function cerrarSesion() {
  await signOut(auth);
  window.location.href = "index.html";
}
export async function iniciarPagina() {
  const user = await esperarUsuario();
  if (!user) { window.location.href = "index.html"; return null; }
  const perfil = await obtenerPerfil(user.email);
  // Entran el administrador y los empleados activos con el permiso «AHÍNCO» marcado en
  // Empleados (las reglas de Firestore exigen lo mismo).
  const autorizado = perfil?.estado === "activo" && (perfil.rol === "admin" || perfil.autorizadoAhinco === true);
  if (!autorizado) {
    document.documentElement.classList.remove("rt-preparando");
    const motivo = !perfil || perfil.estado !== "activo"
      ? "Tu cuenta no tiene un perfil activo en Cinco S.A.S. Pídele a un administrador que te registre en Empleados."
      : "Tu cuenta no tiene autorización para ingresar a AHÍNCO. Pídele a un administrador que marque el permiso «AHÍNCO» en Empleados.";
    document.body.innerHTML = `<div class="auth-page"><div class="auth-card"><h1>${NOMBRE_APP}</h1><p class="text-muted">${motivo}</p><button type="button" class="btn" id="salirSinAcceso">Cerrar sesión</button></div></div>`;
    document.getElementById("salirSinAcceso").addEventListener("click", cerrarSesion);
    return null;
  }
  const btn = document.getElementById("logoutBtn");
  if (btn) btn.addEventListener("click", cerrarSesion);
  const quien = document.getElementById("rtUsuario");
  if (quien) quien.textContent = perfil.nombre || user.email;
  document.documentElement.classList.remove("rt-preparando");
  return { user, perfil, esAdmin: perfil.rol === "admin" };
}

// ---------------------------------------------------------------- proyectos
const col = () => collection(db, "rtProyectos");
export async function listarProyectos() {
  const snap = await getDocs(query(col(), orderBy("actualizadoEn", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export async function leerProyecto(id) {
  const snap = await getDoc(doc(db, "rtProyectos", id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}
export async function crearProyecto(datos, user) {
  const ref = await addDoc(col(), { ...datos, creadoPor: user.email, creadoEn: serverTimestamp(), actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
  return ref.id;
}
export async function actualizarProyecto(id, datos, user) {
  await updateDoc(doc(db, "rtProyectos", id), { ...datos, actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
}
export async function eliminarProyecto(id) {
  const calc = await getDocs(collection(db, "rtProyectos", id, "calculos"));
  for (const d of calc.docs) await deleteDoc(d.ref);
  const vers = await getDocs(collection(db, "rtProyectos", id, "versiones"));
  for (const d of vers.docs) await deleteDoc(d.ref);
  await deleteDoc(doc(db, "rtProyectos", id));
}
export async function leerCalculos(id) {
  const snap = await getDocs(collection(db, "rtProyectos", id, "calculos"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
}
export async function guardarCalculo(id, clave, entradas, user, etiqueta = "") {
  await setDoc(doc(db, "rtProyectos", id, "calculos", clave), { entradas, etiqueta, actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
  await updateDoc(doc(db, "rtProyectos", id), { actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
}

// ---------------------------------------------------------------- versiones
// Copia inmutable del proyecto (datos, literales y cálculos) con número, nota, autor y fecha.
export async function listarVersiones(id) {
  const snap = await getDocs(query(collection(db, "rtProyectos", id, "versiones"), orderBy("numero", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((x, y) => (y.numero || 0) - (x.numero || 0));
}
export async function guardarVersion(id, proyecto, guardados, user, nota = "", resumen = {}) {
  const previas = await listarVersiones(id);
  const numero = Math.max(0, ...previas.map((v) => Number(v.numero) || 0)) + 1;
  const copia = exportarProyecto(proyecto, guardados);
  await addDoc(collection(db, "rtProyectos", id, "versiones"), { numero, nota: String(nota || "").slice(0, 300), proyecto: copia.proyecto, calculos: copia.calculos, resumen, creadoPor: user.email, creadoEn: serverTimestamp() });
  return numero;
}
// Reemplaza los datos y los cálculos del proyecto por los de una versión.
export async function restaurarVersion(id, version, guardadosActuales, user) {
  const datos = Object.fromEntries(CAMPOS_PROYECTO.filter((k) => version.proyecto?.[k] !== undefined).map((k) => [k, version.proyecto[k]]));
  for (const clave of Object.keys(guardadosActuales)) if (!version.calculos?.[clave]) await deleteDoc(doc(db, "rtProyectos", id, "calculos", clave));
  for (const [clave, c] of Object.entries(version.calculos || {})) await setDoc(doc(db, "rtProyectos", id, "calculos", clave), { entradas: c.entradas, etiqueta: c.etiqueta || "", actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
  await updateDoc(doc(db, "rtProyectos", id), { ...datos, actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
}

// ---------------------------------------------------------------- exportar / importar
// Archivo JSON con los datos del proyecto y todos sus cálculos, para pasar
// un proyecto entre personas o cargar uno preparado por fuera.
const FORMATO = "ahinco-proyecto";
const CAMPOS_PROYECTO = ["nombre", "modo", "cliente", "ubicacion", "altitud", "tempAmbiente", "tipoDiseno", "alcance", "descripcion", "autorDiseno", "documentosRevisados", "disenador", "matricula", "radicado", "literales", "textos", "notasHallazgos", "hallazgosManuales", "versionDiseno", "fechaRecepcion", "veredicto"];
export function exportarProyecto(proyecto, guardados) {
  const datos = Object.fromEntries(CAMPOS_PROYECTO.filter((k) => proyecto[k] !== undefined).map((k) => [k, proyecto[k]]));
  const calculos = Object.fromEntries(Object.entries(guardados).map(([k, v]) => [k, { entradas: v.entradas, etiqueta: v.etiqueta || "" }]));
  return { formato: FORMATO, version: 1, exportado: new Date().toISOString(), proyecto: datos, calculos };
}
export function validarImportacion(json) {
  // Los informes del módulo Informes también son .json: decirlo claro, porque se confunden fácil.
  if (json && !json.formato && (json.tipoInforme || Array.isArray(json.bloques))) throw new Error("Ese archivo es un informe para el módulo Informes de Cinco SAS, no un proyecto de AHÍNCO. En AHÍNCO se cargan los archivos que terminan en «.ahinco.json».");
  if (!json || json.formato !== FORMATO) throw new Error("El archivo no es un proyecto de AHÍNCO. En AHÍNCO se cargan los archivos que terminan en «.ahinco.json».");
  if (!json.proyecto?.nombre) throw new Error("El proyecto del archivo no tiene nombre.");
  const calculos = json.calculos || {};
  for (const [k, v] of Object.entries(calculos)) {
    if (!/^[A-Za-z]+(-\d+)?$/.test(k) || !MODULOS[moduloDe(k)]) throw new Error(`Cálculo desconocido en el archivo: «${k}».`);
    if (!v || typeof v.entradas !== "object") throw new Error(`El cálculo «${k}» no tiene datos de entrada.`);
  }
  return calculos;
}
export async function importarProyecto(json, user) {
  const calculos = validarImportacion(json);
  const datos = Object.fromEntries(CAMPOS_PROYECTO.filter((k) => json.proyecto[k] !== undefined).map((k) => [k, json.proyecto[k]]));
  const id = await crearProyecto({ literales: {}, ...datos }, user);
  for (const [k, v] of Object.entries(calculos)) {
    await setDoc(doc(db, "rtProyectos", id, "calculos", k), { entradas: v.entradas, etiqueta: String(v.etiqueta || ""), actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
  }
  return { id, n: Object.keys(calculos).length };
}

// ---------------------------------------------------------------- radicar en Informes (SGC)
// El informe de verificación queda en la colección «informes» con radicado
// RD-año-NNN, tomado del MISMO contador que usa el módulo Informes
// (contadores/informe_RD_{año}, ver PREFIJO_TIPO en js/control/informes.js),
// así no se repiten radicados entre las dos herramientas. Firestore no admite
// arreglos anidados: las filas de tabla se guardan como {celdas: [...]}, igual
// que Informes. Los gráficos generados en el momento (data:) no se guardan.
const PREFIJO_RD = "RD";
function bloquesParaGuardar(bloques) {
  return bloques.map((b) => {
    if (b.tipo === "tabla") return { ...b, filas: b.filas.map((f) => ({ celdas: f })) };
    if (b.tipo === "imagen" && String(b.url || "").startsWith("data:")) return { tipo: "parrafo", texto: `<i>[${esc(b.nombre || "Gráfico")}: ver la memoria generada en AHÍNCO]</i>` };
    return b;
  });
}
// informe: { titulo, portada, mes, fecha, firmaNombre, firmaCargo, bloques }.
// Con informeId actualiza ese informe (mismo radicado); sin él toma un radicado nuevo.
export async function radicarInforme(proyectoId, informe, user, { informeId = null } = {}) {
  const bloques = bloquesParaGuardar(informe.bloques);
  if (JSON.stringify(bloques).length > 900000) throw new Error("El informe es demasiado grande para guardarlo en Informes (límite de Firestore). Descárguelo en PDF desde AHÍNCO.");
  const datos = {
    titulo: informe.titulo, tipoInforme: "revisionDisenos", portada: informe.portada || "oscura",
    mes: informe.mes || null, fecha: informe.fecha || null,
    firmaNombre: informe.firmaNombre || "", firmaCargo: informe.firmaCargo || "", bloques,
    contratoId: null, contratoCodigo: null, contratoNombre: null, contratoCliente: informe.contratoCliente || null,
    contratoNumero: null, contratoSupervisor: null, contratoFechaInicio: null, contratoFechaFin: null,
    origen: "ahinco", proyectoId,
    actualizadoEn: serverTimestamp(), actualizadoPor: user.email
  };
  if (informeId) {
    const ref = doc(db, "informes", informeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("El informe radicado ya no existe en Informes; radique uno nuevo.");
    await updateDoc(ref, datos);
    return { radicado: snap.data().radicado, informeId };
  }
  const anio = new Date().getFullYear();
  const contadorRef = doc(db, "contadores", `informe_${PREFIJO_RD}_${anio}`);
  const informeRef = doc(collection(db, "informes"));
  let radicado;
  await runTransaction(db, async (tx) => {
    const c = await tx.get(contadorRef);
    const siguiente = c.exists() ? c.data().siguiente : 1;
    radicado = `${PREFIJO_RD}-${anio}-${String(siguiente).padStart(3, "0")}`;
    tx.set(contadorRef, { siguiente: siguiente + 1 });
    tx.set(informeRef, { ...datos, radicado, anio, consecutivo: siguiente, creadoPor: user.email, creadoEn: serverTimestamp() });
    tx.update(doc(db, "rtProyectos", proyectoId), { radicado, informeId: informeRef.id, actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
  });
  return { radicado, informeId: informeRef.id };
}

export async function eliminarCalculo(id, clave, user) {
  await deleteDoc(doc(db, "rtProyectos", id, "calculos", clave));
  await updateDoc(doc(db, "rtProyectos", id), { actualizadoPor: user.email, actualizadoEn: serverTimestamp() });
}

// ---------------------------------------------------------------- instancias de un módulo
export const moduloDe = (clave) => String(clave).split("-")[0];
const numeroDe = (clave) => Number(String(clave).split("-")[1] || 1);
// Claves guardadas de un módulo, en orden (la base primero).
export function clavesDe(m, guardados) {
  return Object.keys(guardados).filter((k) => moduloDe(k) === m).sort((a, b) => numeroDe(a) - numeroDe(b));
}
export function nuevaClave(m, guardados) {
  const ns = clavesDe(m, guardados).map(numeroDe);
  return ns.length ? `${m}-${Math.max(...ns) + 1}` : m;
}
export const tituloCalculo = (r) => `${MODULOS[r.modulo].titulo}${r.etiqueta ? ` — ${r.etiqueta}` : ""}`;

// ---------------------------------------------------------------- cálculo encadenado
// Orden con dependencias: el transformador usa la demanda del cuadro de
// cargas y el cortocircuito usa los datos del transformador.
export const ORDEN_MODULOS = ["riesgoElectrico", "cargas", "nivelTension", "conductores", "conductorEconomico", "regulacion", "canalizaciones", "transformador", "trafoPotencia", "cortocircuito", "armonicos", "cableMT", "coordinacion", "arcoElectrico", "malla", "rayos", "apantallamiento", "aislamiento", "distancias", "camposEM", "mecanico", "fvArreglo", "fvProduccion", "fvConductores", "fvConexion", "unifilar", "iluminacion"];

export function calcularModulo(id, entradas, proyecto, ctx = {}) {
  const faltan = tablasFaltantes(id, entradas);
  if (faltan.length) return { sinDatos: true, resumen: [], tablas: [], pasos: [], verificaciones: [], conclusion: `Sin datos: agregue al menos una fila en ${faltan.map((f) => `«${f}»`).join(" y ")} para calcular.` };
  try {
    return CALCULOS[id](entradas, proyecto, ctx);
  } catch (err) {
    console.error(id, err);
    return { error: err.message || String(err), resumen: [], tablas: [], pasos: [], verificaciones: [], conclusion: "No se pudo calcular con los datos ingresados." };
  }
}

// guardados: { clave: { entradas, etiqueta } }. Calcula todos los cálculos
// guardados, en el orden de dependencias (o, si se pide, los módulos sin
// guardar con sus valores de ejemplo). El resultado queda por clave, con
// r.modulo, r.clave y r.etiqueta. Los módulos siguientes reciben las salidas
// del primer cálculo de cada módulo (ctx[modulo]).
export function calcularProyecto(proyecto, guardados, { incluirEjemplos = false, sobrescribir = {} } = {}) {
  const ctx = {}, res = {};
  for (const id of ORDEN_MODULOS) {
    let claves = [...new Set([...clavesDe(id, guardados), ...Object.keys(sobrescribir).filter((k) => moduloDe(k) === id)])].sort((a, b) => numeroDe(a) - numeroDe(b));
    if (!claves.length && incluirEjemplos) claves = [id];
    for (const clave of claves) {
      const entradas = sobrescribir[clave] || guardados[clave]?.entradas || entradasPorDefecto(id);
      const r = calcularModulo(id, entradas, proyecto, ctx);
      Object.assign(r, { modulo: id, clave, etiqueta: guardados[clave]?.etiqueta || "" });
      if (r.salidas && !ctx[id]) ctx[id] = r.salidas;
      if (r.salidas) (ctx[`${id}Todos`] ||= []).push(r.salidas); // todas las instancias (p. ej. un cortocircuito por tablero)
      res[clave] = r;
    }
  }
  return res;
}

export function estadoModulo(r) {
  if (!r) return { texto: "Sin datos", clase: "muted" };
  if (r.error) return { texto: "Error", clase: "danger" };
  if (r.sinDatos) return { texto: "Sin datos", clase: "muted" };
  const v = r.verificaciones || [];
  if (!v.length) return { texto: "Calculado", clase: "ok" };
  const fallan = v.filter((x) => x.cumple === false).length;
  return fallan ? { texto: `No cumple (${fallan})`, clase: "danger" } : { texto: "Cumple", clase: "ok" };
}

export const modulosPorArea = (area) => ORDEN_MODULOS.filter((id) => MODULOS[id].area === area);
