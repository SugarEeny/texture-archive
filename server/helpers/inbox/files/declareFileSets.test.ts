// @vitest-environment node
/**
 * 配列の宣言（kind ごとの束）の結合テスト（実 DB + 一時 dataDir）。
 *
 * collectedFileSet を作る・消すため専用 numbered DB（test184）を使う。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../../test/createTestApp';
import { declareFileSets } from './declareFileSets';
import type { CollectedFiles } from './collectedFilesSchema';
import { writeAppSettings, defaultAppSettings } from '../../appSettings';

const db = createTestDb('test184.db');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-declare-filesets-'));

const COLLECTED_AT = '2026-10-03T00:00:00.000Z';
const GIB = 1024 * 1024 * 1024;
const sha = (seed: string): string => seed.repeat(64).slice(0, 64);
const plenty = { getFreeBytes: async () => 1024 * GIB };

const images = (): CollectedFiles => ({
  kind: 'images',
  items: [{ bytes: 100, sha256: sha('a') }]
});
const audio = (name?: string): CollectedFiles => ({
  kind: 'audio',
  items: [{ bytes: 200, sha256: sha('b'), ...(name === undefined ? {} : { name }) }]
});

let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `FSS-${seq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: `採録-${externalId}`, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date(COLLECTED_AT)
    },
    select: { id: true }
  });
  return row.id;
}

const declare = (
  collectedId: number,
  files: CollectedFiles[],
  over: {
    outcome?: 'created' | 'updated' | 'kept';
    getFreeBytes?: () => Promise<number | null>;
  } = {}
) =>
  declareFileSets(
    db,
    dataDir,
    { collectedId, outcome: over.outcome ?? 'created', collectedAt: COLLECTED_AT, files },
    { getFreeBytes: over.getFreeBytes ?? plenty.getFreeBytes }
  );

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  platformId = (await db.platform.create({ data: { name: '束テスト2' } })).id;
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('declareFileSets', () => {
  it('kind ごとに束を作り、結果は宣言と同じ順に kind 付きで返る', async () => {
    const collectedId = await createCollected();

    const results = await declare(collectedId, [audio(), images()]);

    expect(results.map((r) => [r.kind, r.outcome])).toEqual([
      ['audio', 'pending'],
      ['images', 'pending']
    ]);
    expect(await db.collectedFileSet.count({ where: { collectedId, state: 'pending' } })).toBe(2);
  });

  it('全体の上限は配列の順に累積で判定する（2 つ目の kind だけ over-quota）', async () => {
    const collectedId = await createCollected();
    // 全体の上限を 20 GiB にする。audio 8 GiB は通り、続く video 16 GiB は累積 24 GiB で超える
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      uploads: { ...defaultAppSettings.uploads, inboxFilesTotalBytes: 20 * GIB }
    });
    const audioBig: CollectedFiles = {
      kind: 'audio',
      items: Array.from({ length: 4 }, (_, i) => ({ bytes: 2 * GIB, sha256: sha(String(i)) }))
    };
    const videoBig: CollectedFiles = {
      kind: 'video',
      items: Array.from({ length: 2 }, (_, i) => ({ bytes: 8 * GIB, sha256: sha(`f${i}`) }))
    };

    let results;
    try {
      results = await declare(collectedId, [audioBig, videoBig]);
    } finally {
      await writeAppSettings(dataDir, defaultAppSettings);
    }

    expect(results.map((r) => [r.kind, r.outcome])).toEqual([
      ['audio', 'pending'],
      ['video', 'over-quota']
    ]);
    const rows = await db.collectedFileSet.findMany({ where: { collectedId } });
    expect(rows.map((r) => r.kind)).toEqual(['audio']);
  });

  it('ディスクの空きも累積で判定する（2 つ目の kind だけ disk-full）', async () => {
    const collectedId = await createCollected();
    // 既定の予備は 1 GiB。使える空きは 5 GiB
    const other = (bytes: number, seed: string, kind: 'other' | 'audio'): CollectedFiles => ({
      kind,
      items: [{ bytes, sha256: sha(seed) }]
    });

    const results = await declare(
      collectedId,
      [other(3 * GIB, 'd', 'other'), other(3 * GIB, 'e', 'audio')],
      { getFreeBytes: async () => 6 * GIB }
    );
    expect(results.map((r) => r.outcome)).toEqual(['pending', 'disk-full']);
  });

  it('kept なら全 kind が kept で、束は作らない', async () => {
    const collectedId = await createCollected();

    const results = await declare(collectedId, [images(), audio()], { outcome: 'kept' });

    expect(results).toEqual([
      { kind: 'images', outcome: 'kept' },
      { kind: 'audio', outcome: 'kept' }
    ]);
    expect(await db.collectedFileSet.count({ where: { collectedId } })).toBe(0);
  });

  it('宣言から外れた kind の束には触らない', async () => {
    const collectedId = await createCollected();
    await declare(collectedId, [images(), audio()]);

    // 2 回目は audio だけを宣言（images は宣言から外れる）
    const results = await declare(collectedId, [audio()], { outcome: 'updated' });

    expect(results.map((r) => r.outcome)).toEqual(['pending']);
    const rows = await db.collectedFileSet.findMany({ where: { collectedId } });
    expect(rows.map((r) => r.kind).sort()).toEqual(['audio', 'images']);
  });

  it('name は names 列に JSON 配列で保存され（名前の無い要素は null）、manifest には入らない', async () => {
    const collectedId = await createCollected();
    const files: CollectedFiles = {
      kind: 'other',
      items: [
        { bytes: 10, sha256: sha('1'), name: '壁紙.zip' },
        { bytes: 20, sha256: sha('2') }
      ]
    };

    await declare(collectedId, [files]);

    const row = await db.collectedFileSet.findFirstOrThrow({ where: { collectedId } });
    expect(JSON.parse(row.names as string)).toEqual(['壁紙.zip', null]);
    expect(JSON.parse(row.manifest)).toEqual([
      { bytes: 10, sha256: sha('1') },
      { bytes: 20, sha256: sha('2') }
    ]);
  });

  it('名前の無い宣言なら names は null', async () => {
    const collectedId = await createCollected();
    await declare(collectedId, [audio()]);
    const row = await db.collectedFileSet.findFirstOrThrow({ where: { collectedId } });
    expect(row.names).toBeNull();
  });

  it('同じ宣言（使い回し・unchanged）の再投函でも最新の名前で上書きする', async () => {
    const collectedId = await createCollected();
    const first = await declare(collectedId, [audio('旧.wav')]);
    const setId = (first[0] as { setId: number }).setId;

    // pending の使い回し
    const reuse = await declare(collectedId, [audio('新.wav')], { outcome: 'updated' });
    expect(reuse[0]).toMatchObject({ outcome: 'pending', setId });
    expect(
      JSON.parse(
        (await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).names as string
      )
    ).toEqual(['新.wav']);

    // complete 化した後の unchanged
    await db.collectedFileSet.update({
      where: { id: setId },
      data: { state: 'complete', completedAt: new Date(COLLECTED_AT) }
    });
    const same = await declare(collectedId, [audio('さらに新.wav')], { outcome: 'updated' });
    expect(same[0]).toEqual({ kind: 'audio', outcome: 'unchanged' });
    expect(
      JSON.parse(
        (await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).names as string
      )
    ).toEqual(['さらに新.wav']);

    // 名前を外した宣言なら null へ
    await declare(collectedId, [audio()], { outcome: 'updated' });
    expect(
      (await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).names
    ).toBeNull();
  });
});
