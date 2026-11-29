// @vitest-environment node
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import yauzl from 'yauzl';
import { checkExport, writeExport } from './exportFile';

/** What the export may write (E-98): checked before any dialog opens; written whole or not at all. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const WEBP = new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ');
const text = (s: string) => new TextEncoder().encode(s);

describe('export check', () => {
  it('takes a picture only with the bytes of its kind, a UVTT only as JSON', () => {
    expect(checkExport('png', 'Karte', PNG)).toMatchObject({ ok: true, name: 'Karte', ext: 'png' });
    expect(checkExport('webp', 'Karte', WEBP)).toMatchObject({ ok: true, ext: 'webp' });
    expect(checkExport('png', 'Karte', WEBP)).toEqual({ ok: false });
    expect(checkExport('dd2vtt', 'Karte', text(' {"format":0.3} \n'))).toMatchObject({ ok: true, ext: 'dd2vtt' });
    expect(checkExport('dd2vtt', 'Karte', text('#!/bin/sh'))).toEqual({ ok: false });
    expect(checkExport('exe' as never, 'Karte', PNG)).toEqual({ ok: false });
  });

  it('takes a zip only of plain relative names, no climbing out, no doubles', () => {
    const ok = checkExport('zip', 'Karte', [{ name: 'dungeon-crucible/karte/karte.webp', bytes: WEBP }, { name: 'LIESMICH.txt', bytes: text('hi') }]);
    expect(ok).toMatchObject({ ok: true, ext: 'zip' });
    for (const name of ['../x', '/abs', 'a/../../b', 'a\\b', 'C:x', '', 'a//b', '.hidden/x'])
      expect(checkExport('zip', 'Karte', [{ name, bytes: PNG }]), name).toEqual({ ok: false });
    expect(checkExport('zip', 'Karte', [{ name: 'a', bytes: PNG }, { name: 'a', bytes: PNG }])).toEqual({ ok: false });
    expect(checkExport('zip', 'Karte', [{ name: 'a', bytes: 'text' as never }])).toEqual({ ok: false });
    expect(checkExport('zip', 'Karte', [])).toEqual({ ok: false });
  });

  it('makes a safe file name of the name given', () => {
    expect(checkExport('png', '../Ruine: "Alt"', PNG)).toMatchObject({ ok: true, name: 'Ruine Alt' });
  });
});

describe('export write', () => {
  it('writes a file whole, and a zip with its entries', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dc-export-'));
    const file = path.join(dir, 'karte.png');
    await writeExport({ ok: true, kind: 'png', name: 'karte', ext: 'png', data: PNG }, file);
    expect(new Uint8Array(fs.readFileSync(file))).toEqual(PNG);
    const zip = path.join(dir, 'karte.zip');
    const checked = checkExport('zip', 'karte', [{ name: 'a/b.txt', bytes: text('eins') }, { name: 'c.png', bytes: PNG }]);
    if (!checked.ok) throw new Error('not ok');
    await writeExport(checked, zip);
    const names = await new Promise<string[]>((resolve, reject) =>
      yauzl.open(zip, { lazyEntries: true }, (err, z) => {
        if (err || !z) return reject(err);
        const out: string[] = [];
        z.on('entry', (e: yauzl.Entry) => {
          out.push(e.fileName);
          z.readEntry();
        });
        z.on('end', () => resolve(out));
        z.readEntry();
      }),
    );
    expect(names).toEqual(['a/b.txt', 'c.png']);
    expect(fs.readdirSync(dir).filter((n) => n.endsWith('.part'))).toEqual([]);
  });
});
