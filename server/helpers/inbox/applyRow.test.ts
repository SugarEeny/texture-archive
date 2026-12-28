// @vitest-environment node
/**
 * 採録の一括反映の書き込み本体（`applyRow`）の結合テスト。
 *
 * content / priceRecord / collectedMetadata を deleteMany するため
 * 専用 numbered DB（test142）を使う（`.claude/rules/testing.md`）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { createTestDb } from '../../test/createTestApp';
import { applyRow } from './applyRow';
import type { RowWrite } from './applyPlanTypes';

const db = createTestDb('test142.db');
let dataDir: string;

/** 既定は「何も書かない」RowWrite。各テストは必要な項目だけ上書きする */
function baseWrite(contentId: number, collectedId = 1): RowWrite {
  return {
    contentId,
    collectedId,
    update: null,
    paid: null,
    list: null,
    description: null,
    thumbnailPath: null,
    linkPurchase: false
  };
}

async function makeContent(accessedAt: Date | null = null): Promise<number> {
  const content = await db.content.create({
    data: { title: 'テスト作品', contentTypeId: 'manga', path: null, accessedAt }
  });
  return content.id;
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-apply-row-'));
  // FK の都合で従属側から消す
  await db.collectedMetadata.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe('applyRow', () => {
  it('書くものが無ければ skipped を返し、何も書き換えない', async () => {
    const contentId = await makeContent();
    const result = await applyRow(db, dataDir, baseWrite(contentId));
    expect(result).toBe('skipped');
  });

  it('作品の欄を書く。accessedAt は進めない（一括で最近見たものが全滅しないため）', async () => {
    const fixedAccessedAt = new Date('2020-01-01T00:00:00.000Z');
    const contentId = await makeContent(fixedAccessedAt);

    const write: RowWrite = { ...baseWrite(contentId), update: { title: '新しい題名' } };
    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const after = await db.content.findUniqueOrThrow({ where: { id: contentId } });
    expect(after.title).toBe('新しい題名');
    expect(after.accessedAt?.toISOString()).toBe(fixedAccessedAt.toISOString());
  });

  it('日付だけの更新で日付が同じなら作品の時刻は消えない。日付が変われば外れる', async () => {
    const releasedAt = new Date('2026-02-01T14:52:00.000Z');
    const content = await db.content.create({
      data: {
        title: 'テスト作品',
        contentTypeId: 'manga',
        releaseDate: new Date('2026-02-01T00:00:00.000Z'),
        releasedAt
      }
    });

    await applyRow(db, dataDir, {
      ...baseWrite(content.id),
      update: { releaseDate: '2026-02-01' }
    });
    const same = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(same.releasedAt?.toISOString()).toBe(releasedAt.toISOString());

    await applyRow(db, dataDir, {
      ...baseWrite(content.id),
      update: { releaseDate: '2026-02-02' }
    });
    const changed = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(changed.releasedAt).toBeNull();
  });

  it('購入価格（paid）が無ければ新規作成する', async () => {
    const contentId = await makeContent();
    const acquiredAt = new Date('2024-05-01T00:00:00.000Z');
    const write: RowWrite = {
      ...baseWrite(contentId),
      paid: { price: 1000, currency: 'JPY', acquiredAt, recordId: null }
    };

    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const records = await db.priceRecord.findMany({ where: { contentId, priceType: 'paid' } });
    expect(records).toHaveLength(1);
    expect(Number(records[0]!.price)).toBe(1000);
    expect(records[0]!.acquiredAt.toISOString()).toBe(acquiredAt.toISOString());
    // baseAmount は resolveBaseAmount に決め直させる（JPY なので額面がそのまま入る）
    expect(Number(records[0]!.baseAmount)).toBe(1000);
  });

  it('購入価格の時刻不明の印も書く', async () => {
    const contentId = await makeContent();
    const write: RowWrite = {
      ...baseWrite(contentId),
      paid: {
        price: 1000,
        currency: 'JPY',
        acquiredAt: new Date('2024-05-01T00:00:00.000Z'),
        acquiredTimeKnown: false,
        recordId: null
      }
    };
    await applyRow(db, dataDir, write);
    const [record] = await db.priceRecord.findMany({ where: { contentId, priceType: 'paid' } });
    expect(record!.acquiredTimeKnown).toBe(false);
  });

  it('既存の paid を上書きしても行の id は変わらない（取り込み印が生きたまま残る）', async () => {
    const contentId = await makeContent();
    const existing = await db.priceRecord.create({
      data: { contentId, priceType: 'paid', price: 500, currency: 'JPY' }
    });
    const write: RowWrite = {
      ...baseWrite(contentId),
      paid: {
        price: 800,
        currency: 'JPY',
        acquiredAt: new Date('2024-01-01T00:00:00.000Z'),
        recordId: existing.id
      }
    };

    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const records = await db.priceRecord.findMany({ where: { contentId, priceType: 'paid' } });
    expect(records).toHaveLength(1);
    expect(records[0]!.id).toBe(existing.id);
    expect(Number(records[0]!.price)).toBe(800);
  });

  it('定価（list）は acquiredAt を指定せず既定のまま作る', async () => {
    const contentId = await makeContent();
    const write: RowWrite = {
      ...baseWrite(contentId),
      list: { price: 2000, currency: 'JPY', recordId: null }
    };

    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const records = await db.priceRecord.findMany({ where: { contentId, priceType: 'list' } });
    expect(records).toHaveLength(1);
    expect(Number(records[0]!.price)).toBe(2000);
  });

  it('紹介文は Content.description に書く（記事の行は作らない）', async () => {
    const contentId = await makeContent();
    const write: RowWrite = { ...baseWrite(contentId), description: '紹介文です' };

    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const row = await db.content.findUniqueOrThrow({
      where: { id: contentId },
      omit: { description: false }
    });
    expect(row.description).toBe('紹介文です');
    expect(await db.content.count({ where: { parentContentId: contentId } })).toBe(0);
  });

  it('紹介文が既にあれば本文を差し替える', async () => {
    const contentId = await makeContent();
    await db.content.update({ where: { id: contentId }, data: { description: '旧' } });

    await applyRow(db, dataDir, { ...baseWrite(contentId), description: '新' });

    const row = await db.content.findUniqueOrThrow({
      where: { id: contentId },
      omit: { description: false }
    });
    expect(row.description).toBe('新');
  });

  it('linkPurchase が true なら取り込み印（priceRecordId）を張る', async () => {
    const contentId = await makeContent();
    const platform = await db.platform.create({ data: { name: 'テストプラットフォーム' } });
    const collected = await db.collectedMetadata.create({
      data: {
        platformId: platform.id,
        externalId: 'ext-1',
        url: 'https://example.com/item',
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    });
    const write: RowWrite = {
      ...baseWrite(contentId, collected.id),
      paid: { price: 1000, currency: 'JPY', acquiredAt: new Date(), recordId: null },
      linkPurchase: true
    };

    await applyRow(db, dataDir, write);

    const after = await db.collectedMetadata.findUniqueOrThrow({ where: { id: collected.id } });
    expect(after.priceRecordId).not.toBeNull();
  });

  it('採録のサムネイルを処理して作品のサムネイルとして保存する', async () => {
    const contentId = await makeContent();
    const sourceRel = '.inbox/thumbnails/test.png';
    const sourceAbs = path.join(dataDir, sourceRel);
    fs.mkdirSync(path.dirname(sourceAbs), { recursive: true });
    const png = await sharp({
      create: { width: 20, height: 10, channels: 3, background: { r: 1, g: 2, b: 3 } }
    })
      .png()
      .toBuffer();
    fs.writeFileSync(sourceAbs, png);

    const write: RowWrite = { ...baseWrite(contentId), thumbnailPath: sourceRel };
    const result = await applyRow(db, dataDir, write);

    expect(result).toBe('applied');
    const after = await db.content.findUniqueOrThrow({ where: { id: contentId } });
    expect(after.thumbnailPath).toMatch(/thumbnail\.webp$/);
    const savedAbs = path.join(dataDir, after.thumbnailPath!);
    expect(fs.existsSync(savedAbs)).toBe(true);
  });
});
