import zlib from 'zlib';
import { BadRequestError } from '../errors/appError';

export interface ParsedSheetResult {
  headers: string[];
  rows: Record<string, any>[];
}

interface ZipEntry {
  fileName: string;
  compressionMethod: number;
  compressedSize: number;
  localHeaderOffset: number;
}

const BUILTIN_DATE_FORMAT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47,
]);

/**
 * Decodes standard XML character entities.
 */
function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(?:amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-fA-F]+));/g,
    (match, dec, hex) => {
      if (dec) return String.fromCodePoint(parseInt(dec, 10));
      if (hex) return String.fromCodePoint(parseInt(hex, 16));
      switch (match) {
        case '&amp;':
          return '&';
        case '&lt;':
          return '<';
        case '&gt;':
          return '>';
        case '&quot;':
          return '"';
        case '&apos;':
          return "'";
        default:
          return match;
      }
    }
  );
}

/**
 * Normalizes an Excel/CSV header name into snake_case matching database columns.
 */
export function normalizeHeader(header: string): string {
  return header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Converts an Excel column reference (e.g. "A", "Z", "AA") to a 0-based index.
 */
function columnLettersToIndex(letters: string): number {
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

/**
 * Converts an Excel 1900-system serial date number to a 'YYYY-MM-DD HH:mm:ss' UTC string.
 */
export function excelSerialToTimestamp(serial: number): string {
  // Excel treats 1900 as a leap year; epoch offset from 1899-12-30 to 1970-01-01 is 25569 days.
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const date = new Date(utcMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(
    date.getUTCHours()
  )}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/**
 * Reads ZIP central directory entries from a Buffer.
 */
function readZipDirectory(buffer: Buffer): Map<string, ZipEntry> {
  if (buffer.length < 22) {
    throw new BadRequestError('Uploaded file is not a valid XLSX archive.');
  }

  // Search backwards for End of Central Directory signature (0x06054b50)
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new BadRequestError('Uploaded file is not a valid XLSX archive.');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  const entries = new Map<string, ZipEntry>();
  let offset = cdOffset;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new BadRequestError('Corrupt XLSX archive: invalid ZIP central directory.');
    }

    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const fileNameLength = buffer.readUInt16LE(offset + 28);
    const extraFieldLength = buffer.readUInt16LE(offset + 30);
    const fileCommentLength = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    const fileName = buffer.toString('utf8', offset + 46, offset + 46 + fileNameLength);

    entries.set(fileName, {
      fileName,
      compressionMethod,
      compressedSize,
      localHeaderOffset,
    });

    offset += 46 + fileNameLength + extraFieldLength + fileCommentLength;
  }

  return entries;
}

/**
 * Extracts and decompresses a single file from a ZIP buffer.
 */
function extractZipEntry(buffer: Buffer, entry: ZipEntry): Buffer {
  const lhOffset = entry.localHeaderOffset;
  if (lhOffset + 30 > buffer.length || buffer.readUInt32LE(lhOffset) !== 0x04034b50) {
    throw new BadRequestError(`Corrupt XLSX archive: invalid local header for ${entry.fileName}.`);
  }

  const fileNameLength = buffer.readUInt16LE(lhOffset + 26);
  const extraFieldLength = buffer.readUInt16LE(lhOffset + 28);
  const dataStart = lhOffset + 30 + fileNameLength + extraFieldLength;
  const compressedData = buffer.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.compressionMethod === 0) {
    return compressedData;
  }
  if (entry.compressionMethod === 8) {
    return zlib.inflateRawSync(compressedData);
  }

  throw new BadRequestError(`Unsupported compression method (${entry.compressionMethod}) in XLSX file.`);
}

/**
 * Extracts shared strings from xl/sharedStrings.xml.
 */
function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;

  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const siBody = siMatch[1];
    let combined = '';
    let tMatch: RegExpExecArray | null;
    tRegex.lastIndex = 0;
    while ((tMatch = tRegex.exec(siBody)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }

  return strings;
}

/**
 * Detects which cellXf style indices correspond to Excel date formats.
 */
function parseDateStyleIndices(stylesXml: string): Set<number> {
  const dateStyleIndices = new Set<number>();
  const customDateFormats = new Set<number>();

  const numFmtsMatch = /<numFmts\b[^>]*>([\s\S]*?)<\/numFmts>/.exec(stylesXml);
  if (numFmtsMatch) {
    const numFmtRegex = /<numFmt\b([^>]*?)\/>/g;
    let match: RegExpExecArray | null;
    while ((match = numFmtRegex.exec(numFmtsMatch[1])) !== null) {
      const attrs = match[1];
      const idMatch = /numFmtId="(\d+)"/.exec(attrs);
      const codeMatch = /formatCode="([^"]*)"/.exec(attrs);
      if (idMatch && codeMatch) {
        const cleanedCode = codeMatch[1]
          .replace(/\[[^\]]*\]/g, '')
          .replace(/"[^"]*"/g, '');
        if (/[ymd]/i.test(cleanedCode)) {
          customDateFormats.add(parseInt(idMatch[1], 10));
        }
      }
    }
  }

  const cellXfsMatch = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  if (cellXfsMatch) {
    const xfRegex = /<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
    let idx = 0;
    let match: RegExpExecArray | null;
    while ((match = xfRegex.exec(cellXfsMatch[1])) !== null) {
      const numFmtMatch = /numFmtId="(\d+)"/.exec(match[1]);
      if (numFmtMatch) {
        const numFmtId = parseInt(numFmtMatch[1], 10);
        if (BUILTIN_DATE_FORMAT_IDS.has(numFmtId) || customDateFormats.has(numFmtId)) {
          dateStyleIndices.add(idx);
        }
      }
      idx++;
    }
  }

  return dateStyleIndices;
}

/**
 * Resolves the path of the first worksheet inside the XLSX archive.
 */
function resolveFirstSheetPath(entries: Map<string, ZipEntry>, buffer: Buffer): string {
  const workbookEntry = entries.get('xl/workbook.xml');
  const relsEntry = entries.get('xl/_rels/workbook.xml.rels');

  if (workbookEntry && relsEntry) {
    const workbookXml = extractZipEntry(buffer, workbookEntry).toString('utf8');
    const relsXml = extractZipEntry(buffer, relsEntry).toString('utf8');

    const sheetMatch = /<sheet\b[^>]*?\br:id="([^"]+)"/.exec(workbookXml);
    if (sheetMatch) {
      const rId = sheetMatch[1];
      const relRegex = new RegExp(`<Relationship\\b[^>]*?Id="${rId}"[^>]*?>`, 'i');
      const relMatch = relRegex.exec(relsXml);
      if (relMatch) {
        const targetMatch = /Target="([^"]+)"/.exec(relMatch[0]);
        if (targetMatch) {
          let target = targetMatch[1].replace(/^(\.?\/)+/, '');
          if (!target.startsWith('xl/')) {
            target = `xl/${target}`;
          }
          if (entries.has(target)) {
            return target;
          }
        }
      }
    }
  }

  if (entries.has('xl/worksheets/sheet1.xml')) {
    return 'xl/worksheets/sheet1.xml';
  }

  for (const key of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(key)) {
      return key;
    }
  }

  throw new BadRequestError('No worksheet found in the uploaded XLSX file.');
}

/**
 * Parses an XLSX buffer into normalized headers and row objects.
 */
export function parseXlsxBuffer(buffer: Buffer): ParsedSheetResult {
  const entries = readZipDirectory(buffer);

  const sharedStringsEntry = entries.get('xl/sharedStrings.xml');
  const sharedStrings = sharedStringsEntry
    ? parseSharedStrings(extractZipEntry(buffer, sharedStringsEntry).toString('utf8'))
    : [];

  const stylesEntry = entries.get('xl/styles.xml');
  const dateStyleIndices = stylesEntry
    ? parseDateStyleIndices(extractZipEntry(buffer, stylesEntry).toString('utf8'))
    : new Set<number>();

  const sheetPath = resolveFirstSheetPath(entries, buffer);
  const sheetXml = extractZipEntry(buffer, entries.get(sheetPath)!).toString('utf8');

  const rawRows: any[][] = [];
  const rowRegex = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowContent = rowMatch[2];
    if (!rowContent) continue;
    const rowValues: any[] = [];
    let currentCol = 0;

    let cellMatch: RegExpExecArray | null;
    cellRegex.lastIndex = 0;
    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] || '';

      const refMatch = /\br="([A-Z]+)\d+"/.exec(attrs);
      const colIndex = refMatch ? columnLettersToIndex(refMatch[1]) : currentCol;
      currentCol = colIndex + 1;

      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : 'n';

      const styleMatch = /\bs="(\d+)"/.exec(attrs);
      const styleIdx = styleMatch ? parseInt(styleMatch[1], 10) : -1;

      let value: any = null;

      if (cellType === 'inlineStr') {
        const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
        let combined = '';
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(body)) !== null) {
          combined += decodeXmlEntities(tMatch[1]);
        }
        value = combined;
      } else {
        const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
        if (vMatch) {
          const rawVal = vMatch[1];
          if (cellType === 's') {
            const strIndex = parseInt(rawVal, 10);
            value = sharedStrings[strIndex] ?? '';
          } else if (cellType === 'b') {
            value = rawVal === '1';
          } else if (cellType === 'str' || cellType === 'e') {
            value = decodeXmlEntities(rawVal);
          } else if (rawVal.trim() === '') {
            value = null;
          } else {
            const num = Number(rawVal);
            if (!Number.isNaN(num) && dateStyleIndices.has(styleIdx)) {
              value = excelSerialToTimestamp(num);
            } else {
              value = Number.isNaN(num) ? decodeXmlEntities(rawVal) : num;
            }
          }
        }
      }

      rowValues[colIndex] = value;
    }

    if (rowValues.some((v) => v !== null && v !== undefined && String(v).trim() !== '')) {
      rawRows.push(rowValues);
    }
  }

  return buildRowsFromMatrix(rawRows);
}

/**
 * Parses a UTF-8 CSV buffer into normalized headers and row objects.
 */
export function parseCsvBuffer(buffer: Buffer): ParsedSheetResult {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) {
        matrix.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) {
        matrix.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) {
      matrix.push(row);
    }
  }

  return buildRowsFromMatrix(matrix);
}

/**
 * Converts a 2D cell matrix (header row + data rows) into normalized objects.
 */
function buildRowsFromMatrix(matrix: any[][]): ParsedSheetResult {
  if (matrix.length === 0) {
    throw new BadRequestError('The uploaded spreadsheet is empty.');
  }

  const headerRow = matrix[0];
  const headers: string[] = headerRow.map((cell) =>
    cell !== null && cell !== undefined ? normalizeHeader(String(cell)) : ''
  );

  if (headers.every((h) => !h)) {
    throw new BadRequestError('No valid column headers found in the spreadsheet.');
  }

  const rows: Record<string, any>[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    const obj: Record<string, any> = {};
    let hasValue = false;

    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (!header) continue;
      const cellValue = rawRow[c] !== undefined ? rawRow[c] : null;
      if (cellValue !== null && cellValue !== undefined && String(cellValue).trim() !== '') {
        hasValue = true;
      }
      obj[header] = typeof cellValue === 'string' ? cellValue.trim() : cellValue;
    }

    if (hasValue) {
      rows.push(obj);
    }
  }

  return {
    headers: headers.filter(Boolean),
    rows,
  };
}

/**
 * Parses an uploaded spreadsheet (.xlsx or .csv) based on filename/mimetype.
 */
export function parseSpreadsheet(file: Express.Multer.File): ParsedSheetResult {
  const lowerName = (file.originalname || '').toLowerCase();

  if (lowerName.endsWith('.xls')) {
    throw new BadRequestError('Legacy .xls format is not supported. Please upload a .xlsx or .csv file.');
  }

  if (lowerName.endsWith('.csv') || file.mimetype === 'text/csv') {
    return parseCsvBuffer(file.buffer);
  }

  if (
    lowerName.endsWith('.xlsx') ||
    file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return parseXlsxBuffer(file.buffer);
  }

  throw new BadRequestError('Invalid file format. Only .xlsx and .csv files are allowed.');
}
