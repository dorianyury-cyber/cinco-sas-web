// Flujo por pasos de una revisión (web/ahinco/js/rt-pasos.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ajustarConcepto, veredictoDe, siguienteVersion, estadoPasos, pasoSiguiente, pasoDeLista } from "../../web/ahinco/js/rt-pasos.js";

test("la frase del concepto se pone o se cambia al inicio del texto", () => {
  assert.equal(ajustarConcepto("", "condicional"), "CONFORME CON CONSIDERACIONES PENDIENTES.");
  assert.equal(ajustarConcepto("CONFORME CON CONSIDERACIONES PENDIENTES. La versión 01 cumple.", "noConforme"), "NO CONFORME. La versión 01 cumple.");
  assert.equal(ajustarConcepto("No conforme: falta todo.", "conforme"), "CONFORME. falta todo.");
});
test("el veredicto guardado manda; si no hay, se lee del texto", () => {
  assert.equal(veredictoDe({ textos: { concepto: "CONFORME CON CONSIDERACIONES PENDIENTES. x" } }), "condicional");
  assert.equal(veredictoDe({ textos: { concepto: "NO CONFORME. x" } }), "noConforme");
  assert.equal(veredictoDe({ veredicto: "", textos: { concepto: "CONFORME. x" } }), "");
  assert.equal(veredictoDe({ textos: { concepto: "Sin frase" } }), "");
});
test("versión siguiente del diseño", () => {
  assert.equal(siguienteVersion("v01"), "v02");
  assert.equal(siguienteVersion("Rev. 9"), "Rev. 10");
  assert.equal(siguienteVersion(""), "v02");
});
test("paso siguiente de una revisión", () => {
  const p = { modo: "verificacion", autorDiseno: "X", documentosRevisados: "Y", literales: {}, textos: {} };
  assert.equal(pasoSiguiente(estadoPasos(p, { hall: [], calcs: [], listos: 3, nItems: 24 })), "revision");
  assert.equal(pasoSiguiente(estadoPasos(p, { hall: [{}], calcs: [], listos: 24, nItems: 24 })), "concepto");
  assert.equal(pasoSiguiente(estadoPasos({ ...p, textos: { concepto: "CONFORME. ok" } }, { hall: [{}], calcs: [], listos: 24, nItems: 24 })), "informe");
  assert.equal(pasoDeLista({ ...p, radicado: "RD-2026-012" }), "✓ Informe RD-2026-012");
  assert.equal(pasoDeLista({ modo: "verificacion", literales: {} }), "Paso 1 de 5 · Diseño recibido");
});
