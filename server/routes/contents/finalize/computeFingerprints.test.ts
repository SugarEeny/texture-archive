// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../../helpers/prismaClient';
import { defaultAppSettings } from '../../../helpers/appSettings';
import { writeAppSettings } from '../../../helpers/appSettings';
import { computeFingerprints } from './computeFingerprints';
import type { StepCode } from '../../../helpers/finalizeStream';

const testDbPath = path.resolve(__dirname, '../../../../prisma/test115.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let steps: StepCode[];
const writeProgress = (s: StepCode): void => {
  steps.push(s);
};

async function makeManga(): Promise<number> {
  const c = await db.content.create({
    data: { title: 'fp', contentTypeId: 'manga', path: 'contents/other/1' },
  });
  await db.imageMeta.createMany({
    data: Array.from({ length: 20 }, (_, i) => ({
      contentId: c.id,
      fileIndex: 0,
      entryIndex: i,
      pHash64: (0x1234567890abcdefn + BigInt(i * 0x9999)).toString(16).padStart(16, '0'),
      pHash256: 'a'.repeat(64),
    })),
  });
  return c.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-fp-finalize-'));
  steps = [];
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const id of ['manga', 'game']) {
    await db.contentType.upsert({ where: { id }, create: { id, name: id }, update: {} });
  }
});
afterEach(() => fs.rmSync(dataDir, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

describe('computeFingerprints', () => {
  it('設定ファイルが無ければ既定で計算する', async () => {
    const id = await makeManga();
    await computeFingerprints(db, dataDir, id, 'manga', writeProgress);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBeGreaterThan(0);
    expect(steps).toContain('fingerprinting');
  });

  it('設定で切ってあれば計算しない', async () => {
    const id = await makeManga();
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      duplicates: { fingerprintOnUpload: { image: false, video: true, audio: true } },
    });
    await computeFingerprints(db, dataDir, id, 'manga', writeProgress);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBe(0);
    // 進捗イベントも出さない（何もしていないので）
    expect(steps).not.toContain('fingerprinting');
  });

  it('種別ごとに独立して効く', async () => {
    const id = await makeManga();
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      duplicates: { fingerprintOnUpload: { image: true, video: false, audio: false } },
    });
    await computeFingerprints(db, dataDir, id, 'manga', writeProgress);
    expect(await db.contentFingerprint.count({ where: { contentId: id } })).toBeGreaterThan(0);
  });

  it('指紋を取れない種別なら設定を読むまでもなく何もしない', async () => {
    const c = await db.content.create({
      data: { title: 'g', contentTypeId: 'game', path: 'contents/other/2' },
    });
    await computeFingerprints(db, dataDir, c.id, 'game', writeProgress);
    expect(steps).toEqual([]);
  });

  it('失敗しても投げない（finalize は成功させる）', async () => {
    // 存在しない作品を渡すと persistFingerprints 側で落ちるが、握り潰す
    await expect(
      computeFingerprints(db, dataDir, 999_999, 'manga', writeProgress)
    ).resolves.toBeUndefined();
  });
});
