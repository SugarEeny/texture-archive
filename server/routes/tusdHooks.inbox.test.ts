// @vitest-environment node
/**
 * tusd の post-finish フックが「採録の実体ファイル（inbox）」へ振り分ける経路の結合テスト
 * （pre-finish では採録を処理しないことも確かめる）
 * （実 DB + 一時ディレクトリ）。staging 経路・純粋関数の網羅は tusdHooks.test.ts 側。
 *
 * collectedFileSet を作る・消すため専用 numbered DB（test173）を使う。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { serverEvents } from '../helpers/serverEvents/serverEventHub';
import { createTestDb } from '../test/createTestApp';
import { createTusdHookRouter } from './tusdHooks';
import { fileSetDir, storedFileName } from '../helpers/inbox/files/fileSetPaths';
import { TUSD_UPLOAD_DIR_NAME } from '../helpers/tusInfo';
import {
  markUploadStart,
  isFileSetActive,
  resetUploadActivityForTest
} from '../helpers/inbox/files/uploadActivity';

// 実処理はそのまま通しつつ、呼び出し回数の確認と、処理中の状態を作るための差し替えを可能にする
vi.mock('../helpers/inbox/files/acceptCollectedFile', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../helpers/inbox/files/acceptCollectedFile')>();
  return { ...actual, acceptCollectedFile: vi.fn(actual.acceptCollectedFile) };
});
import { acceptCollectedFile } from '../helpers/inbox/files/acceptCollectedFile';

const db = createTestDb('test173.db');
const COLLECTED_AT = new Date('2026-09-23T00:00:00.000Z');

let dataDir: string;
let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `TH-${seq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: '採録', creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: COLLECTED_AT
    },
    select: { id: true }
  });
  return row.id;
}

async function createPendingSet(
  collectedId: number,
  bytes: number,
  sha256: string
): Promise<number> {
  const row = await db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'pending',
      kind: 'images',
      manifest: JSON.stringify([{ bytes, sha256 }]),
      fileCount: 1,
      totalBytes: BigInt(bytes),
      collectedAt: COLLECTED_AT
    },
    select: { id: true }
  });
  await fs.promises.mkdir(fileSetDir(dataDir, row.id), { recursive: true });
  return row.id;
}

/** `.tusd_uploads/<id>`（本体）と `.info`（MetaData）を置く */
function seedTusdUpload(uploadId: string, body: Buffer, metaData: Record<string, string>) {
  const dir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, uploadId), body);
  fs.writeFileSync(
    path.join(dir, `${uploadId}.info`),
    JSON.stringify({ ID: uploadId, MetaData: metaData })
  );
}

function tusdUploadExists(uploadId: string): boolean {
  return fs.existsSync(path.join(dataDir, TUSD_UPLOAD_DIR_NAME, uploadId));
}
function tusdInfoExists(uploadId: string): boolean {
  return fs.existsSync(path.join(dataDir, TUSD_UPLOAD_DIR_NAME, `${uploadId}.info`));
}

async function makePng(): Promise<Buffer> {
  return sharp({
    create: { width: 4, height: 4, channels: 3, background: { r: 1, g: 2, b: 3 } }
  })
    .png()
    .toBuffer();
}

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function postHook(
  app: express.Application,
  metaData: Record<string, string>,
  uploadId: string,
  type = 'post-finish'
) {
  return request(app)
    .post('/internal/tusd-hooks')
    .send({
      Type: type,
      Event: { Upload: { ID: uploadId, MetaData: metaData } }
    });
}

beforeEach(async () => {
  resetUploadActivityForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tusdhook-inbox-'));
  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: 'tusd hook inbox テスト' } });
  platformId = platform.id;
});

afterAll(async () => {
  await db.$disconnect();
});

function makeApp(): express.Application {
  const app = express();
  app.use(express.json());
  app.use('/internal/tusd-hooks', createTusdHookRouter(dataDir, db));
  return app;
}

describe('POST /internal/tusd-hooks — inboxSetId あり', () => {
  it('束ディレクトリに 0001.png ができ、.tusd_uploads の本体と .info が消える', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    seedTusdUpload('up-ok', png, { inboxSetId: String(setId), inboxIndex: '0' });

    const res = await postHook(makeApp(), { inboxSetId: String(setId), inboxIndex: '0' }, 'up-ok');

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(fileSetDir(dataDir, setId), storedFileName(0, 'png')))).toBe(
      true
    );
    expect(tusdUploadExists('up-ok')).toBe(false);
    expect(tusdInfoExists('up-ok')).toBe(false);
    // staging には何も作られない
    expect(fs.existsSync(path.join(dataDir, '.staging'))).toBe(false);
  });

  // pre-finish は完了の応答を待たせる。採録はファイル全体の SHA-256 を読み直すため、ここで処理すると
  // 大きなファイルほど応答が遅れ、拡張機能が失敗とみなしうる。採録は post-finish でだけ処理する
  it('pre-finish では処理しない（本体も .info も残り、検証も走らない）', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    seedTusdUpload('up-pre', png, { inboxSetId: String(setId), inboxIndex: '0' });
    vi.mocked(acceptCollectedFile).mockClear();

    const res = await postHook(
      makeApp(),
      { inboxSetId: String(setId), inboxIndex: '0' },
      'up-pre',
      'pre-finish'
    );

    expect(res.status).toBe(200);
    expect(acceptCollectedFile).not.toHaveBeenCalled();
    expect(tusdUploadExists('up-pre')).toBe(true);
    expect(tusdInfoExists('up-pre')).toBe(true);
  });

  it('inboxSetId が不正でも pre-finish では消さない（post-finish で片付ける）', async () => {
    seedTusdUpload('up-pre-bad', Buffer.from('x'), { inboxSetId: 'abc', inboxIndex: '0' });

    const res = await postHook(
      makeApp(),
      { inboxSetId: 'abc', inboxIndex: '0' },
      'up-pre-bad',
      'pre-finish'
    );

    expect(res.status).toBe(200);
    expect(tusdUploadExists('up-pre-bad')).toBe(true);
  });

  it('束が complete になったら uploadActivity の記録が消える（S1: 進捗表示の後始末）', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    // fileCount:1 の束なので、この1件を受け入れると即 complete になる
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    seedTusdUpload('up-complete', png, { inboxSetId: String(setId), inboxIndex: '0' });
    markUploadStart(setId, 'up-complete', 0);
    expect(isFileSetActive(setId)).toBe(true);

    const res = await postHook(
      makeApp(),
      { inboxSetId: String(setId), inboxIndex: '0' },
      'up-complete'
    );

    expect(res.status).toBe(200);
    expect(await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).toMatchObject({
      state: 'complete'
    });
    expect(isFileSetActive(setId)).toBe(false);
  });

  it('inboxSetId と contentId の両方があっても inbox 側のみ処理される', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    seedTusdUpload('up-both', png, {
      inboxSetId: String(setId),
      inboxIndex: '0',
      contentId: '999',
      slotIndex: '0',
      filename: 'movie.mp4'
    });

    const res = await postHook(
      makeApp(),
      {
        inboxSetId: String(setId),
        inboxIndex: '0',
        contentId: '999',
        slotIndex: '0',
        filename: 'movie.mp4'
      },
      'up-both'
    );

    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(fileSetDir(dataDir, setId), storedFileName(0, 'png')))).toBe(
      true
    );
    // contentId 側の staging には落ちていない
    expect(fs.existsSync(path.join(dataDir, '.staging', '999'))).toBe(false);
  });

  it('inboxSetId が非数値なら本体・.info とも消え、staging にも束にも何もできない', async () => {
    const png = await makePng();
    seedTusdUpload('up-bad', png, { inboxSetId: 'abc', inboxIndex: '0' });

    const res = await postHook(makeApp(), { inboxSetId: 'abc', inboxIndex: '0' }, 'up-bad');

    expect(res.status).toBe(200);
    expect(tusdUploadExists('up-bad')).toBe(false);
    expect(tusdInfoExists('up-bad')).toBe(false);
    expect(fs.existsSync(path.join(dataDir, '.staging'))).toBe(false);
  });

  it('検証で弾かれた場合（hash 不一致）も本体・.info とも消えて 200', async () => {
    const png = await makePng();
    const wrongBytes = Buffer.from('別の内容のファイルです');
    const collectedId = await createCollected();
    // manifest は png の bytes/hash で宣言し、実際には別内容を送る → hash-mismatch
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    seedTusdUpload('up-mismatch', wrongBytes, { inboxSetId: String(setId), inboxIndex: '0' });

    const res = await postHook(
      makeApp(),
      { inboxSetId: String(setId), inboxIndex: '0' },
      'up-mismatch'
    );

    expect(res.status).toBe(200);
    expect(tusdUploadExists('up-mismatch')).toBe(false);
    expect(tusdInfoExists('up-mismatch')).toBe(false);
    // 束には何も置かれず、pending のまま
    expect(fs.existsSync(path.join(fileSetDir(dataDir, setId), storedFileName(0, 'png')))).toBe(
      false
    );
    expect((await db.collectedFileSet.findUniqueOrThrow({ where: { id: setId } })).state).toBe(
      'pending'
    );
  });
});

describe('POST /internal/tusd-hooks — SSE の合図', () => {
  it('束が complete になったときだけ inbox の合図を 1 回出す', async () => {
    const publish = vi.spyOn(serverEvents, 'publish');
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    const meta = { inboxSetId: String(setId), inboxIndex: '0' };
    seedTusdUpload('up-sse', png, meta);

    await postHook(makeApp(), meta, 'up-sse');

    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox');
    publish.mockRestore();
  });

  it('受け入れを拒否したら合図を出さない', async () => {
    const publish = vi.spyOn(serverEvents, 'publish');
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    const meta = { inboxSetId: String(setId), inboxIndex: '0' };
    seedTusdUpload('up-sse-rej', Buffer.from('別の内容'), meta);

    await postHook(makeApp(), meta, 'up-sse-rej');

    expect(publish).not.toHaveBeenCalled();
    publish.mockRestore();
  });
});

describe('POST /internal/tusd-hooks — 同じ uploadId の再送（tusd の timeout 再送）', () => {
  const acceptMock = vi.mocked(acceptCollectedFile);

  beforeEach(() => {
    acceptMock.mockClear();
  });

  it('処理中に同じ uploadId が来ても acceptCollectedFile は 1 回だけで、再送はすぐ 200', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    const meta = { inboxSetId: String(setId), inboxIndex: '0' };
    seedTusdUpload('up-dup', png, meta);

    // 1 回目の処理を、こちらが許すまで終わらせない（長い SHA-256 計算の代わり）
    const actual = await vi.importActual<
      typeof import('../helpers/inbox/files/acceptCollectedFile')
    >('../helpers/inbox/files/acceptCollectedFile');
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    acceptMock.mockImplementationOnce(async (...args) => {
      await gate;
      return actual.acceptCollectedFile(...args);
    });

    const app = makeApp();
    const first = postHook(app, meta, 'up-dup').then((res) => res);
    await vi.waitFor(() => expect(acceptMock).toHaveBeenCalledTimes(1));

    const retry = await postHook(app, meta, 'up-dup');
    expect(retry.status).toBe(200);
    expect(acceptMock).toHaveBeenCalledTimes(1);

    release();
    expect((await first).status).toBe(200);
    expect(acceptMock).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(path.join(fileSetDir(dataDir, setId), storedFileName(0, 'png')))).toBe(
      true
    );
  });

  it('処理が失敗して終わっても、次の同じ uploadId は処理される（Set に残らない）', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    const meta = { inboxSetId: String(setId), inboxIndex: '0' };
    seedTusdUpload('up-fail', png, meta);
    acceptMock.mockRejectedValueOnce(new Error('boom'));

    const app = makeApp();
    const failed = await postHook(app, meta, 'up-fail');
    expect(failed.status).toBe(200);
    expect(acceptMock).toHaveBeenCalledTimes(1);

    const again = await postHook(app, meta, 'up-fail');
    expect(again.status).toBe(200);
    expect(acceptMock).toHaveBeenCalledTimes(2);
    expect(fs.existsSync(path.join(fileSetDir(dataDir, setId), storedFileName(0, 'png')))).toBe(
      true
    );
  });

  it('処理が終わった後の同じ uploadId（拒否で終わった場合）も改めて処理される', async () => {
    const png = await makePng();
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, png.length, sha256(png));
    const meta = { inboxSetId: String(setId), inboxIndex: '0' };
    seedTusdUpload('up-rej', Buffer.from('別の内容'), meta);

    const app = makeApp();
    await postHook(app, meta, 'up-rej');
    await postHook(app, meta, 'up-rej');

    expect(acceptMock).toHaveBeenCalledTimes(2);
  });
});
