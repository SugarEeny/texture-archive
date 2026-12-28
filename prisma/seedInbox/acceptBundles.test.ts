// @vitest-environment node
/**
 * 束の宣言 → 受け入れの結合テスト（実 DB + 一時 dataDir）。
 * collectedMetadata / collectedFileSet / platform を無条件に消すため専用 numbered DB（test242）を使う。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { collectedEnvelopeSchema } from '../../server/helpers/inbox/collectedSchema';
import { declareFileSet } from '../../server/helpers/inbox/files/declareFileSet';
import { declareFileSets } from '../../server/helpers/inbox/files/declareFileSets';
import { fileSetDir } from '../../server/helpers/inbox/files/fileSetPaths';
import { saveCollected } from '../../server/helpers/inbox/saveCollected';
import { createTestDb } from '../../server/test/createTestApp';
import { findFfmpeg } from '../seedFiles/avGenerate';
import { acceptBundleFiles } from './acceptBundles';
import { buildCollectedItems, type SeedCollectedItem } from './collectedEnvelopes';
import { buildBundles, withBundleDeclarations, type SeedBundle } from './collectedBundles';

const db = createTestDb('test242.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-accept-bundles-'));
const deps = { getFreeBytes: async () => null };

let ffmpeg: string | null = null;
let bundles: SeedBundle[] = [];
let declared: SeedCollectedItem[] = [];

beforeAll(async () => {
  ffmpeg = await findFfmpeg();
  const items = buildCollectedItems(new Date('2026-11-04T03:00:00.000Z'));
  bundles = await buildBundles(items, ffmpeg);
  declared = withBundleDeclarations(items, bundles).filter((i) => i.envelope.files);
}, 120_000);

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** route（server/routes/inbox/collected.ts）と同じ順: 保存 → 宣言 → 受け入れ */
async function post(item: SeedCollectedItem) {
  const envelope = collectedEnvelopeSchema.parse(item.envelope);
  const saved = await saveCollected(db, envelope);
  const base = { collectedId: saved.id, outcome: saved.outcome, collectedAt: envelope.collectedAt };
  const files = envelope.files;
  if (!files) throw new Error('files なし');
  const results = Array.isArray(files)
    ? await declareFileSets(db, dataDir, { ...base, files }, deps)
    : [{ kind: files.kind, ...(await declareFileSet(db, dataDir, { ...base, files }, deps)) }];
  return { saved, results };
}

describe('acceptBundleFiles', () => {
  it('束のある採録を全部流すと、受信待ち以外は complete になる', async () => {
    for (const item of declared) {
      const { saved, results } = await post(item);
      const bundle = bundles.find((b) => b.key === item.key);
      if (!bundle) throw new Error(item.key);
      const result = results[0];
      expect(result.outcome, item.key).toBe('pending');
      const accepted = await acceptBundleFiles(db, dataDir, result, bundle);
      expect(accepted).toEqual(bundle.acceptIndices);

      const set = await db.collectedFileSet.findFirstOrThrow({
        where: { collectedId: saved.id, kind: bundle.kind }
      });
      const partial = bundle.acceptIndices.length < bundle.files.length;
      expect(set.state, item.key).toBe(partial ? 'pending' : 'complete');
      expect(set.fileCount).toBe(bundle.files.length);
    }
  }, 120_000);

  it('受信待ちの束は残りの index が正しく、ディスクには受け入れた分だけある', async () => {
    const item = declared.find(
      (i) =>
        bundles.find((b) => b.key === i.key)?.acceptIndices.length !==
        bundles.find((b) => b.key === i.key)?.files.length
    );
    if (!item) throw new Error('受信待ちの採録が無い');
    const bundle = bundles.find((b) => b.key === item.key) as SeedBundle;
    const { results } = await post(item);
    const result = results[0];
    if (result.outcome !== 'pending') throw new Error('pending でない');
    expect(result.remaining).toEqual(bundle.files.map((_, i) => i));
    await acceptBundleFiles(db, dataDir, result, bundle);
    expect(fs.readdirSync(fileSetDir(dataDir, result.setId))).toHaveLength(
      bundle.acceptIndices.length
    );
    // 同じ宣言を再投函すると、残りだけが pending で返る
    const again = (await post(item)).results[0];
    if (again.outcome !== 'pending') throw new Error('pending でない');
    expect(again.remaining).toEqual(
      bundle.files.map((_, i) => i).slice(bundle.acceptIndices.length)
    );
  });

  it('pending 以外の応答では何も受け入れない', async () => {
    const bundle = bundles[0];
    expect(await acceptBundleFiles(db, dataDir, { outcome: 'unchanged' }, bundle)).toEqual([]);
    expect(await acceptBundleFiles(db, dataDir, { outcome: 'kept' }, bundle)).toEqual([]);
  });

  it('宣言と違う中身は理由付きで throw する', async () => {
    const item = declared.find(
      (i) =>
        i.envelope.files && !Array.isArray(i.envelope.files) && i.envelope.files.kind === 'images'
    );
    if (!item) throw new Error('images の採録が無い');
    const bundle = bundles.find((b) => b.key === item.key) as SeedBundle;
    const { results } = await post(item);
    const broken: SeedBundle = {
      ...bundle,
      files: bundle.files.map((f) => ({ ...f, data: Buffer.from('壊れた中身') }))
    };
    await expect(acceptBundleFiles(db, dataDir, results[0], broken)).rejects.toThrow(
      /size-mismatch|hash-mismatch/
    );
  });
});
