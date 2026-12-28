// @vitest-environment node
/**
 * 採録の削除（`collectedDelete.ts`）の結合テスト。単品 `DELETE /:id`・一括
 * `POST /batch-delete`・下見 `POST /batch-delete/preview` の3口をまとめて見る。
 *
 * `createTestApp` を使わず express を手組みするのは `inbox.test.ts` と同じ理由
 * （あちらは errorHandler をルータより先に登録しており HttpError の status を検証できない）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createInboxRouter } from './inbox';
import { requiredScopeFor } from '../helpers/apiScopeRules';
import {
  saveCollectedThumbnail,
  validateCollectedThumbnail
} from '../helpers/inbox/collectedThumbnail';
import { fileSetDir } from '../helpers/inbox/files/fileSetPaths';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// content / collectedMetadata を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../prisma/test160.db');
const db = createDb(`file:${testDbPath}`);
// 実 data/ を指すとユーザーの実データを触るため隔離する（inbox.test.ts と同じ理由）
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-delete-'));

const PLATFORM = 'テストプラットフォーム（削除）'.normalize('NFC');
/** 応答に混ざっていないことを見るための、他の値と衝突しない金額 */
const PURCHASE_AMOUNT = 45678;

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(stubAuth());
app.use('/api', createInboxRouter(db, dataDir));
app.use(errorHandler);

// role を出し分ける必要があるので admin の app とは別に role=user の app を組む
// （writeGuard は挟まない。ここで見たいのはルータ自身が admin を強制していること）
const userApp = express();
userApp.use(express.json({ limit: '2mb' }));
userApp.use(stubAuth({ role: 'user' }));
userApp.use('/api', createInboxRouter(db, dataDir));
userApp.use(errorHandler);

/** 最小の有効な PNG（1x1） */
const THUMB_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk' +
  'YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let platformId: number;
let seq = 0;

function nextExternalId(): string {
  seq += 1;
  return `DEL-${seq}`;
}

interface CreateCollectedOptions {
  externalId?: string;
  withThumbnail?: boolean;
  purchasedAt?: Date;
  price?: number;
  currency?: string;
  priceRecordId?: string;
}

/** 採録行を1つ作る。`withThumbnail` を付けると実ファイルも保存する */
async function createCollected(options: CreateCollectedOptions = {}) {
  const externalId = options.externalId ?? nextExternalId();
  let thumbnailPath: string | null = null;
  if (options.withThumbnail) {
    const validated = validateCollectedThumbnail(THUMB_PNG);
    thumbnailPath = await saveCollectedThumbnail(dataDir, platformId, externalId, validated);
  }
  return db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: `採録-${externalId}`, creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-01T00:00:00.000Z'),
      thumbnailPath,
      purchasedAt: options.purchasedAt,
      price: options.price,
      currency: options.currency ?? (options.price !== undefined ? 'JPY' : undefined),
      priceRecordId: options.priceRecordId
    }
  });
}

/** 束の行と、中にファイルを1つ置いたディレクトリを作る（実体ファイルの削除を見るため） */
async function createFileSet(collectedId: number, state: 'pending' | 'complete') {
  const set = await db.collectedFileSet.create({
    data: {
      collectedId,
      state,
      kind: 'images',
      manifest: '[]',
      fileCount: 1,
      totalBytes: 1n,
      collectedAt: new Date('2026-09-01T00:00:00.000Z')
    }
  });
  const dir = fileSetDir(dataDir, set.id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '0001.png'), 'x');
  return dir;
}

const del = (id: number | string, agent = app) =>
  request(agent).delete(`/api/inbox/collected/${id}`);
const batchDelete = (body: unknown, agent = app) =>
  request(agent)
    .post('/api/inbox/collected/batch-delete')
    .send(body as object);
const preview = (body: unknown, agent = app) =>
  request(agent)
    .post('/api/inbox/collected/batch-delete/preview')
    .send(body as object);

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  // content は priceRecord を Cascade で持ち、priceRecord は platform を経由しないが
  // collectedMetadata が price_record_id を unique 参照するので先に消す（inbox.test.ts と同順）
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: PLATFORM } });
  platformId = platform.id;
  // db push 直後の DB はマスタが空なので、FK が要求するものはここで用意する
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('DELETE /api/inbox/collected/:id', () => {
  it('200 で行が消える', async () => {
    const created = await createCollected();

    const res = await del(created.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1 });
    expect(await db.collectedMetadata.findUnique({ where: { id: created.id } })).toBeNull();
  });

  it('サムネイル実体も消える', async () => {
    const created = await createCollected({ withThumbnail: true });
    const absolutePath = path.join(dataDir, created.thumbnailPath!);
    expect(fs.existsSync(absolutePath)).toBe(true);

    const res = await del(created.id);

    expect(res.status).toBe(200);
    expect(fs.existsSync(absolutePath)).toBe(false);
  });

  it('実体ファイルの束（受信途中・完了済み）のディレクトリも消える', async () => {
    const created = await createCollected();
    const pendingDir = await createFileSet(created.id, 'pending');
    const completeDir = await createFileSet(created.id, 'complete');

    const res = await del(created.id);

    expect(res.status).toBe(200);
    expect(await db.collectedFileSet.count({ where: { collectedId: created.id } })).toBe(0);
    expect(fs.existsSync(pendingDir)).toBe(false);
    expect(fs.existsSync(completeDir)).toBe(false);
  });

  it('thumbnailPath が null でも 200', async () => {
    const created = await createCollected();
    expect(created.thumbnailPath).toBeNull();

    const res = await del(created.id);

    expect(res.status).toBe(200);
  });

  it('存在しない id は 404', async () => {
    const res = await del(999999);
    expect(res.status).toBe(404);
  });

  it('非数値 id は 404（Prisma 例外 = 500 を避ける）', async () => {
    const res = await del('abc');
    expect(res.status).toBe(404);
  });

  it('role=user は 403（行は残る）', async () => {
    const created = await createCollected();

    const res = await del(created.id, userApp);

    expect(res.status).toBe(403);
    expect(await db.collectedMetadata.findUnique({ where: { id: created.id } })).not.toBeNull();
  });
});

describe('POST /api/inbox/collected/batch-delete', () => {
  it('指定した行だけ消え、残す行は残る', async () => {
    const target = await createCollected();
    const keep = await createCollected();

    const res = await batchDelete({ ids: [target.id] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1 });
    expect(await db.collectedMetadata.findUnique({ where: { id: target.id } })).toBeNull();
    expect(await db.collectedMetadata.findUnique({ where: { id: keep.id } })).not.toBeNull();
  });

  it('消した行の束のディレクトリだけ消え、残す行の束は残る', async () => {
    const target = await createCollected();
    const keep = await createCollected();
    const targetDir = await createFileSet(target.id, 'complete');
    const keepDir = await createFileSet(keep.id, 'complete');

    await batchDelete({ ids: [target.id] });

    expect(fs.existsSync(targetDir)).toBe(false);
    expect(fs.existsSync(keepDir)).toBe(true);
  });

  it('存在しない id が混ざっていても 200 で、deleted は実数', async () => {
    const target = await createCollected();

    const res = await batchDelete({ ids: [target.id, 999999, 999998] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1 });
  });

  it('2回目は deleted: 0（冪等）', async () => {
    const target = await createCollected();
    await batchDelete({ ids: [target.id] });

    const res = await batchDelete({ ids: [target.id] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 0 });
  });

  it.each([
    ['空配列', { ids: [] }],
    ['非配列', { ids: 'not-an-array' }],
    ['非配列（オブジェクト）', { ids: { 0: 1 } }],
    ['整数でない要素', { ids: [1, 1.5] }],
    ['文字列要素', { ids: [1, '2'] }],
    ['ids 自体が欠落', {}]
  ])('%s は 400', async (_label, body) => {
    const res = await batchDelete(body);
    expect(res.status).toBe(400);
    expect(res.body.issues).toBeDefined();
  });

  it('上限（500件）を超えたら400、ちょうど500件は通る', async () => {
    const over = await batchDelete({ ids: Array.from({ length: 501 }, (_, i) => i + 1) });
    expect(over.status).toBe(400);

    const atLimit = await batchDelete({ ids: Array.from({ length: 500 }, (_, i) => i + 1) });
    // 存在しない id ばかりなので 200 / deleted: 0（400 にならないことが確認したい点）
    expect(atLimit.status).toBe(200);
    expect(atLimit.body).toEqual({ deleted: 0 });
  });

  it('紐付け済み・購入ありの行も消せ、PriceRecord と Content は1件も変わらない', async () => {
    const externalId = nextExternalId();
    const content = await db.content.create({
      data: {
        title: '紐付け済みの作品',
        contentTypeId: 'manga',
        platformId,
        externalId
      }
    });
    const priceRecord = await db.priceRecord.create({
      data: { contentId: content.id, priceType: 'paid', price: 1000, currency: 'JPY' }
    });
    const collected = await createCollected({
      externalId,
      purchasedAt: new Date('2026-08-01T00:00:00+09:00'),
      price: PURCHASE_AMOUNT,
      currency: 'JPY',
      priceRecordId: priceRecord.id
    });

    const beforeContent = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    const beforePriceRecord = await db.priceRecord.findUniqueOrThrow({
      where: { id: priceRecord.id }
    });

    const res = await batchDelete({ ids: [collected.id] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 1 });
    expect(await db.collectedMetadata.findUnique({ where: { id: collected.id } })).toBeNull();
    expect(await db.content.count()).toBe(1);
    expect(await db.priceRecord.count()).toBe(1);
    const afterContent = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    const afterPriceRecord = await db.priceRecord.findUniqueOrThrow({
      where: { id: priceRecord.id }
    });
    expect(afterContent).toEqual(beforeContent);
    expect(afterPriceRecord).toEqual(beforePriceRecord);
  });

  it('応答に金額の値が出ない', async () => {
    const collected = await createCollected({
      purchasedAt: new Date('2026-08-01T00:00:00+09:00'),
      price: PURCHASE_AMOUNT,
      currency: 'JPY'
    });

    const res = await batchDelete({ ids: [collected.id] });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(String(PURCHASE_AMOUNT));
  });

  it('role=user は 403', async () => {
    const created = await createCollected();

    const res = await batchDelete({ ids: [created.id] }, userApp);

    expect(res.status).toBe(403);
    expect(await db.collectedMetadata.findUnique({ where: { id: created.id } })).not.toBeNull();
  });
});

describe('POST /api/inbox/collected/batch-delete/preview', () => {
  it('下見の3つの数が正しい', async () => {
    const externalId = nextExternalId();
    await db.content.create({
      data: { title: '紐付け先', contentTypeId: 'manga', platformId, externalId }
    });
    const linkedAndPurchased = await createCollected({
      externalId,
      purchasedAt: new Date('2026-08-01T00:00:00+09:00'),
      price: 3000,
      currency: 'JPY'
    });
    const unlinkedOnly = await createCollected();
    const purchasedOnly = await createCollected({
      purchasedAt: new Date('2026-08-02T00:00:00+09:00'),
      price: 4000,
      currency: 'JPY'
    });

    const res = await preview({
      ids: [linkedAndPurchased.id, unlinkedOnly.id, purchasedOnly.id]
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ total: 3, linked: 1, purchased: 2 });
  });

  it('既に消えた id は total に数えない', async () => {
    const kept = await createCollected();
    const alreadyGone = await createCollected();
    await db.collectedMetadata.delete({ where: { id: alreadyGone.id } });

    const res = await preview({ ids: [kept.id, alreadyGone.id] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ total: 1, linked: 0, purchased: 0 });
  });

  it('何も書かない（採録行が1件も消えない）', async () => {
    const created = await createCollected();

    const res = await preview({ ids: [created.id] });

    expect(res.status).toBe(200);
    expect(await db.collectedMetadata.findUnique({ where: { id: created.id } })).not.toBeNull();
  });

  it('応答に金額の値が出ない', async () => {
    const created = await createCollected({
      purchasedAt: new Date('2026-08-01T00:00:00+09:00'),
      price: PURCHASE_AMOUNT,
      currency: 'JPY'
    });

    const res = await preview({ ids: [created.id] });

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(String(PURCHASE_AMOUNT));
  });

  it.each([
    ['空配列', { ids: [] }],
    ['非配列', { ids: 'not-an-array' }],
    ['整数でない要素', { ids: [1.5] }]
  ])('%s は 400', async (_label, body) => {
    const res = await preview(body);
    expect(res.status).toBe(400);
    expect(res.body.issues).toBeDefined();
  });

  it('role=user は 403', async () => {
    const created = await createCollected();

    const res = await preview({ ids: [created.id] }, userApp);

    expect(res.status).toBe(403);
  });
});

/**
 * スコープの単体確認。`requiredScopeFor` を直接呼ぶ（apiScopeRules.test.ts と同じ形）。
 * ここに置くのは削除3口のスコープが一体で読めるようにするため。
 */
describe('requiredScopeFor — 採録の削除', () => {
  it('単品削除・一括削除は admin', () => {
    expect(requiredScopeFor('DELETE', '/inbox/collected/1')).toBe('admin');
    expect(requiredScopeFor('POST', '/inbox/collected/batch-delete')).toBe('admin');
    expect(requiredScopeFor('POST', '/inbox/collected/batch-delete/preview')).toBe('admin');
  });

  it('DELETE /inbox/collected（複数形に見えるパス）は null で fail-closed', () => {
    // ルール表に無いパスは 403 側へ倒れる。inbox:write を黙って継がないことの固定
    expect(requiredScopeFor('DELETE', '/inbox/collected')).toBeNull();
  });
});
