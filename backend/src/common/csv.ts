/**
 * Parses RFC 4180 CSV: comma-separated, fields may be "quoted", "" inside quotes is one ",
 * quoted fields may contain commas and line breaks. A quote inside an unquoted field is kept
 * as text (`16" fan`). Accepts \n or \r\n and drops a UTF-8 BOM
 * (Excel adds one when it saves "CSV UTF-8", which Khmer text needs). Blank lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
    field = '';
  };

  for (; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') endRow();
    else if (char !== '\r') field += char;
  }
  if (quoted) throw new Error('CSV has an unclosed quote');
  if (field !== '' || row.length) endRow();
  return rows;
}

/** Characters that make Excel or Sheets read a cell as a formula (CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * Text that spreadsheets would run as a formula gets a leading `'`, which they show as text.
 * `fromSafeCell()` undoes it when the file is imported again.
 */
export const toSafeCell = (value: string) =>
  FORMULA_START.test(value) ? `'${value}` : value;

/** Reverses `toSafeCell()`: `'=SUM(A1)` → `=SUM(A1)`. Other text is unchanged. */
export const fromSafeCell = (value: string) =>
  value.startsWith("'") && FORMULA_START.test(value.slice(1))
    ? value.slice(1)
    : value;

/**
 * Writes RFC 4180 CSV that Excel opens correctly: a UTF-8 BOM (without it Excel shows Khmer as
 * mojibake), \r\n line ends, fields quoted when needed, and formula-like text made safe.
 */
export function toCsv(rows: string[][]): string {
  const field = (raw: string) => {
    const value = toSafeCell(raw);
    return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  };
  return `﻿${rows.map((row) => row.map(field).join(',')).join('\r\n')}\r\n`;
}
