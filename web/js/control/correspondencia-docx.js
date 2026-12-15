// Genera la misma carta en Word (.docx), para cuando el PDF automático no
// deja el acomodo de imágenes como se necesita y hace falta ajustarlo a
// mano (cambiar tamaño/posición de una foto, por ejemplo).
//
// Depende de la librería docx autoalojada en web/js/vendor/docx.iife.js
// (script clásico, no módulo, por eso queda en window.docx).

import { parsearHtmlARuns } from "./texto-rico.js";

const NAVY_HEX = "1F2732";
const MUTED_HEX = "5C6570";
import { firmaGuardada, ajustesFirma, FIRMA_SOLAPE } from "./firma-local.js";
const LOGO_URL = "../assets/img/logo.png";

// Código y versión del formato en blanco, tal como quedó registrado en el
// Listado Maestro de Documentos (documentos.html, área AC — Actividades) —
// mismo criterio que en correspondencia-pdf.js, actualizar los dos si
// cambia la versión.
const CODIGO_FORMATO = "AC-FOR-001";
const VERSION_FORMATO = "1";
// [r,g,b] (como los usa jsPDF/canvas) a hex sin "#" (como lo pide docx).
function rgbAHexDocx(rgb) {
  if (!rgb) return undefined;
  return rgb.map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Convierte el HTML de un bloque de texto (ver web/js/control/texto-rico.js) a párrafos de docx con
// negrilla/cursiva/color, un párrafo por cada línea del HTML con su alineación (centrado, derecha,
// justificado) — así un documento propio subido en Word conserva sus títulos centrados. A diferencia de
// correspondencia-pdf.js no hace falta partir en palabras: Word envuelve el texto solo. Recibe window.docx
// porque esa librería no es un módulo importable.
// mantenerConSiguiente: si detrás viene una tabla, la última línea con texto
// (normalmente su título) y lo que sigue quedan «conservar con el siguiente»
// para que Word no deje el título solo al final de la hoja.
function parrafosParaDocx(docx, html, tamano, mantenerConSiguiente = false) {
  const { Paragraph, TextRun, AlignmentType } = docx;
  const ALINEAR = { center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };
  const parrafos = [];
  let actual = [];
  let alineacion = "";
  const cerrar = () => {
    parrafos.push({ alignment: ALINEAR[alineacion], runs: actual });
    actual = [];
    alineacion = "";
  };
  parsearHtmlARuns(html).forEach((run) => {
    if (run.salto) { alineacion = alineacion || run.alineacion || ""; cerrar(); return; }
    alineacion = alineacion || run.alineacion || "";
    actual.push({
      text: run.texto,
      size: tamano,
      ...(run.negrita ? { bold: true } : {}),
      ...(run.cursiva ? { italics: true } : {}),
      ...(run.color ? { color: rgbAHexDocx(run.color) } : {})
    });
  });
  if (actual.length) cerrar();
  const ultimoConTexto = parrafos.map((p, i) => (p.runs.some((o) => String(o.text || "").trim()) ? i : -1)).filter((i) => i >= 0).pop() ?? -1;
  // Títulos (todo en negrilla, o numerados que arrancan en negrilla y son
  // breves): «conservar con el siguiente», como en el PDF y las normas APA.
  const esTitulo = (p) => {
    const conTexto = p.runs.filter((o) => String(o.text || "").trim());
    if (!conTexto.length) return false;
    const texto = p.runs.map((o) => o.text).join("").trim();
    return texto.length <= 160 && (conTexto.every((o) => o.bold) || (conTexto[0].bold && /^\d+(\.\d+)*\.?\s/.test(texto)));
  };
  return parrafos.map((p, i) => new Paragraph({
    alignment: p.alignment,
    widowControl: true, // sin líneas viudas ni huérfanas
    ...((mantenerConSiguiente && ultimoConTexto >= 0 && i >= ultimoConTexto) || esTitulo(p) ? { keepNext: true, keepLines: true } : {}),
    children: p.runs.map((o) => new TextRun(o))
  }));
}

const PX_POR_MM = 96 / 25.4;
const MARGEN_MM = 20;
const ANCHO_UTIL_MM = 215.9 - MARGEN_MM * 2; // carta (Letter) menos márgenes

function cargarImagenParaDocx(url, colorFondo, formatoSalida, type) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Solo hace falta pedir CORS para URLs remotas (Storage) — pedirlo para
    // blob:/data: locales a veces hace que la carga falle sin necesidad.
    if (/^https?:/.test(url)) img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (colorFondo) { // sin color de fondo (la firma) se conserva la transparencia
        ctx.fillStyle = colorFondo;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) { reject(new Error("No se pudo procesar la imagen")); return; }
        blob.arrayBuffer().then((buffer) => resolve({ buffer, ancho: img.naturalWidth, alto: img.naturalHeight, type }));
      }, formatoSalida, 0.9);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function formatearFechaLarga(fechaISO) {
  const fecha = fechaISO ? new Date(fechaISO + "T12:00:00") : new Date();
  return fecha.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
}

// Párrafo con la firma digital según los ajustes de quien la cargó (alto y si va montada). Montada: la imagen
// flota detrás del texto en un párrafo más bajo que ella, así la línea «____» (o el nombre) que sigue queda
// escrita encima de su parte inferior, como en el PDF.
async function parrafoFirmaDocx(centrada) {
  const {
    Paragraph, ImageRun, AlignmentType, HorizontalPositionRelativeFrom, HorizontalPositionAlign,
    VerticalPositionRelativeFrom, TextWrappingType
  } = window.docx;
  const url = firmaGuardada();
  if (!url) return null;
  const { alto, sobreLinea } = ajustesFirma();
  const f = await cargarImagenParaDocx(url, null, "image/png", "png");
  const altoPx = Math.round(alto * PX_POR_MM);
  const anchoPx = Math.min(Math.round(ANCHO_UTIL_MM * PX_POR_MM), Math.round(altoPx * (f.ancho / f.alto)));
  const transformation = { width: anchoPx, height: Math.round(anchoPx * (f.alto / f.ancho)) };
  if (!sobreLinea) {
    return new Paragraph({ alignment: centrada ? AlignmentType.CENTER : undefined, children: [new ImageRun({ data: f.buffer, transformation, type: "png" })] });
  }
  return new Paragraph({
    spacing: { line: Math.round(alto * (1 - FIRMA_SOLAPE) * 56.7), lineRule: "exact", before: 0, after: 0 },
    children: [new ImageRun({
      data: f.buffer, transformation, type: "png",
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.MARGIN, align: centrada ? HorizontalPositionAlign.CENTER : HorizontalPositionAlign.LEFT },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PARAGRAPH, offset: 0 },
        wrap: { type: TextWrappingType.NONE },
        behindDocument: true,
        allowOverlap: true
      }
    })]
  });
}

function sinBordes() {
  const { BorderStyle } = window.docx;
  const nada = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  return { top: nada, bottom: nada, left: nada, right: nada, insideHorizontal: nada, insideVertical: nada };
}

export async function generarCartaDocxBlob(datos) {
  const {
    Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
    ShadingType, WidthType, Header, Footer, AlignmentType, PageNumber, VerticalAlign
  } = window.docx;

  // ---- encabezado: banda navy con el logo (igual criterio que el PDF: el
  // logo tiene el texto en blanco, pensado para fondo oscuro) ----
  let celdaLogo = [new Paragraph({ children: [] })];
  try {
    const logo = await cargarImagenParaDocx(LOGO_URL, `#${NAVY_HEX}`, "image/png", "png");
    const altoLogoPx = Math.round(16 * PX_POR_MM);
    const anchoLogoPx = Math.round(altoLogoPx * (logo.ancho / logo.alto));
    celdaLogo = [new Paragraph({ children: [new ImageRun({ data: logo.buffer, transformation: { width: anchoLogoPx, height: altoLogoPx }, type: "png" })] })];
  } catch (e) {
    // Sin logo si no carga — la carta se genera igual.
  }

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: sinBordes(),
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: NAVY_HEX, color: "auto" },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 150, bottom: 150, left: 200, right: 200 },
          children: celdaLogo
        }),
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: NAVY_HEX, color: "auto" },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 150, bottom: 150, left: 200, right: 200 },
          children: [
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "CINCO S.A.S.", bold: true, color: "FFFFFF", size: 24 })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "Construcción, Ingeniería y Consultoría S.A.S.", color: "C7CCD3", size: 15 })] }),
            new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "NIT. 900.338.346-1", color: "C7CCD3", size: 15 })] })
          ]
        })
      ]
    })]
  });

  // ---- pie de página: dirección a la izquierda, radicado/página a la derecha ----
  const footerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: sinBordes(),
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 60, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({ children: [new TextRun({ text: "Cinco S.A.S.", bold: true, color: NAVY_HEX, size: 15 })] }),
              new Paragraph({ children: [new TextRun({ text: "Calle 17 #47-21 B/Villa Café, Neiva (Huila) · gerencia.cincoltda@hotmail.com · Tel: 8768430", color: MUTED_HEX, size: 13 })] })
            ]
          }),
          new TableCell({
            width: { size: 40, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [new TextRun({ text: `cincosas.com.co · Formato ${CODIGO_FORMATO} · Versión ${VERSION_FORMATO}`, color: MUTED_HEX, size: 13 })]
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: `Radicado ${datos.radicado} · Página `, color: MUTED_HEX, size: 13 }),
                  new TextRun({ children: [PageNumber.CURRENT], color: MUTED_HEX, size: 13 }),
                  new TextRun({ text: " de ", color: MUTED_HEX, size: 13 }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], color: MUTED_HEX, size: 13 })
                ]
              })
            ]
          })
        ]
      })
    ]
  });

  // ---- cuerpo: radicado/fecha, destinatario, asunto ----
  // Documento propio (Word subido tal cual): sin «Señores»/asunto/cierre — solo membrete, radicado y pie.
  const esDocumento = datos.modo === "documento";
  const cuerpo = [
    new Paragraph({ children: [new TextRun({ text: `Radicado: ${datos.radicado}`, color: MUTED_HEX, size: 17 })] }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: `${datos.ciudad || "Neiva"}, ${formatearFechaLarga(datos.fecha)}`, color: MUTED_HEX, size: 17 })]
    }),
    new Paragraph({ text: "" })
  ];
  if (!esDocumento) cuerpo.push(
    new Paragraph({ children: [new TextRun({ text: "Señores", bold: true, color: NAVY_HEX, size: 21 })] }),
    ...(datos.destinatario || "").split("\n").filter(Boolean).map(
      (linea) => new Paragraph({ children: [new TextRun({ text: linea, size: 21 })] })
    ),
    new Paragraph({ text: "" }),
    new Paragraph({ children: [new TextRun({ text: `Asunto: ${datos.asunto || ""}`, bold: true, color: NAVY_HEX, size: 20 })] }),
    new Paragraph({ text: "" })
  );

  // ---- bloques (texto/imagen), en el mismo orden que en el editor ----
  const bloques = datos.bloques && datos.bloques.length
    ? datos.bloques
    : [{ tipo: "texto", texto: datos.cuerpo || "" }];

  for (const [iBloque, bloque] of bloques.entries()) {
    if (bloque.tipo === "firma") {
      // Firma digital sobre la línea de firma del documento (centrada si esa línea lo está).
      const sig = bloques[iBloque + 1];
      const centrada = sig && sig.tipo === "texto" && /rt-al-center|text-align:\s*center/.test(sig.texto || "");
      let parrafo = null;
      try { parrafo = await parrafoFirmaDocx(centrada); } catch (e) { /* sin imagen: queda el espacio para firmar a mano */ }
      if (parrafo) cuerpo.push(parrafo);
      else { cuerpo.push(new Paragraph({ text: "" })); cuerpo.push(new Paragraph({ text: "" })); }
      continue;
    }
    if (bloque.tipo === "imagen") {
      try {
        const img = await cargarImagenParaDocx(bloque.url, "#ffffff", "image/jpeg", "jpg");
        let anchoPx = Math.round(ANCHO_UTIL_MM * PX_POR_MM);
        let altoPx = Math.round(anchoPx * (img.alto / img.ancho));
        // Igual que el PDF: centrada y hasta media hoja útil (antes 90 mm a la izquierda).
        const altoMaximoPx = Math.round(112 * PX_POR_MM);
        if (altoPx > altoMaximoPx) { altoPx = altoMaximoPx; anchoPx = Math.round(altoPx * (img.ancho / img.alto)); }
        cuerpo.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [new ImageRun({ data: img.buffer, transformation: { width: anchoPx, height: altoPx }, type: "jpg" })]
        }));
        cuerpo.push(new Paragraph({ text: "" }));
      } catch (e) {
        // Antes esto fallaba en silencio — ahora queda visible que algo no
        // cargó, en vez de que el documento se vea "completo" sin estarlo.
        cuerpo.push(new Paragraph({
          children: [new TextRun({ text: "⚠ No se pudo cargar esta imagen al generar el documento.", italics: true, color: "B23434", size: 19 })]
        }));
        cuerpo.push(new Paragraph({ text: "" }));
      }
      continue;
    }
    if (bloque.tipo === "tabla") {
      const filasT = (bloque.filas || []).map((f) => (Array.isArray(f) ? f : (f && f.celdas) || [])).filter((f) => f.length);
      if (filasT.length) {
        const nCols = Math.max(...filasT.map((f) => f.length));
        const nFilas = filasT.length;
        // Mismo formato que el PDF (ver medidasTabla en correspondencia-pdf.js):
        // combinadas, centrado, negrilla, color, anchos fijados y filas de encabezado.
        const merges = (bloque.merges || []).filter((m) => m && m.fila < nFilas && m.col < nCols).map((m) => ({ ...m, filas: Math.min(m.filas, nFilas - m.fila), cols: Math.min(m.cols, nCols - m.col) }));
        const mergeEn = (r, c) => merges.find((m) => r >= m.fila && r < m.fila + m.filas && c >= m.col && c < m.col + m.cols) || null;
        const enLista = (lista, r, c) => (lista || []).some((x) => x.fila === r && x.col === c);
        const nEnc = nFilas > 1 ? Math.max(1, Math.min(Number(bloque.filasEncabezado) || 1, nFilas - 1)) : 1;
        const conCentrados = Array.isArray(bloque.centrados);
        const columnaCorta = Array.from({ length: nCols }, (_, c) => filasT.slice(nEnc).every((f) => String(f[c] ?? "").length <= 18));
        const colorDe = (r, c) => { const x = (bloque.coloresCelda || []).find((k) => k.fila === r && k.col === c); const m = x && /^#?([0-9a-f]{6})$/i.exec(x.color || ""); return m ? m[1].toUpperCase() : null; };
        // Ancho de cada columna: el fijado en el editor o, si no, proporcional al texto más largo (mínimo razonable).
        const manuales = Array.isArray(bloque.anchosColumna) && bloque.anchosColumna.length >= nCols && bloque.anchosColumna.slice(0, nCols).every((x) => Number(x) > 0) ? bloque.anchosColumna.slice(0, nCols).map(Number) : null;
        const pesos = manuales || Array.from({ length: nCols }, (_, c) => Math.min(40, Math.max(6, ...filasT.map((f, r) => { const m = mergeEn(r, c); return m && m.cols > 1 ? 0 : Math.max(...String(f[c] ?? "").split("\n").map((l) => l.length)); }))));
        const totalTw = Math.round(ANCHO_UTIL_MM * 56.7), suma = pesos.reduce((a, b) => a + b, 0);
        const colTw = pesos.map((p) => Math.round(totalTw * p / suma));
        const borde = { style: "single", size: 4, color: "B9BFC9" };
        cuerpo.push(new Table({
          width: { size: totalTw, type: WidthType.DXA }, columnWidths: colTw,
          rows: filasT.map((f, r) => new TableRow({
            // Las filas de datos pueden continuar en la hoja siguiente (como el PDF); el encabezado no.
            tableHeader: r < nEnc, cantSplit: r < nEnc,
            children: Array.from({ length: nCols }, (_, c) => c).filter((c) => { const m = mergeEn(r, c); return !m || (m.fila === r && m.col === c); }).map((c) => {
              const m = mergeEn(r, c);
              const enc = r < nEnc;
              const centrar = enc || (conCentrados ? enLista(bloque.centrados, r, c) : columnaCorta[c]);
              const medio = enc || enLista(bloque.centradosVertical, r, c) || !conCentrados;
              const negrita = enc || enLista(bloque.negritas, r, c);
              const color = enc ? "FFFFFF" : colorDe(r, c) || "14161A";
              return new TableCell({
                width: { size: m ? colTw.slice(c, c + m.cols).reduce((s, x) => s + x, 0) : colTw[c], type: WidthType.DXA },
                ...(m && m.cols > 1 ? { columnSpan: m.cols } : {}),
                ...(m && m.filas > 1 ? { rowSpan: m.filas } : {}),
                verticalAlign: medio ? VerticalAlign.CENTER : VerticalAlign.TOP,
                margins: { top: 50, bottom: 50, left: 80, right: 80 },
                borders: { top: borde, bottom: borde, left: borde, right: borde },
                shading: enc ? { type: ShadingType.CLEAR, fill: NAVY_HEX, color: "auto" } : r % 2 === 0 ? { type: ShadingType.CLEAR, fill: "F5F6F8", color: "auto" } : undefined,
                // El encabezado queda «conservar con el siguiente»: Word no lo deja solo al final de la hoja.
                children: String(f[c] ?? "").split("\n").map((linea) => new Paragraph({
                  keepNext: enc || undefined,
                  alignment: centrar ? AlignmentType.CENTER : AlignmentType.LEFT,
                  children: [new TextRun({ text: linea, bold: negrita, color, size: 17 })]
                }))
              });
            })
          }))
        }));
        cuerpo.push(new Paragraph({ text: "" }));
      }
      continue;
    }
    const antesDeTabla = bloques[iBloque + 1]?.tipo === "tabla";
    cuerpo.push(...parrafosParaDocx(window.docx, bloque.texto, 21, antesDeTabla));
    cuerpo.push(new Paragraph({ text: "", keepNext: antesDeTabla || undefined }));
  }

  // ---- cierre y firma ---- (un documento propio ya trae la suya: ver el bloque "firma")
  if (!esDocumento) {
  cuerpo.push(new Paragraph({ children: [new TextRun({ text: "Cordialmente,", size: 21 })] }));
  let parrafoFirma = null;
  try { parrafoFirma = await parrafoFirmaDocx(false); } catch (e) { /* sin imagen: queda el espacio para firmar a mano */ }
  if (parrafoFirma) cuerpo.push(parrafoFirma);
  else { cuerpo.push(new Paragraph({ text: "" })); cuerpo.push(new Paragraph({ text: "" })); }
  cuerpo.push(new Paragraph({ children: [new TextRun({ text: datos.firmaNombre || "", bold: true, size: 21 })] }));
  // Un párrafo por renglón del cargo (cargo, matrícula, especialización…).
  String(datos.firmaCargo || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .forEach((l) => cuerpo.push(new Paragraph({ keepNext: true, children: [new TextRun({ text: l, size: 19 })] })));
  cuerpo.push(new Paragraph({ children: [new TextRun({ text: "Cinco S.A.S.", size: 19 })] }));
  // Firmantes adicionales (ver correspondencia-pdf.js): debajo, con espacio para firmar a mano.
  for (const f of (Array.isArray(datos.firmantesAdicionales) ? datos.firmantesAdicionales : []).filter((x) => x && x.nombre)) {
    cuerpo.push(new Paragraph({ text: "" }), new Paragraph({ text: "" }), new Paragraph({ text: "" }));
    cuerpo.push(new Paragraph({ children: [new TextRun({ text: f.nombre, bold: true, size: 21 })] }));
    String(f.cargo || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      .forEach((l) => cuerpo.push(new Paragraph({ children: [new TextRun({ text: l, size: 19 })] })));
    cuerpo.push(new Paragraph({ children: [new TextRun({ text: "Cinco S.A.S.", size: 19 })] }));
  }
  }

  const documento = new Document({
    sections: [{
      properties: {
        page: {
          size: { width: 12240, height: 15840 }, // carta (Letter)
          margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 340, footer: 340 }
        }
      },
      headers: { default: new Header({ children: [headerTable] }) },
      footers: { default: new Footer({ children: [footerTable] }) },
      children: cuerpo
    }]
  });

  return Packer.toBlob(documento);
}

export async function descargarCartaDocx(datos) {
  const blob = await generarCartaDocxBlob(datos);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${datos.radicado}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
