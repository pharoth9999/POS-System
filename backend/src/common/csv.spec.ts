import { fromSafeCell, parseCsv, toCsv } from './csv.js';

describe('parseCsv', () => {
  it('splits rows and fields, with \\n or \\r\\n', () => {
    expect(parseCsv('a,b\r\nc,d\ne,f')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e', 'f'],
    ]);
  });

  it('handles quoted commas, quotes and line breaks', () => {
    expect(parseCsv('"x, y","say ""hi""","two\nlines"\n')).toEqual([
      ['x, y', 'say "hi"', 'two\nlines'],
    ]);
  });

  it('keeps a quote inside an unquoted field as text', () => {
    expect(parseCsv('Fan 16",pc')).toEqual([['Fan 16"', 'pc']]);
  });

  it('keeps empty fields, skips blank lines and drops a BOM', () => {
    expect(parseCsv('﻿code,name\n\nA1,\n,ទឹក\n')).toEqual([
      ['code', 'name'],
      ['A1', ''],
      ['', 'ទឹក'],
    ]);
  });

  it('throws on an unclosed quote', () => {
    expect(() => parseCsv('a,"b\n')).toThrow('unclosed quote');
  });
});

describe('toCsv', () => {
  it('adds a BOM and \\r\\n, and quotes only when needed', () => {
    expect(
      toCsv([
        ['code', 'name'],
        ['A1', 'Fan 16", white'],
        ['B2', 'ទឹក'],
      ]),
    ).toBe('﻿code,name\r\nA1,"Fan 16"", white"\r\nB2,ទឹក\r\n');
  });

  it('makes formula-like text safe, and parseCsv + fromSafeCell round-trip it', () => {
    const text = toCsv([['=HYPERLINK("x")', '+1', '-2', '@a', 'ok']]);
    expect(text).toBe('﻿"\'=HYPERLINK(""x"")",\'+1,\'-2,\'@a,ok\r\n');
    expect(parseCsv(text)[0]!.map(fromSafeCell)).toEqual([
      '=HYPERLINK("x")',
      '+1',
      '-2',
      '@a',
      'ok',
    ]);
  });

  it("leaves a normal leading ' alone", () => {
    expect(fromSafeCell("'90s fan")).toBe("'90s fan");
  });
});
