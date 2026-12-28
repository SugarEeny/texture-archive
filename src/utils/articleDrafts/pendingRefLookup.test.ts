import { describe, it, expect } from 'vitest';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import {
  formatPendingRef,
  parsePendingRef
} from '../../../server/helpers/contentArticle/pendingRefs';
import { openZipEntries } from '../zipEntry';
import type { InsertSection } from './insertSources';
import { buildPendingLookup, previewKindOf } from './pendingRefLookup';

const f = (name: string) => new File(['x'], name);
const local = (slotKey: string, files: File[]): InsertSection => ({
  kind: 'local',
  slotKey,
  label: slotKey,
  mode: 'pages',
  files
});

describe('buildPendingLookup', () => {
  const png = f('a.png');
  const zip = f('b.zip');
  const lookup = buildPendingLookup([
    local('main', [png, zip, f('t.mp3')]),
    { kind: 'collected', slotKey: 'c', label: 'c', set: {} as never }
  ]);
  const ref = (slotKey: string, fileName: string, target = { kind: 'file' } as const) => ({
    slotKey,
    fileName,
    target
  });

  it('同じ File の参照をそのまま返す（新しい File を作らない）', () => {
    expect(lookup(ref('main', 'a.png'))?.file).toBe(png);
    expect(lookup(ref('main', 'a.png'))?.file).toBe(lookup(ref('main', 'a.png'))?.file);
  });

  it('種類・entry・ページを表す', () => {
    expect(lookup(ref('main', 'a.png'))).toMatchObject({ kind: 'image', displayName: 'a.png' });
    expect(lookup(ref('main', 't.mp3'))?.kind).toBe('audio');
    expect(
      lookup({
        slotKey: 'main',
        fileName: 'b.zip',
        target: { kind: 'entry', entryName: 'd/01.jpg' }
      })
    ).toMatchObject({ kind: 'image', file: zip, entryName: 'd/01.jpg', displayName: '01.jpg' });
    expect(
      lookup({ slotKey: 'main', fileName: 'b.zip', target: { kind: 'page', page: 2 } })
    ).toMatchObject({ kind: 'image', page: 2 });
  });

  it('スロットやファイルが無い・束の区画は null', () => {
    expect(lookup(ref('nope', 'a.png'))).toBeNull();
    expect(lookup(ref('main', 'zzz.png'))).toBeNull();
    expect(lookup(ref('c', 'a.png'))).toBeNull();
  });

  it('NFD のファイル名でも NFC の参照と一致する', () => {
    const nfd = f('が.png'.normalize('NFD'));
    const l = buildPendingLookup([local('main', [nfd])]);
    const parsed = parsePendingRef(formatPendingRef(ref('main', nfd.name)))!;
    expect(l(parsed)?.file).toBe(nfd);
  });
});

describe('previewKindOf', () => {
  it('psd は描けないので other', () => {
    expect(previewKindOf('a.psd')).toBe('other');
    expect(previewKindOf('a.mp4')).toBe('video');
  });
});

describe('zip.js の entry 名と参照の往復', () => {
  it('日本語・NFD の entry 名が format → parse → NFC 比較で zip の名前に戻る', async () => {
    const names = ['画像/がぞう 01.png', 'が.png'.normalize('NFD'), '(1)*.png'];
    const w = new ZipWriter(new BlobWriter());
    for (const n of names) await w.add(n, new TextReader('x'));
    const zipFile = new File([await w.close()], 'a.zip');
    const entries = await openZipEntries(zipFile);
    for (const n of names) {
      const url = formatPendingRef({
        slotKey: 's',
        fileName: 'a.zip',
        target: { kind: 'entry', entryName: n }
      });
      const parsed = parsePendingRef(url)!;
      if (parsed.target.kind !== 'entry') throw new Error('entry');
      const want = parsed.target.entryName;
      expect(entries.names.some((e) => e.normalize('NFC') === want)).toBe(true);
    }
  });
});
