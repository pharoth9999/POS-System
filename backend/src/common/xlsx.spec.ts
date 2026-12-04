import { inflateRawSync } from 'node:zlib';
import { toXlsx } from './xlsx.js';

/** Reads the files back out of the zip through its central directory. */
function unzip(file: Buffer): Map<string, string> {
  const end = file.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = file.readUInt16LE(end + 10);
  let at = file.readUInt32LE(end + 16);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(file.readUInt32LE(at)).toBe(0x02014b50);
    const packedSize = file.readUInt32LE(at + 20);
    const nameLength = file.readUInt16LE(at + 28);
    const local = file.readUInt32LE(at + 42);
    const name = file.toString('utf8', at + 46, at + 46 + nameLength);
    const dataStart = local + 30 + file.readUInt16LE(local + 26);
    files.set(
      name,
      inflateRawSync(file.subarray(dataStart, dataStart + packedSize)).toString(
        'utf8',
      ),
    );
    at += 46 + nameLength;
  }
  return files;
}

describe('toXlsx', () => {
  const file = toXlsx({
    name: 'Products',
    header: ['code', 'name_km', 'sell_price', 'is_active'],
    rows: [
      ['A1', 'ទឹកក្រូច <&> "x"', { decimal: '1234567890.25' }, true],
      ['=1+1', '', { decimal: '0.00' }, false],
    ],
    widths: [10, 30, 12, 10],
  });
  const files = unzip(file);
  const sheet = files.get('xl/worksheets/sheet1.xml')!;

  it('is a zip with the parts a spreadsheet app needs', () => {
    expect(file.subarray(0, 4)).toEqual(Buffer.from('PK\x03\x04', 'binary'));
    expect([...files.keys()].sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    expect(files.get('xl/workbook.xml')).toContain('<sheet name="Products"');
  });

  it('writes a bold, frozen header and escaped Khmer text', () => {
    expect(sheet).toContain('<pane ySplit="1"');
    expect(sheet).toContain(
      '<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">code</t></is></c>',
    );
    expect(sheet).toContain('ទឹកក្រូច &lt;&amp;&gt; &quot;x&quot;');
  });

  it('writes decimals as exact number cells and booleans as TRUE/FALSE', () => {
    expect(sheet).toContain('<c r="C2" s="2"><v>1234567890.25</v></c>');
    expect(sheet).toContain('<c r="D2" t="b"><v>1</v></c>');
    expect(sheet).toContain('<c r="D3" t="b"><v>0</v></c>');
  });

  it('leaves empty text cells out', () => {
    expect(sheet).not.toContain('r="B3"');
  });

  it('keeps formula-like text as text', () => {
    expect(sheet).toContain('<t xml:space="preserve">=1+1</t>');
    expect(sheet).not.toContain('<f>');
  });

  it('rejects a non-decimal number cell', () => {
    expect(() =>
      toXlsx({ name: 'x', header: ['a'], rows: [[{ decimal: '1e3' }]] }),
    ).toThrow('Not a decimal');
  });
});
