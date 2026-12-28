// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  COLLECTED_FILE_KIND_LIMITS,
  collectedFileItemSchema,
  collectedFilesSchema
} from './collectedFilesSchema';
import { MAX_FILES_PER_SET } from './fileSetPaths';

/**
 * 採録の封筒に添える「実体ファイルの宣言」（`files`）の検証。
 *
 * 実ファイルそのものは運ばない（bytes / sha256 の宣言のみ）ので、テストデータも
 * 実在するファイルの値である必要はない。sha256 は形だけ合わせた架空の16進数文字列を使う。
 */

/** 有効な sha256（小文字16進数64桁）。桁数だけ合わせた架空値 */
const SHA256 = 'a'.repeat(64);

function item(over: Record<string, unknown> = {}) {
  return { bytes: 100, sha256: SHA256, ...over };
}

describe('collectedFileItemSchema', () => {
  it('正の整数 bytes と小文字16進数64桁の sha256 を受理する', () => {
    const parsed = collectedFileItemSchema.parse(item());
    expect(parsed).toEqual({ bytes: 100, sha256: SHA256 });
  });

  it('bytes は正の整数のみ（0・負値・小数を拒否）', () => {
    expect(collectedFileItemSchema.safeParse(item({ bytes: 0 })).success).toBe(false);
    expect(collectedFileItemSchema.safeParse(item({ bytes: -1 })).success).toBe(false);
    expect(collectedFileItemSchema.safeParse(item({ bytes: 1.5 })).success).toBe(false);
  });

  it('bytes は安全な整数の範囲まで（超えると拒否）', () => {
    expect(
      collectedFileItemSchema.safeParse(item({ bytes: Number.MAX_SAFE_INTEGER })).success
    ).toBe(true);
    expect(
      collectedFileItemSchema.safeParse(item({ bytes: Number.MAX_SAFE_INTEGER + 1 })).success
    ).toBe(false);
  });

  it('sha256 は小文字16進数64桁のみ（大文字・桁数違い・非16進を拒否）', () => {
    expect(collectedFileItemSchema.safeParse(item({ sha256: SHA256.toUpperCase() })).success).toBe(
      false
    );
    expect(collectedFileItemSchema.safeParse(item({ sha256: SHA256.slice(0, 63) })).success).toBe(
      false
    );
    expect(
      collectedFileItemSchema.safeParse(item({ sha256: `${SHA256.slice(0, 63)}g` })).success
    ).toBe(false);
  });

  it('未知キーを弾く', () => {
    expect(collectedFileItemSchema.safeParse(item({ fileName: '0001.png' })).success).toBe(false);
  });
});

describe('collectedFilesSchema 正常系', () => {
  it('images の最小宣言を受理する', () => {
    const parsed = collectedFilesSchema.parse({ kind: 'images', items: [item()] });
    expect(parsed.kind).toBe('images');
    expect(parsed.items).toEqual([{ bytes: 100, sha256: SHA256 }]);
  });

  it('text の最小宣言（ちょうど1件）を受理する', () => {
    const parsed = collectedFilesSchema.parse({ kind: 'text', items: [item()] });
    expect(parsed.kind).toBe('text');
  });

  it('順序は配列の位置。ファイル名は受け取らない（キー自体が存在しない）', () => {
    const parsed = collectedFilesSchema.parse({
      kind: 'images',
      items: [item({ bytes: 1 }), item({ bytes: 2 })]
    });
    expect(parsed.items.map((i) => i.bytes)).toEqual([1, 2]);
    expect('name' in parsed.items[0]).toBe(false);
  });
});

describe('kind', () => {
  it('未知の kind を拒否する', () => {
    expect(collectedFilesSchema.safeParse({ kind: 'movie', items: [item()] }).success).toBe(false);
  });

  it('COLLECTED_FILE_KIND_LIMITS は images / text / audio / video / other の5種', () => {
    expect(Object.keys(COLLECTED_FILE_KIND_LIMITS).sort()).toEqual([
      'audio',
      'images',
      'other',
      'text',
      'video'
    ]);
  });
});

describe('items の件数上限', () => {
  it('items が空だと拒否する（0件なら files 自体を省く）', () => {
    expect(collectedFilesSchema.safeParse({ kind: 'images', items: [] }).success).toBe(false);
  });

  it(`images は ${MAX_FILES_PER_SET} 件まで（COLLECTED_FILE_KIND_LIMITS.images.maxItems と一致）`, () => {
    expect(COLLECTED_FILE_KIND_LIMITS.images.maxItems).toBe(MAX_FILES_PER_SET);
    const ok = Array.from({ length: MAX_FILES_PER_SET }, () => item());
    expect(collectedFilesSchema.safeParse({ kind: 'images', items: ok }).success).toBe(true);
    const over = [...ok, item()];
    expect(collectedFilesSchema.safeParse({ kind: 'images', items: over }).success).toBe(false);
  });

  it('text はちょうど1件のみ（2件以上を拒否）', () => {
    expect(COLLECTED_FILE_KIND_LIMITS.text.maxItems).toBe(1);
    expect(collectedFilesSchema.safeParse({ kind: 'text', items: [item(), item()] }).success).toBe(
      false
    );
  });
});

describe('1ファイルあたりのバイト数上限', () => {
  it('images は maxBytesPerFile まで', () => {
    const { maxBytesPerFile } = COLLECTED_FILE_KIND_LIMITS.images;
    expect(
      collectedFilesSchema.safeParse({
        kind: 'images',
        items: [item({ bytes: maxBytesPerFile })]
      }).success
    ).toBe(true);
    expect(
      collectedFilesSchema.safeParse({
        kind: 'images',
        items: [item({ bytes: maxBytesPerFile + 1 })]
      }).success
    ).toBe(false);
  });

  it('text は maxBytesPerFile まで', () => {
    const { maxBytesPerFile } = COLLECTED_FILE_KIND_LIMITS.text;
    expect(
      collectedFilesSchema.safeParse({
        kind: 'text',
        items: [item({ bytes: maxBytesPerFile })]
      }).success
    ).toBe(true);
    expect(
      collectedFilesSchema.safeParse({
        kind: 'text',
        items: [item({ bytes: maxBytesPerFile + 1 })]
      }).success
    ).toBe(false);
  });

  it('images と text で上限が異なる（同じ bytes でも kind によって結果が変わる）', () => {
    const between =
      COLLECTED_FILE_KIND_LIMITS.text.maxBytesPerFile +
      1; /* text の上限は超えるが images の上限は超えない値 */
    expect(
      collectedFilesSchema.safeParse({ kind: 'text', items: [item({ bytes: between })] }).success
    ).toBe(false);
    expect(
      collectedFilesSchema.safeParse({ kind: 'images', items: [item({ bytes: between })] }).success
    ).toBe(true);
  });
});

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

describe('kind ごとの上限（§14-6 の表）', () => {
  it.each([
    ['images', 500, 2 * GIB, 8 * GIB],
    ['text', 1, 8 * MIB, 8 * MIB],
    ['audio', 200, 2 * GIB, 8 * GIB],
    ['video', 50, 8 * GIB, 16 * GIB],
    ['other', 100, 2 * GIB, 8 * GIB]
  ] as const)('%s の表の値', (kind, maxItems, maxBytesPerFile, maxSetBytes) => {
    const limits = COLLECTED_FILE_KIND_LIMITS[kind];
    expect(limits.maxItems).toBe(maxItems);
    expect(limits.maxBytesPerFile).toBe(maxBytesPerFile);
    expect(limits.maxSetBytes).toBe(maxSetBytes);
    expect(limits.maxItems).toBeLessThanOrEqual(MAX_FILES_PER_SET);
  });

  it.each(['audio', 'video', 'other'] as const)(
    '%s: 件数はちょうどまで受理し、超えると拒否',
    (kind) => {
      const { maxItems } = COLLECTED_FILE_KIND_LIMITS[kind];
      const make = (n: number) => Array.from({ length: n }, () => item({ bytes: 1 }));
      expect(collectedFilesSchema.safeParse({ kind, items: make(maxItems) }).success).toBe(true);
      expect(collectedFilesSchema.safeParse({ kind, items: make(maxItems + 1) }).success).toBe(
        false
      );
    }
  );

  it.each(['audio', 'video', 'other'] as const)(
    '%s: 1 ファイルの上限ちょうどは受理し、1 バイト超えると拒否',
    (kind) => {
      const { maxBytesPerFile } = COLLECTED_FILE_KIND_LIMITS[kind];
      expect(
        collectedFilesSchema.safeParse({ kind, items: [item({ bytes: maxBytesPerFile })] }).success
      ).toBe(true);
      expect(
        collectedFilesSchema.safeParse({ kind, items: [item({ bytes: maxBytesPerFile + 1 })] })
          .success
      ).toBe(false);
    }
  );

  it.each(['images', 'text', 'audio', 'video', 'other'] as const)(
    '%s: 1 束の合計はちょうどまで受理し、1 バイト超えると拒否',
    (kind) => {
      const { maxBytesPerFile, maxSetBytes, maxItems } = COLLECTED_FILE_KIND_LIMITS[kind];
      const full = Math.floor(maxSetBytes / maxBytesPerFile);
      const rest = maxSetBytes - full * maxBytesPerFile;
      const sizes = Array.from({ length: full }, () => maxBytesPerFile);
      if (rest > 0) sizes.push(rest);
      expect(sizes.length).toBeLessThanOrEqual(maxItems);
      const ok = sizes.map((bytes) => item({ bytes }));
      expect(collectedFilesSchema.safeParse({ kind, items: ok }).success).toBe(true);
      // 合計だけを超えさせる。追加の 1 件は 1 バイトで 1 ファイル上限・件数上限に抵触しない形にする
      // （text は件数 1 なので、最後の 1 件を 1 バイト大きくして合計だけ超過させる）
      const over =
        sizes.length < maxItems
          ? [...ok, item({ bytes: 1 })]
          : [...ok.slice(0, -1), item({ bytes: sizes[sizes.length - 1] + 1 })];
      const result = collectedFilesSchema.safeParse({ kind, items: over });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.message.includes('合計バイト数'))).toBe(true);
      }
    }
  );
});

describe('name（元のファイル名）', () => {
  const parse = (kind: string, name: unknown) =>
    collectedFilesSchema.safeParse({ kind, items: [item({ name })] });

  it.each(['audio', 'video', 'other'])('%s には付けられる', (kind) => {
    const parsed = collectedFilesSchema.parse({ kind, items: [item({ name: '特典 ver2.wav' })] });
    expect(parsed.items[0].name).toBe('特典 ver2.wav');
  });

  it('付けなくてもよい', () => {
    expect(
      collectedFilesSchema.parse({ kind: 'audio', items: [item()] }).items[0]
    ).not.toHaveProperty('name');
  });

  it.each(['images', 'text'])('%s に付くと拒否（宣言全体の規則）', (kind) => {
    expect(parse(kind, 'a.png').success).toBe(false);
  });

  it('NFC にそろえる（濁点の結合形 → 合成形）', () => {
    const decomposed = 'ガ'.normalize('NFD') + '.mp3';
    expect(decomposed).not.toBe(decomposed.normalize('NFC'));
    const parsed = collectedFilesSchema.parse({
      kind: 'audio',
      items: [item({ name: decomposed })]
    });
    expect(parsed.items[0].name).toBe('ガ.mp3');
  });

  it('255 文字までは受理し、256 文字は拒否する', () => {
    expect(parse('other', 'a'.repeat(255)).success).toBe(true);
    expect(parse('other', 'a'.repeat(256)).success).toBe(false);
  });

  it('空文字・文字列でない値は拒否する', () => {
    expect(parse('other', '').success).toBe(false);
    expect(parse('other', 1).success).toBe(false);
  });

  it.each([
    ['NUL', 'a\u0000b'],
    ['制御文字 U+001F', 'a\u001fb'],
    ['改行', 'a\nb'],
    ['DEL', 'a\u007fb'],
    ['スラッシュ', 'a/b.zip'],
    ['バックスラッシュ', 'a\\b.zip']
  ])('%s を含む名前は拒否する', (_label, name) => {
    expect(parse('other', name).success).toBe(false);
  });
});

describe('page（元の作品での 1 始まりのページ番号）', () => {
  const withPages = (...pages: number[]) => pages.map((page) => item({ page }));

  it('全要素に昇順の page が付いた images の宣言を受理し、page を保つ', () => {
    const parsed = collectedFilesSchema.parse({ kind: 'images', items: withPages(1, 3, 5) });
    expect(parsed.items.map((i) => i.page)).toEqual([1, 3, 5]);
  });

  it('page の無い宣言は今までどおり受理する（page キー自体が出てこない）', () => {
    const parsed = collectedFilesSchema.parse({ kind: 'images', items: [item(), item()] });
    expect(parsed.items.every((i) => !('page' in i))).toBe(true);
  });

  it('page は正の整数のみ（0・負値・小数を拒否）', () => {
    expect(collectedFileItemSchema.safeParse(item({ page: 0 })).success).toBe(false);
    expect(collectedFileItemSchema.safeParse(item({ page: -1 })).success).toBe(false);
    expect(collectedFileItemSchema.safeParse(item({ page: 1.5 })).success).toBe(false);
    expect(collectedFileItemSchema.safeParse(item({ page: '1' })).success).toBe(false);
  });

  it('一部の要素だけに page がある宣言を拒否する', () => {
    const items = [item({ page: 1 }), item()];
    expect(collectedFilesSchema.safeParse({ kind: 'images', items }).success).toBe(false);
  });

  it('昇順でない・重複する page を拒否する', () => {
    expect(collectedFilesSchema.safeParse({ kind: 'images', items: withPages(3, 1) }).success).toBe(
      false
    );
    expect(collectedFilesSchema.safeParse({ kind: 'images', items: withPages(1, 1) }).success).toBe(
      false
    );
  });

  it('text には page を付けられない', () => {
    expect(collectedFilesSchema.safeParse({ kind: 'text', items: withPages(1) }).success).toBe(
      false
    );
  });
});

describe('未知キー', () => {
  it('files 直下の未知キーを弾く', () => {
    expect(
      collectedFilesSchema.safeParse({ kind: 'images', items: [item()], extra: 'x' }).success
    ).toBe(false);
  });
});
