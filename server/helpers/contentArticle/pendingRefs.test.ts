import { describe, expect, it } from 'vitest';
import { parseTaRef } from '../../../src/utils/markdown/taRef';
import { parseCollectedRef } from './collectedRefs';
import {
  formatPendingRef,
  listPendingRefs,
  parsePendingRef,
  rewritePendingRefs,
  type PendingRef
} from './pendingRefs';

const file = (fileName: string, slotKey = 'main'): PendingRef => ({
  slotKey,
  fileName,
  target: { kind: 'file' }
});

describe('formatPendingRef / parsePendingRef 往復', () => {
  const cases: [string, PendingRef][] = [
    ['ファイル', file('a.zip')],
    ['括弧', file('a(1).zip')],
    ['パーセント', file('100%.zip')],
    ['ハッシュ', file('#1.zip')],
    ['スペース', file('my file.zip')],
    ['日本語', file('作品 その1.cbz', 'variant_123')],
    ["記号 !'*", file("a!b'c*d.zip")],
    [
      'entry のフルパス',
      { slotKey: 'main', fileName: 'a.zip', target: { kind: 'entry', entryName: 'a/b/c.png' } }
    ],
    [
      'entry の括弧と日本語',
      { slotKey: 'main', fileName: 'a.zip', target: { kind: 'entry', entryName: '章/1(表).png' } }
    ],
    ['PDF ページ', { slotKey: 'main', fileName: 'a.pdf', target: { kind: 'page', page: 12 } }]
  ];
  it.each(cases)('%s', (_label, ref) => {
    expect(parsePendingRef(formatPendingRef(ref))).toEqual(ref);
  });

  it('書式どおりに組み立てる', () => {
    expect(formatPendingRef(file('a b.zip'))).toBe('ta:pending/main/f/a%20b.zip');
    expect(
      formatPendingRef({
        slotKey: 'main',
        fileName: 'a.zip',
        target: { kind: 'entry', entryName: 'x/y.png' }
      })
    ).toBe('ta:pending/main/f/a.zip/e/x%2Fy.png');
    expect(
      formatPendingRef({ slotKey: 'main', fileName: 'a.pdf', target: { kind: 'page', page: 3 } })
    ).toBe('ta:pending/main/f/a.pdf/p/3');
  });

  it('括弧・アポストロフィ等を含まない（Markdown の宛先を壊さない）', () => {
    expect(formatPendingRef(file("(a)!'*.zip"))).not.toMatch(/[()!'*\s<>]/);
  });
});

describe('NFC 正規化', () => {
  it('NFD の名前は format / parse の双方で NFC になる', () => {
    const nfc = 'バラード.zip';
    const nfd = 'バラード.zip'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const encodedNfd = formatPendingRef(file(nfd));
    expect(encodedNfd).toBe(formatPendingRef(file(nfc)));
    // 外から NFD のまま書かれた参照も NFC で読む
    const rawNfd = `ta:pending/main/f/${encodeURIComponent(nfd)}`;
    expect(parsePendingRef(rawNfd)?.fileName).toBe(nfc);
    const entryNfd = `ta:pending/main/f/a.zip/e/${encodeURIComponent(nfd)}`;
    expect(parsePendingRef(entryNfd)?.target).toEqual({ kind: 'entry', entryName: nfc });
  });
});

describe('parsePendingRef の拒否', () => {
  it.each([
    ['クエリ', 'ta:pending/main/f/a.zip?x=1'],
    ['フラグメント', 'ta:pending/main/f/a.zip#x'],
    ['余分な区間', 'ta:pending/main/f/a.zip/e/x/y'],
    ['不明な区間', 'ta:pending/main/f/a.zip/x/1'],
    ['file の後ろに /', 'ta:pending/main/f/a.zip/'],
    ['不正なエンコード', 'ta:pending/main/f/%E0%A4%A'],
    ['slotKey の不正なエンコード', 'ta:pending/%/f/a.zip'],
    ['空の slotKey', 'ta:pending//f/a.zip'],
    ['空の fileName', 'ta:pending/main/f/'],
    ['空の entry', 'ta:pending/main/f/a.zip/e/'],
    ['p が 0', 'ta:pending/main/f/a.pdf/p/0'],
    ['p が非数', 'ta:pending/main/f/a.pdf/p/x'],
    ['p が小数', 'ta:pending/main/f/a.pdf/p/1.5'],
    ['p が負', 'ta:pending/main/f/a.pdf/p/-1'],
    ['p が安全でない整数', 'ta:pending/main/f/a.pdf/p/99999999999999999999'],
    ['f が無い', 'ta:pending/main/a.zip'],
    ['前置き', 'x ta:pending/main/f/a.zip'],
    ['他の参照', 'ta:images/3'],
    ['作品内参照', 'ta:page/1']
  ])('%s は null', (_label, url) => {
    expect(parsePendingRef(url)).toBeNull();
  });

  it('既存の参照パーサーは ta:pending を受けない', () => {
    const url = formatPendingRef(file('a.zip'));
    expect(parseCollectedRef(url)).toBeNull();
    expect(parseTaRef(url)).toBeNull();
  });
});

describe('rewritePendingRefs / listPendingRefs', () => {
  const url = formatPendingRef(file('a (1).zip'));

  it('画像・リンクの宛先を書き換え、宛先が括弧を含まず Markdown として閉じる', () => {
    const resolved = rewritePendingRefs(`![a](${url}) と [b](${url})`, () => 'ta:file/2');
    expect(resolved).toBe('![a](ta:file/2) と [b](ta:file/2)');
    expect(url).not.toMatch(/[()]/);
    expect(`![a](${url})`.match(/^!\[a\]\(([^)]*)\)$/)?.[1]).toBe(url);
  });

  it('resolve が null なら残す', () => {
    const md = `![a](${url})`;
    expect(rewritePendingRefs(md, () => null)).toBe(md);
  });

  it('<…> 付きでも書き換える', () => {
    expect(rewritePendingRefs(`![a](<${url}>)`, () => 'ta:file/0')).toBe('![a](<ta:file/0>)');
  });

  it('フェンス内・インラインコード内・無関係な宛先は触らない', () => {
    const md = `\`\`\`\n![a](${url})\n\`\`\`\n\`[b](${url})\` [c](http://e)`;
    expect(rewritePendingRefs(md, () => 'X')).toBe(md);
  });

  it('列挙は出現順・重複込みで、他の宛先を含めない', () => {
    const other = formatPendingRef({
      slotKey: 'variant_1',
      fileName: 'p.pdf',
      target: { kind: 'page', page: 2 }
    });
    const md = `![a](${url})\n[x](ta:page/1)\n[b](${other})\n![c](${url})`;
    expect(listPendingRefs(md).map((r) => r.slotKey)).toEqual(['main', 'variant_1', 'main']);
  });
});
