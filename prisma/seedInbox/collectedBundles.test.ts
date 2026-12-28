// @vitest-environment node
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { collectedFilesDeclarationSchema } from '../../server/helpers/inbox/files/collectedFilesSchema';
import { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import { findFfmpeg } from '../seedFiles/avGenerate';
import { buildCollectedItems } from './collectedEnvelopes';
import {
  BUNDLE_PLAN,
  buildBundles,
  declarationOf,
  withBundleDeclarations,
  type SeedBundle
} from './collectedBundles';

const items = buildCollectedItems(new Date('2026-11-04T03:00:00.000Z'));
let ffmpeg: string | null = null;
let bundles: SeedBundle[] = [];

beforeAll(async () => {
  ffmpeg = await findFfmpeg();
  bundles = await buildBundles(items, ffmpeg);
}, 120_000);

describe('BUNDLE_PLAN（束の表）', () => {
  it('鍵は全て採録に存在し、重複しない', () => {
    const keys = new Set(items.map((i) => i.key));
    for (const row of BUNDLE_PLAN) expect(keys.has(row.key), row.key).toBe(true);
    expect(new Set(BUNDLE_PLAN.map((r) => `${r.key}|${r.kind}`)).size).toBe(BUNDLE_PLAN.length);
  });

  it('5 種類の kind を全て含み、受信待ちはちょうど 1 件、束なしの採録もある', () => {
    expect(new Set(BUNDLE_PLAN.map((r) => r.kind))).toEqual(
      new Set(['images', 'text', 'audio', 'video', 'other'])
    );
    expect(BUNDLE_PLAN.filter((r) => r.acceptCount !== undefined)).toHaveLength(1);
    const withBundle = new Set(BUNDLE_PLAN.map((r) => r.key));
    expect(items.some((i) => !withBundle.has(i.key))).toBe(true);
  });

  it('images に psd と clip が混ざり、記事の ta:images が指す採録に images の束がある', () => {
    const all = BUNDLE_PLAN.flatMap((r) => r.images ?? []);
    expect(all).toContain('psd');
    expect(all).toContain('clip');
    const article = items.find((i) => i.filesLater === 'images');
    expect(BUNDLE_PLAN.some((r) => r.key === article?.key && r.kind === 'images')).toBe(true);
  });
});

describe('buildBundles', () => {
  it('ffmpeg が無ければ音声・動画の行だけ飛ばす', async () => {
    const without = await buildBundles(items, null);
    expect(without.some((b) => b.kind === 'audio' || b.kind === 'video')).toBe(false);
    expect(without.length).toBe(
      BUNDLE_PLAN.filter((r) => r.kind !== 'audio' && r.kind !== 'video').length
    );
  }, 120_000);

  it('ffmpeg があれば表の全行ぶんの束ができる', () => {
    if (!ffmpeg) return;
    expect(bundles).toHaveLength(BUNDLE_PLAN.length);
  });

  it('受信待ちの束だけ acceptIndices が一部', () => {
    for (const b of bundles) {
      const row = BUNDLE_PLAN.find((r) => r.key === b.key && r.kind === b.kind);
      if (row?.acceptCount !== undefined) {
        expect(b.acceptIndices).toEqual([0, 1, 2]);
        expect(b.files.length).toBeGreaterThan(b.acceptIndices.length);
      } else {
        expect(b.acceptIndices).toHaveLength(b.files.length);
      }
    }
  });

  it('audio / video / other だけが元の名前を持つ', () => {
    for (const b of bundles) {
      const named = ['audio', 'video', 'other'].includes(b.kind);
      for (const f of b.files) expect(f.name !== undefined, `${b.key} ${b.kind}`).toBe(named);
    }
  });

  it('同じ入力なら画像・文章の束は同じバイト列（決定的）', async () => {
    const again = await buildBundles(items, null);
    const pick = (list: SeedBundle[]) =>
      list.filter((b) => b.kind === 'images' || b.kind === 'text').map((b) => declarationOf(b));
    expect(pick(again)).toEqual(pick(bundles));
  }, 120_000);
});

describe('宣言', () => {
  it('bytes / sha256 が実ファイルと一致し、宣言のスキーマを通る', () => {
    for (const b of bundles) {
      const d = declarationOf(b);
      expect(collectedFilesDeclarationSchema.safeParse(d).success, b.key).toBe(true);
      d.items.forEach((item, i) => {
        expect(item.bytes).toBe(b.files[i].data.length);
        expect(item.sha256).toBe(createHash('sha256').update(b.files[i].data).digest('hex'));
      });
    }
  });

  it('withBundleDeclarations 後の封筒が採録のスキーマを通り、束なしの採録は変わらない', () => {
    const declared = withBundleDeclarations(items, bundles);
    const withKeys = new Set(bundles.map((b) => b.key));
    for (const i of declared) {
      const r = collectedEnvelopeSchema.safeParse(i.envelope);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
      if (!withKeys.has(i.key)) expect(i.envelope.files).toBeUndefined();
    }
    expect(declared.filter((i) => i.envelope.files).length).toBe(withKeys.size);
  });
});
