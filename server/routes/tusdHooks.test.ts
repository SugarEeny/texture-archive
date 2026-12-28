// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createDb } from '../helpers/prismaClient';
import { logger } from '../helpers/logger';
import { createTusdHookRouter, resolveTusdHookTarget, resolveTusdStagingMove } from './tusdHooks';

// このファイルの既存シナリオはどれも inboxSetId を持たない（staging 経路のみ）ため
// db は一度も問い合わせられない。型を満たすためだけに実クライアントを渡す
// （inbox 経路の統合テストは専用 DB を使う tusdHooks.inbox.test.ts 側）
const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test173.db')}`);

let testDataDir: string;

beforeEach(() => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tusdhook-test-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

// tusd v2 の post-finish / pre-finish フック payload を模したファクトリ
function buildPayload(meta: Record<string, string>, id = 'abc123', type = 'post-finish') {
  return {
    Type: type,
    Event: {
      Upload: {
        ID: id,
        Size: 10,
        MetaData: meta,
        Storage: { Type: 'filestore', Path: `/container/data/.tusd_uploads/${id}` }
      }
    }
  };
}

describe('resolveTusdStagingMove（純粋関数）', () => {
  it('MetaData から .tusd_uploads/<id> → .staging/<contentId>/slot_<n>/<filename> の計画を作る', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '42', slotIndex: '1', filename: 'movie.mp4' }, 'id-1'),
      '/data'
    );
    expect(plan).not.toBeNull();
    expect(plan!.srcPath).toBe(path.join('/data', '.tusd_uploads', 'id-1'));
    expect(plan!.infoPath).toBe(path.join('/data', '.tusd_uploads', 'id-1.info'));
    expect(plan!.destPath).toBe(path.join('/data', '.staging', '42', 'slot_1', 'movie.mp4'));
  });

  it('slotIndex 省略時は slot_0 を既定にする', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '7', filename: 'a.zip' }, 'id-2'),
      '/data'
    );
    expect(plan!.destPath).toBe(path.join('/data', '.staging', '7', 'slot_0', 'a.zip'));
  });

  it('filename は basename に正規化してパストラバーサルを防ぐ', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '7', filename: '../../etc/passwd' }, 'id-3'),
      '/data'
    );
    expect(plan!.destPath).toBe(path.join('/data', '.staging', '7', 'slot_0', 'passwd'));
  });

  it('contentId 欠如なら null', () => {
    expect(resolveTusdStagingMove(buildPayload({ filename: 'x' }, 'id-4'), '/data')).toBeNull();
  });

  it('ID 欠如なら null', () => {
    const payload = { Type: 'post-finish', Event: { Upload: { MetaData: { contentId: '1' } } } };
    expect(resolveTusdStagingMove(payload, '/data')).toBeNull();
  });

  it('ID がパストラバーサル文字を含むなら null（英数字と _ - のみ許可）', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '1', filename: 'a' }, '../../etc/passwd'),
      '/data'
    );
    expect(plan).toBeNull();
  });

  it('contentId が数値でないなら null', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '../1', filename: 'a' }, 'id-5'),
      '/data'
    );
    expect(plan).toBeNull();
  });

  it('slotIndex が数値でないなら null', () => {
    const plan = resolveTusdStagingMove(
      buildPayload({ contentId: '1', slotIndex: '../x', filename: 'a' }, 'id-6'),
      '/data'
    );
    expect(plan).toBeNull();
  });
});

describe('resolveTusdHookTarget（振り分けの純粋関数）', () => {
  it('inboxSetId があれば inbox 側（contentId が同時にあっても staging へは行かない）', () => {
    const target = resolveTusdHookTarget(
      buildPayload({ inboxSetId: '12', inboxIndex: '3', contentId: '99' }, 'up-1'),
      '/data'
    );
    expect(target).toEqual({ kind: 'inbox', uploadId: 'up-1', setId: 12, index: 3 });
  });

  it('inboxSetId が非数値なら invalid-inbox', () => {
    const target = resolveTusdHookTarget(
      buildPayload({ inboxSetId: 'x', inboxIndex: '0' }, 'up-2'),
      '/data'
    );
    expect(target).toEqual({ kind: 'invalid-inbox', uploadId: 'up-2' });
  });

  it('setId が 0（正でない）なら invalid-inbox', () => {
    const target = resolveTusdHookTarget(
      buildPayload({ inboxSetId: '0', inboxIndex: '0' }, 'up-3'),
      '/data'
    );
    expect(target).toEqual({ kind: 'invalid-inbox', uploadId: 'up-3' });
  });

  it('inboxIndex が無いなら invalid-inbox', () => {
    const target = resolveTusdHookTarget(buildPayload({ inboxSetId: '1' }, 'up-4'), '/data');
    expect(target).toEqual({ kind: 'invalid-inbox', uploadId: 'up-4' });
  });

  it('inboxSetId ありで ID が不正形式なら null（束を一切触らない）', () => {
    const target = resolveTusdHookTarget(
      buildPayload({ inboxSetId: '1', inboxIndex: '0' }, '../../etc/passwd'),
      '/data'
    );
    expect(target).toBeNull();
  });

  it('inboxSetId が無ければ従来どおり staging 側へ委ねる', () => {
    const target = resolveTusdHookTarget(
      buildPayload({ contentId: '7', filename: 'a.zip' }, 'up-5'),
      '/data'
    );
    expect(target).toEqual({
      kind: 'staging',
      plan: resolveTusdStagingMove(
        buildPayload({ contentId: '7', filename: 'a.zip' }, 'up-5'),
        '/data'
      )
    });
  });

  it('どちらの手がかりも無ければ null', () => {
    expect(resolveTusdHookTarget(buildPayload({ filename: 'x' }, 'up-6'), '/data')).toBeNull();
  });
});

describe('POST /internal/tusd-hooks（フックハンドラ）', () => {
  function makeApp(secret?: string) {
    const app = express();
    app.use(express.json());
    app.use('/internal/tusd-hooks', createTusdHookRouter(testDataDir, db, secret));
    return app;
  }

  function seedUpload(id: string, contentId: string) {
    const tusdDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusdDir, { recursive: true });
    fs.writeFileSync(path.join(tusdDir, id), 'uploaded-bytes');
    fs.writeFileSync(
      path.join(tusdDir, `${id}.info`),
      JSON.stringify({ ID: id, MetaData: { contentId } })
    );
  }

  it('post-finish で .tusd_uploads のファイルを .staging へ移動し .info を消す', async () => {
    seedUpload('mv1', '42');
    const res = await request(makeApp())
      .post('/internal/tusd-hooks')
      .send(buildPayload({ contentId: '42', slotIndex: '0', filename: 'movie.mp4' }, 'mv1'));

    expect(res.status).toBe(200);
    const dest = path.join(testDataDir, '.staging', '42', 'slot_0', 'movie.mp4');
    expect(fs.readFileSync(dest, 'utf-8')).toBe('uploaded-bytes');
    expect(fs.existsSync(path.join(testDataDir, '.tusd_uploads', 'mv1'))).toBe(false);
    expect(fs.existsSync(path.join(testDataDir, '.tusd_uploads', 'mv1.info'))).toBe(false);
  });

  it('contentId 欠如の payload は 200 で no-op（移動しない）', async () => {
    const res = await request(makeApp())
      .post('/internal/tusd-hooks')
      .send(buildPayload({ filename: 'x' }, 'noid'));
    expect(res.status).toBe(200);
  });

  // post-finish は完了の応答と別に遅れて届くため、画面が finalize を先に呼ぶと staging が空のまま
  // 「完了」になっていた（TrueNAS で漫画が読めなかった）。pre-finish は完了の応答の前に届く
  it('pre-finish で staging へ移す（応答を返した時点で置き場にある）', async () => {
    seedUpload('pf1', '5');
    const res = await request(makeApp())
      .post('/internal/tusd-hooks')
      .send(
        buildPayload({ contentId: '5', slotIndex: '0', filename: 'book.cbz' }, 'pf1', 'pre-finish')
      );

    expect(res.status).toBe(200);
    const dest = path.join(testDataDir, '.staging', '5', 'slot_0', 'book.cbz');
    expect(fs.readFileSync(dest, 'utf-8')).toBe('uploaded-bytes');
    expect(fs.existsSync(path.join(testDataDir, '.tusd_uploads', 'pf1.info'))).toBe(false);
  });

  it('pre-finish で移したあとに届く post-finish は何もしない（置いたファイルはそのまま）', async () => {
    seedUpload('pf2', '5');
    const meta = { contentId: '5', slotIndex: '0', filename: 'book.cbz' };
    await request(makeApp())
      .post('/internal/tusd-hooks')
      .send(buildPayload(meta, 'pf2', 'pre-finish'));

    // 本体はもう無いので、移そうとすると ENOENT で毎回エラーが記録される
    const errorSpy = vi.spyOn(logger, 'error');
    const res = await request(makeApp())
      .post('/internal/tusd-hooks')
      .send(buildPayload(meta, 'pf2', 'post-finish'));

    expect(res.status).toBe(200);
    expect(errorSpy).not.toHaveBeenCalled();
    const dest = path.join(testDataDir, '.staging', '5', 'slot_0', 'book.cbz');
    expect(fs.readFileSync(dest, 'utf-8')).toBe('uploaded-bytes');
  });

  it('pre-finish / post-finish 以外のイベントは 200 で no-op', async () => {
    seedUpload('pc1', '9');
    const res = await request(makeApp())
      .post('/internal/tusd-hooks')
      .send({
        Type: 'post-receive',
        Event: { Upload: { ID: 'pc1', MetaData: { contentId: '9' } } }
      });
    expect(res.status).toBe(200);
    // 移動されていない
    expect(fs.existsSync(path.join(testDataDir, '.tusd_uploads', 'pc1'))).toBe(true);
  });

  it('シークレット設定時、URL に正しいシークレットが無ければ 403', async () => {
    seedUpload('sec1', '3');
    const res = await request(makeApp('topsecret'))
      .post('/internal/tusd-hooks')
      .send(buildPayload({ contentId: '3', filename: 'a.bin' }, 'sec1'));
    expect(res.status).toBe(403);
    // 移動されていない
    expect(fs.existsSync(path.join(testDataDir, '.tusd_uploads', 'sec1'))).toBe(true);
  });

  it('シークレット設定時、URL に正しいシークレットがあれば移動する', async () => {
    seedUpload('sec2', '3');
    const res = await request(makeApp('topsecret'))
      .post('/internal/tusd-hooks/topsecret')
      .send(buildPayload({ contentId: '3', slotIndex: '0', filename: 'a.bin' }, 'sec2'));
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(testDataDir, '.staging', '3', 'slot_0', 'a.bin'))).toBe(true);
  });
});
