import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { crc32, makeZip } from '../public/shared/zip.mjs';

test('crc32 bilinen değer', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
  assert.equal(crc32(new Uint8Array()), 0);
});

test('makeZip: imzalar, dosya sayısı, Türkçe ad, veri aynen', () => {
  const z = makeZip([{ name: 'Bahçe 2.png', data: new Uint8Array([1, 2, 3]) }, { name: 'Masa 1.png', data: new Uint8Array([4]) }]);
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  assert.equal(v.getUint32(0, true), 0x04034b50);
  const eocd = z.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50);
  assert.equal(v.getUint16(eocd + 10, true), 2);
  assert.equal(v.getUint16(6, true) & 0x0800, 0x0800); // UTF-8 ad bayrağı
  const nameLen = v.getUint16(26, true);
  assert.equal(new TextDecoder().decode(z.subarray(30, 30 + nameLen)), 'Bahçe 2.png');
  assert.deepEqual([...z.subarray(30 + nameLen, 30 + nameLen + 3)], [1, 2, 3]);
});

test('makeZip: çıktı gerçek bir zip aracıyla açılır', (t) => {
  let py = 'python3';
  try { execFileSync(py, ['--version']); } catch { t.skip('python3 yok'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  const file = join(dir, 'a.zip');
  writeFileSync(file, makeZip([{ name: 'Bahçe 2.png', data: new Uint8Array([1, 2, 3]) }, { name: 'Masa 1.png', data: new Uint8Array(5000).fill(7) }]));
  const out = execFileSync(py, ['-I', '-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip());print("|".join(z.namelist()))', file]).toString().trim().split('\n');
  assert.deepEqual(out, ['None', 'Bahçe 2.png|Masa 1.png']);
});
