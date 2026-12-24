// Flujo por pasos de una revisión (proyecto de verificación de interventoría):
// ① Diseño recibido → ② Revisión → ③ Hallazgos → ④ Concepto → ⑤ Informe.
// Cada paso muestra una o varias secciones de proyecto.html. Sin Firebase:
// lo usan la página del proyecto, la lista de inicio y las pruebas en Node.
import { esquemaDe } from "./rt-literales.js";

export const PASOS = [
  { id: "recibido", titulo: "Diseño recibido", sub: "Datos y archivos" },
  { id: "revision", titulo: "Revisión", sub: "Literales y cálculos" },
  { id: "hallazgos", titulo: "Hallazgos", sub: "Qué debe corregir" },
  { id: "concepto", titulo: "Concepto", sub: "Conforme o no" },
  { id: "informe", titulo: "Informe", sub: "Emitir y radicar" }
];
export const ID_PASOS = PASOS.map((p) => p.id);
// Secciones (data-seccion) que se ven en cada paso, en el orden de la página.
export const SECCIONES_PASO = {
  recibido: ["datos", "recibido"],
  revision: ["calculos", "literales"],
  hallazgos: ["hallazgos"],
  concepto: ["concepto", "textos"],
  informe: ["documentos", "versiones"]
};
// Enlaces viejos (#datos, #literales…) llevan al paso que los contiene.
export const PASO_DE_SECCION = { datos: "recibido", literales: "revision", calculos: "revision", textos: "concepto", documentos: "informe", versiones: "informe", hallazgos: "hallazgos" };

export const VEREDICTOS = [
  { valor: "conforme", titulo: "Conforme", frase: "CONFORME", desc: "El diseño cumple; puede entregarse a satisfacción." },
  { valor: "condicional", titulo: "Conforme con consideraciones pendientes", frase: "CONFORME CON CONSIDERACIONES PENDIENTES", desc: "Cumple en lo sustancial; el diseñador atiende las consideraciones antes de la entrega a satisfacción." },
  { valor: "noConforme", titulo: "No conforme", frase: "NO CONFORME", desc: "Debe corregirse y presentarse de nuevo." }
];
const PATRON_FRASE = /^\s*(NO CONFORME|CONFORME CON CONSIDERACIONES PENDIENTES|CONFORME)\b[.:]?\s*/i;

// Veredicto guardado o, si nunca se eligió (proyectos cargados de un archivo), el que dice el texto del concepto.
export function veredictoDe(p) {
  if (p?.veredicto !== undefined) return p.veredicto || "";
  const m = String(p?.textos?.concepto || "").match(PATRON_FRASE);
  if (!m) return "";
  const f = m[1].toUpperCase();
  return f === "NO CONFORME" ? "noConforme" : f.startsWith("CONFORME CON") ? "condicional" : "conforme";
}
// Pone (o cambia) la frase del veredicto al inicio del texto del concepto.
export function ajustarConcepto(texto, veredicto) {
  const v = VEREDICTOS.find((x) => x.valor === veredicto);
  const resto = String(texto || "").replace(PATRON_FRASE, "");
  return v ? `${v.frase}. ${resto}`.trimEnd() : resto;
}

// «v01» → «v02»; «Rev. 3» → «Rev. 4»; sin número → «v02».
export function siguienteVersion(actual) {
  const m = String(actual || "").match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return "v02";
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, "0")}${m[3]}`;
}

// Estado de cada paso. ctx: { hall, calcs, listos, nItems } calculados por la página.
export function estadoPasos(p, { hall = [], calcs = [], listos = 0, nItems = 0 } = {}) {
  const ver = veredictoDe(p), concepto = (p.textos?.concepto || "").trim();
  const emitido = !!(p.informeId || String(p.radicado || "").trim());
  return {
    recibido: p.autorDiseno && p.documentosRevisados
      ? { hecho: true, estado: `${p.versionDiseno ? `${p.versionDiseno} · ` : ""}autor y documentos registrados` }
      : { hecho: false, estado: "Falta el autor del diseño o los documentos recibidos" },
    revision: { hecho: nItems > 0 && listos === nItems, estado: `${listos} de ${nItems} ${esquemaDe(p).plural} · ${calcs.length} cálculo${calcs.length === 1 ? "" : "s"}` },
    hallazgos: { hecho: hall.length > 0 || (nItems > 0 && listos === nItems && calcs.length > 0), estado: hall.length ? `${hall.length} registrado${hall.length === 1 ? "" : "s"}` : "Ninguno todavía" },
    concepto: { hecho: !!(ver && concepto), estado: ver ? VEREDICTOS.find((v) => v.valor === ver).titulo : "Sin concepto" },
    informe: { hecho: emitido, estado: emitido ? `Radicado ${p.radicado}` : "Sin emitir" }
  };
}
export const pasoSiguiente = (estados) => ID_PASOS.find((id) => !estados[id].hecho) || "informe";

// Para la lista de inicio, solo con el documento del proyecto (sin cálculos):
// «Paso 3 de 5 · Hallazgos» o «✓ Informe RD-2026-012».
export function pasoDeLista(p) {
  const e = esquemaDe(p), lit = p.literales || {};
  const listos = e.items.filter((l) => (lit[l.l]?.texto || "").trim()).length;
  const hall = p.hallazgosManuales || [];
  const est = estadoPasos(p, { hall, calcs: [], listos, nItems: e.items.length });
  // Sin cálculos a la vista: los literales escritos bastan para dar la revisión por avanzada.
  if (hall.length) est.revision.hecho = est.revision.hecho || listos > 0;
  if (est.informe.hecho) return `✓ Informe ${p.radicado || "emitido"}`;
  const id = pasoSiguiente(est), i = ID_PASOS.indexOf(id);
  return `Paso ${i + 1} de 5 · ${PASOS[i].titulo}`;
}
