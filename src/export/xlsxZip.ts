/** Minimal Office Open XML .xlsx zipper (stored / no compression) with styles. */

export function colName(i: number): string {
  let n = i;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function u16(n: number): Uint8Array {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, n, true);
  return b;
}
function u32(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Named cell styles used by Statement Desk workbooks. */
export type XlsxStyle =
  | "default"
  | "title"
  | "subtitle"
  | "section"
  | "colHeader"
  | "label"
  | "labelIndent"
  | "money"
  | "moneyBold"
  | "moneyTotal"
  | "moneyNet"
  | "totalLabel"
  | "netLabel"
  | "note"
  | "meta"
  | "footer";

export type RichCell = {
  v: string | number | null | undefined;
  s?: XlsxStyle;
};

export type CellInput = string | number | null | undefined | RichCell;

export type SheetSpec = {
  name: string;
  /** 2D grid. Plain values stay unstyled; use `{ v, s }` for formatting. */
  rows: CellInput[][];
  /** Column widths in Excel character units. */
  cols?: number[];
  /** Merge ranges like `A1:C1`. */
  merges?: string[];
};

const STYLE_ORDER: XlsxStyle[] = [
  "default",
  "title",
  "subtitle",
  "section",
  "colHeader",
  "label",
  "labelIndent",
  "money",
  "moneyBold",
  "moneyTotal",
  "moneyNet",
  "totalLabel",
  "netLabel",
  "note",
  "meta",
  "footer",
];

const STYLE_INDEX = Object.fromEntries(STYLE_ORDER.map((k, i) => [k, i])) as Record<
  XlsxStyle,
  number
>;

function stylesXml(): string {
  // fonts: 0 default, 1 title bold, 2 section bold white, 3 bold, 4 muted, 5 net bold green-ish ink
  // fills: 0 none, 1 gray125 (required), 2 navy section, 3 header gray, 4 total soft, 5 net soft green
  // borders: 0 none, 1 hair bottom, 2 medium top+bottom for totals
  // numFmts: 164 = currency
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/>
  </numFmts>
  <fonts count="6">
    <font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="16"/><color rgb="FF212326"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF212326"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="12"/><color rgb="FF1E7A14"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="6">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0F2F5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F5F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF8EB"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FFD9DDE5"/></bottom><diagonal/></border>
    <border><left/><right/><top style="medium"><color rgb="FF212326"/></top><bottom style="medium"><color rgb="FF212326"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="${STYLE_ORDER.length}">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment indent="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="164" fontId="3" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="164" fontId="5" fillId="5" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;
}

function normalizeCell(input: CellInput): { v: string | number | null; s: XlsxStyle } {
  if (input !== null && typeof input === "object" && "v" in input) {
    return { v: input.v ?? null, s: input.s ?? "default" };
  }
  if (input === undefined) return { v: null, s: "default" };
  return { v: input, s: "default" };
}

function sheetXml(spec: SheetSpec): string {
  const rows = spec.rows;
  const sheetRows = rows
    .map((cells, r) => {
      const cxml = cells
        .map((raw, c) => {
          const { v, s } = normalizeCell(raw);
          if (v === null || v === "") {
            // Still emit styled empty cells so section fills span columns when merged/padded.
            if (s === "default") return "";
            const ref = colName(c) + (r + 1);
            return `<c r="${ref}" s="${STYLE_INDEX[s]}"/>`;
          }
          const ref = colName(c) + (r + 1);
          const styleAttr = s === "default" ? "" : ` s="${STYLE_INDEX[s]}"`;
          if (typeof v === "number" && Number.isFinite(v)) {
            return `<c r="${ref}"${styleAttr}><v>${v}</v></c>`;
          }
          return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t>${xmlEscape(String(v))}</t></is></c>`;
        })
        .join("");
      const ht =
        r === 0 && cells.some((c) => normalizeCell(c).s === "title")
          ? ` ht="24" customHeight="1"`
          : "";
      return `<row r="${r + 1}"${ht}>${cxml}</row>`;
    })
    .join("");

  const colsXml =
    spec.cols && spec.cols.length
      ? `<cols>${spec.cols
          .map(
            (w, i) =>
              `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`,
          )
          .join("")}</cols>`
      : "";

  const merges = spec.merges ?? [];
  const mergeXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges
        .map((ref) => `<mergeCell ref="${xmlEscape(ref)}"/>`)
        .join("")}</mergeCells>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}<sheetData>${sheetRows}</sheetData>${mergeXml}</worksheet>`;
}

function zipStore(files: { name: string; data: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.data);
    const crc = crc32(data);
    const local = concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name,
      data,
    ]);
    const central = concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(data.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = concat(centrals);
  const end = concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return concat([...locals, centralDir, end]);
}

/** Build an editable multi-sheet .xlsx workbook. */
export function buildXlsxWorkbook(sheets: SheetSpec[]): Uint8Array {
  if (sheets.length === 0) throw new Error("Workbook needs at least one sheet");
  const safeNames = sheets.map((s, i) => {
    const n = s.name.replace(/[\\/*?:\[\]]/g, " ").trim().slice(0, 31) || `Sheet${i + 1}`;
    return n;
  });

  const sheetFiles = sheets.map((s, i) => ({
    name: `xl/worksheets/sheet${i + 1}.xml`,
    data: sheetXml(s),
  }));

  const workbookSheets = safeNames
    .map((name, i) => `<sheet name="${xmlEscape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${safeNames
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join("")}<Relationship Id="rId${safeNames.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const overrides = sheetFiles
    .map(
      (f) =>
        `<Override PartName="/${f.name}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides}</Types>`;

  return zipStore([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: wbRels },
    { name: "xl/styles.xml", data: stylesXml() },
    ...sheetFiles,
  ]);
}
