// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { DocumentModel } from '../../src/utils/document/documentModel';
import { buildAozoraText, buildEpub } from './documentFiles';

// 読み手は DOM 前提のフロント側コード。server 用 tsconfig（DOM 型なし）の型検査に
// 引き込まないよう、型だけ import し実体は変数パスの動的 import で読む
const SRC = '../../src/utils/';
const loadSrc = <T>(path: string): Promise<T> =>
  import(/* @vite-ignore */ SRC + path) as Promise<T>;
const parseAozora = async (data: Uint8Array): Promise<DocumentModel> =>
  (
    await loadSrc<{ parseAozora: (d: Uint8Array) => DocumentModel }>('document/aozora/parseAozora')
  ).parseAozora(data);
const parseEpubBuffer = async (buf: Buffer): Promise<DocumentModel> => {
  const { openZipEntries } = await loadSrc<{
    openZipEntries: (b: Blob) => Promise<unknown>;
  }>('zipEntry');
  const { parseEpub } = await loadSrc<{
    parseEpub: (e: unknown) => Promise<DocumentModel>;
  }>('document/epub/parseEpub');
  return parseEpub(await openZipEntries(new Blob([new Uint8Array(buf)])));
};

const input = { title: 'テスト小説', author: 'テスト著者', seed: 'novel-1' };

describe('buildAozoraText', () => {
  it('parseAozora で 3 章の見出しとルビが取れる', async () => {
    const model = await parseAozora(new TextEncoder().encode(buildAozoraText(input)));
    expect(model.toc.map((t) => t.title)).toEqual(
      expect.arrayContaining(['第一章', '第二章', '第三章'])
    );
    expect(model.blocks.some((b) => b.rubies.length > 0)).toBe(true);
    expect(model.blocks.filter((b) => b.type === 'pageBreak')).toHaveLength(2);
  });

  it('同じ入力なら同じ本文', () => {
    expect(buildAozoraText(input)).toBe(buildAozoraText(input));
  });
});

describe('buildEpub', () => {
  it('parseEpub で章が 3 つ・目次が取れる', async () => {
    const buf = await buildEpub(input);
    const model = await parseEpubBuffer(buf);
    expect(model.toc.map((t) => t.title)).toEqual(['第一章', '第二章', '第三章']);
    expect(model.blocks.some((b) => b.rubies.length > 0)).toBe(true);
  });

  it('先頭エントリは無圧縮の mimetype', async () => {
    const buf = await buildEpub(input);
    // ローカルヘッダ: 圧縮方式 = offset 8、名前長 = 26、余白長 = 28、名前 = 30
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    expect(buf.readUInt16LE(8)).toBe(0);
    const nameLen = buf.readUInt16LE(26);
    const extraLen = buf.readUInt16LE(28);
    expect(buf.subarray(30, 30 + nameLen).toString()).toBe('mimetype');
    const start = 30 + nameLen + extraLen;
    expect(buf.subarray(start, start + 20).toString()).toBe('application/epub+zip');
  });

  it('同じ入力なら同じバイト列', async () => {
    const [a, b] = await Promise.all([buildEpub(input), buildEpub(input)]);
    expect(a.equals(b)).toBe(true);
  });
});
