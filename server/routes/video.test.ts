// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { createDb } from '../helpers/prismaClient';
import { createVideoRouter } from './video';
import { createServerInfoRouter } from './serverInfo';
import { TranscodeSessionManager } from '../helpers/video/transcodeSession';
import { probeVideoCapabilities } from '../helpers/video/videoCapabilities';
import { stubAuth, ensureTestUser } from '../test/stubAuth';

// 専用 numbered DB を使う。このファイル自身は deleteMany しないが、
// beforeAll で作った users / contents / contentFiles 行を**他ファイルの deleteMany に消される**側で、
// 実 ffmpeg の HLS 変換を挟むぶん beforeAll から最後の it までが長く、その窓に当たりやすい
// （共有 test.db のまま 5000ms タイムアウトで散発的に落ちていた）
const testDbPath = path.resolve(__dirname, '../../prisma/test73.db');
const db = createDb(`file:${testDbPath}`);

let tmpDataDir: string;
let transcoder!: TranscodeSessionManager;
let app!: express.Express;
let contentId: number;

beforeAll(async () => {
  // ContentProgress / ContentBookmark の userId FK が参照する users 行を用意する
  await ensureTestUser(db);
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vid_test_'));
  const clipDir = path.join(tmpDataDir, 'clip');
  fs.mkdirSync(clipDir, { recursive: true });
  const mp4 = path.join(clipDir, 'v.mp4');
  // 1秒の h264/aac mp4 をフィクスチャとして生成
  execFileSync(
    ffmpegPath as string,
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      '-movflags',
      '+faststart',
      '-y',
      mp4
    ],
    { stdio: 'ignore' }
  );

  // 専用 DB は db push 直後でマスタが空なので、FK が要求する ContentType を用意する
  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });

  const content = await db.content.create({
    data: { title: '__vid_test__', contentTypeId: 'video', path: 'clip' }
  });
  contentId = content.id;
  await db.contentFile.create({
    data: { contentId, fileIndex: 0, fileName: 'v.mp4', length: 1000, frameRate: 30 }
  });

  // 多音声（日本語=既定/英語）フィクスチャ。同じ content の fileIndex: 1 として登録する
  const multiMp4 = path.join(clipDir, 'multi.mp4');
  execFileSync(
    ffmpegPath as string,
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=880:duration=1',
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-map',
      '2:a',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-metadata:s:a:0',
      'language=jpn',
      '-metadata:s:a:1',
      'language=eng',
      // 2 本目にだけトラック名を付ける（mp4 では title ではなく handler_name に残る）。
      // 1 本目は付けない = ffmpeg 既定の SoundHandler が入る
      '-metadata:s:a:1',
      'handler_name=声なし',
      '-disposition:a:0',
      'default',
      '-shortest',
      '-movflags',
      '+faststart',
      '-y',
      multiMp4
    ],
    { stdio: 'ignore' }
  );
  await db.contentFile.create({
    data: { contentId, fileIndex: 1, fileName: 'multi.mp4', length: 1000, frameRate: 30 }
  });

  await probeVideoCapabilities();

  app = express();
  app.use(express.json());
  app.use(stubAuth());
  transcoder = new TranscodeSessionManager(path.join(tmpDataDir, '.transcode'));
  app.use('/api', createVideoRouter(db, tmpDataDir, transcoder));
  app.use('/api', createServerInfoRouter());
});

afterAll(async () => {
  // router 内部生成だった頃は落とせなかった ffmpeg とタイマをここで確実に止める
  transcoder?.shutdown();
  if (contentId) await db.content.delete({ where: { id: contentId } }).catch(() => {});
  fs.rmSync(tmpDataDir, { recursive: true, force: true });
});

describe('GET /api/server-info', () => {
  it('利用可能な動画コーデックに h264 を含む', async () => {
    const res = await request(app).get('/api/server-info');
    expect(res.status).toBe(200);
    expect(res.body.videoCodecs.h264).toBe(true);
  });
});

describe('GET /api/contents/:id/video/playback', () => {
  it('mp4 + h264 + aac + 原画質 → ダイレクト再生記述子', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/playback`);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('direct');
    expect(res.body.url).toContain(`/api/contents/${contentId}/video/file`);
    expect(res.body.durationMs).toBeGreaterThan(500);
    expect(res.body.fps).toBeGreaterThan(0);
    expect(res.body.qualities).toContain('original');
  });

  it('元の動画（高さ 240）以上の画質要求 → 原画質に丸めてダイレクト再生', async () => {
    // 端末の既定画質はそのまま送られてくる。同じ解像度へ変換し直すだけの HLS へ落とさない
    const res = await request(app).get(`/api/contents/${contentId}/video/playback?q=360p`);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('direct');
    expect(res.body.qualities).toEqual(['original']);
  });

  it('既定以外の音声トラック要求 → HLS 記述子（h264）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/playback?fileIndex=1&a=1`);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('hls');
    expect(res.body.codec).toBe('h264');
    expect(res.body.url).toContain('/hls/master.m3u8');
  });
});

describe('GET /api/contents/:id/video/file', () => {
  it('Range 指定で 206 と Content-Range を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/video/file`)
      .set('Range', 'bytes=0-99');
    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toMatch(/^bytes 0-99\/\d+$/);
    expect(res.headers['content-length']).toBe('100');
    expect(res.headers['accept-ranges']).toBe('bytes');
  });

  it('Range 無しは 200 全体・video/mp4', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/file`);
    expect(res.status).toBe(200);
    expect(res.headers['accept-ranges']).toBe('bytes');
    expect(res.headers['content-type']).toBe('video/mp4');
  });

  it('ゴミ箱（deletedAt セット）のコンテンツは 404（再生記述子も同様）', async () => {
    await db.content.update({ where: { id: contentId }, data: { deletedAt: new Date() } });
    const file = await request(app).get(`/api/contents/${contentId}/video/file`);
    expect(file.status).toBe(404);
    const playback = await request(app).get(`/api/contents/${contentId}/video/playback`);
    expect(playback.status).toBe(404);
    await db.content.update({ where: { id: contentId }, data: { deletedAt: null } });
  });
});

function binaryParser(r: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  r.on('data', (c: Buffer) => chunks.push(Buffer.from(c)));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('動画 progress（再生位置 ms）', () => {
  it('未保存なら position 0 を返す', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/progress`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ position: 0, isFinished: false });
  });

  it('PUT で保存し GET で読み戻せる', async () => {
    const put = await request(app)
      .put(`/api/contents/${contentId}/video/progress`)
      .send({ position: 12345 });
    expect(put.status).toBe(200);
    expect(put.body.position).toBe(12345);
    const get = await request(app).get(`/api/contents/${contentId}/video/progress`);
    expect(get.body.position).toBe(12345);
  });

  it('不正な position は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${contentId}/video/progress`)
      .send({ position: -1 });
    expect(res.status).toBe(400);
  });

  it('accessedAt を更新するが updatedAt は動かさない', async () => {
    // updatedAt が動くと mediaApi の ?v= が変わり、サムネイルのキャッシュが毎回捨てられる
    const readStamps = async () => {
      const rows = await db.$queryRaw<{ ua: string; aa: string | null }[]>`
        SELECT CAST(updated_at AS TEXT) AS ua, CAST(accessed_at AS TEXT) AS aa
        FROM contents WHERE id = ${contentId}`;
      return rows[0];
    };
    const before = await readStamps();

    await request(app)
      .put(`/api/contents/${contentId}/video/progress`)
      .send({ position: 4242 })
      .expect(200);

    const after = await readStamps();
    expect(after.aa).not.toBe(before.aa);
    expect(after.ua).toBe(before.ua);
  });
});

describe('GET /api/contents/:id/video/hls （オンデマンド変換）', () => {
  const hls = (p: string) =>
    `/api/contents/${contentId}/video/hls/${p}?fileIndex=0&codec=h264&h=src`;

  it('master.m3u8 を返す', async () => {
    const res = await request(app).get(hls('master.m3u8'));
    expect(res.status).toBe(200);
    expect(res.text).toContain('#EXTM3U');
    expect(res.text).toContain('media.m3u8');
  });

  it('media.m3u8 は init とセグメントを列挙する', async () => {
    const res = await request(app).get(hls('media.m3u8'));
    expect(res.status).toBe(200);
    expect(res.text).toContain('#EXT-X-MAP:URI="init.mp4');
    expect(res.text).toContain('segment.m4s');
    expect(res.text).toContain('seg=0');
    expect(res.text).toContain('#EXT-X-ENDLIST');
  });

  it('init.mp4 は fMP4 init（ftyp）を返す', async () => {
    const res = await request(app)
      .get(hls('init.mp4'))
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).length).toBeGreaterThan(0);
    expect((res.body as Buffer).includes(Buffer.from('ftyp'))).toBe(true);
  }, 30000);

  it('segment.m4s は実セグメント（moof）を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/video/hls/segment.m4s?fileIndex=0&codec=h264&h=src&seg=0`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).length).toBeGreaterThan(0);
    expect((res.body as Buffer).includes(Buffer.from('moof'))).toBe(true);
  }, 30000);

  it('変換完了後の範囲外 seg は 404（ENDLIST 検出で out of range）', async () => {
    // seg=0 でセッションを確立（1 秒動画は seg_0 のみで即 ENDLIST 到達）してから
    // 同一セッション再利用範囲内（BUFFER_AHEAD 以内）の seg=5 を要求すると
    // waitForSegment が playlistEnded 判定で 404 を返す。
    // 注: seg を大きく飛ばす（例 999）と新セッションの -ss が動画末尾へクランプされ
    // 実セグメントが生成されてしまうため、この経路では検証できない
    const base = `/api/contents/${contentId}/video/hls/segment.m4s?fileIndex=0&codec=h264&h=src`;
    await request(app).get(`${base}&seg=0`);
    const res = await request(app).get(`${base}&seg=5`);
    expect(res.status).toBe(404);
  }, 30000);
});

describe('GET /api/contents/:id/video/frame', () => {
  it('有効な t=500 で 200 と webp 画像を返す', async () => {
    const res = await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).length).toBeGreaterThan(0);
  }, 15000);

  it('2 回目はキャッシュファイルから返す', async () => {
    await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500`)
      .buffer(true)
      .parse(binaryParser as never);
    const cacheFile = path.join(tmpDataDir, 'clip', '.frame-thumbs', '0_500.webp');
    expect(fs.existsSync(cacheFile)).toBe(true);
  }, 15000);

  it('t が非整数は 400', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=abc`);
    expect(res.status).toBe(400);
  });

  it('t が負の値は 400', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=-1`);
    expect(res.status).toBe(400);
  });

  it('v=123 付きリクエストは版付きキャッシュファイル 0_500_123.webp を生成する', async () => {
    const cacheDir = path.join(tmpDataDir, 'clip', '.frame-thumbs');
    // 既存キャッシュをリセット
    fs.rmSync(cacheDir, { recursive: true, force: true });

    const res = await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500&v=123`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(cacheDir, '0_500_123.webp'))).toBe(true);
  }, 15000);

  it('v を 123→456 に変えると新ファイル 0_500_456.webp が生成され旧版 0_500_123.webp は削除される', async () => {
    const cacheDir = path.join(tmpDataDir, 'clip', '.frame-thumbs');

    // v=123 版を先に作成
    await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500&v=123`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(fs.existsSync(path.join(cacheDir, '0_500_123.webp'))).toBe(true);

    // v=456 でリクエスト → 旧版(123)は削除・新版(456)が生成される
    const res = await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500&v=456`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect(fs.existsSync(path.join(cacheDir, '0_500_456.webp'))).toBe(true);
    expect(fs.existsSync(path.join(cacheDir, '0_500_123.webp'))).toBe(false);
  }, 20000);

  it('v 省略時は従来どおり 0_500.webp を生成する（後方互換）', async () => {
    const cacheDir = path.join(tmpDataDir, 'clip', '.frame-thumbs');
    fs.rmSync(cacheDir, { recursive: true, force: true });

    await request(app)
      .get(`/api/contents/${contentId}/video/frame?fileIndex=0&t=500`)
      .buffer(true)
      .parse(binaryParser as never);
    expect(fs.existsSync(path.join(cacheDir, '0_500.webp'))).toBe(true);
  }, 15000);
});

describe('GET /api/contents/:id/video/playback（多音声）', () => {
  const url = (query = '') => `/api/contents/${contentId}/video/playback?fileIndex=1${query}`;

  it('audioTracks に 2 件返り、index / language / channels / isDefault が入る', async () => {
    const res = await request(app).get(url());
    expect(res.status).toBe(200);
    expect(res.body.audioTracks).toHaveLength(2);
    expect(res.body.audioTracks[0]).toMatchObject({
      index: 0,
      language: 'jpn',
      channels: 1,
      isDefault: true
    });
    expect(res.body.audioTracks[1]).toMatchObject({
      index: 1,
      language: 'eng',
      channels: 1,
      isDefault: false
    });
  });

  // mp4 は per-stream の title を保存せず、トラック名は handler_name に残る。リテラルを渡す
  // 単体テストでは「実際の ffprobe がそう返す」ことまでは確かめられないので、実ファイルで固定する
  it('mp4 のトラック名は handler_name から拾い、ffmpeg 既定の SoundHandler は null にする', async () => {
    const res = await request(app).get(url());
    expect(res.body.audioTracks[0].title).toBeNull();
    expect(res.body.audioTracks[1].title).toBe('声なし');
  });

  it('audioTrack は既定（0）になる', async () => {
    const res = await request(app).get(url());
    expect(res.body.audioTrack).toBe(0);
  });

  it('a=1 を指定すると audioTrack=1 になり mode が hls へ落ちる', async () => {
    const res = await request(app).get(url('&a=1'));
    expect(res.body.audioTrack).toBe(1);
    expect(res.body.mode).toBe('hls');
  });

  it('a=1 の HLS URL に a=1 が含まれる', async () => {
    const res = await request(app).get(url('&a=1'));
    expect(res.body.url).toContain('a=1');
  });

  it('a=abc（不正）・a=99（範囲外）は既定（0）へフォールバックする', async () => {
    const invalid = await request(app).get(url('&a=abc'));
    expect(invalid.body.audioTrack).toBe(0);
    expect(invalid.body.mode).toBe('direct');

    const outOfRange = await request(app).get(url('&a=99'));
    expect(outOfRange.body.audioTrack).toBe(0);
    expect(outOfRange.body.mode).toBe('direct');
  });
});

describe('GET /api/contents/:id/video/playback（単音声・既存フィクスチャ）', () => {
  it('audioTracks が 1 件で、mode は direct のまま（退行防止）', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/playback`);
    expect(res.status).toBe(200);
    expect(res.body.audioTracks).toHaveLength(1);
    expect(res.body.mode).toBe('direct');
  });
});

describe('HLS 子 URI: 音声トラック選択（?a=）の伝播', () => {
  it('master.m3u8?a=1 の media.m3u8 URI に a=1 が引き継がれる', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/hls/master.m3u8?fileIndex=1&codec=h264&h=src&a=1`
    );
    expect(res.status).toBe(200);
    const mediaLine = res.text.split('\n').find((l: string) => l.includes('media.m3u8'))!;
    expect(mediaLine).toContain('a=1');
  });

  it('media.m3u8?a=1 の init.mp4 / segment.m4s URI に a=1 が引き継がれる', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/hls/media.m3u8?fileIndex=1&codec=h264&h=src&a=1`
    );
    expect(res.status).toBe(200);
    const lines = res.text.split('\n');
    expect(lines.find((l: string) => l.includes('init.mp4'))!).toContain('a=1');
    expect(lines.find((l: string) => l.includes('segment.m4s'))!).toContain('a=1');
  });

  it('a=1 の segment.m4s が moof を返す（実 ffmpeg）', async () => {
    const res = await request(app)
      .get(
        `/api/contents/${contentId}/video/hls/segment.m4s?fileIndex=1&codec=h264&h=src&a=1&seg=0`
      )
      .buffer(true)
      .parse(binaryParser as never);
    expect(res.status).toBe(200);
    expect((res.body as Buffer).length).toBeGreaterThan(0);
    expect((res.body as Buffer).includes(Buffer.from('moof'))).toBe(true);
  }, 30000);
});

describe('キャッシュバスト: ?v= パラメータの伝播', () => {
  it('playback (direct) + v=123 → 返される url に v=123 が含まれる', async () => {
    const res = await request(app).get(`/api/contents/${contentId}/video/playback?v=123`);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('direct');
    expect(res.body.url).toContain('v=123');
  });

  it('playback (hls) + v=123 → 返される url に v=123 が含まれる', async () => {
    // テスト動画は高さ 240 で縮小画質が無いため、既定以外の音声トラック要求で HLS にする
    const res = await request(app).get(
      `/api/contents/${contentId}/video/playback?fileIndex=1&a=1&v=123`
    );
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('hls');
    expect(res.body.url).toContain('v=123');
  });

  it('master.m3u8 + v=123 → プレイリスト内の media.m3u8 URI に v=123 が含まれる', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/hls/master.m3u8?fileIndex=0&codec=h264&h=src&v=123`
    );
    expect(res.status).toBe(200);
    expect(res.text).toContain('v=123');
  });

  it('media.m3u8 + v=123 → init.mp4 と segment.m4s URI に v=123 が含まれる', async () => {
    const res = await request(app).get(
      `/api/contents/${contentId}/video/hls/media.m3u8?fileIndex=0&codec=h264&h=src&v=123`
    );
    expect(res.status).toBe(200);
    const lines = res.text.split('\n');
    const initLine = lines.find((l: string) => l.includes('init.mp4'))!;
    const segLine = lines.find((l: string) => l.includes('segment.m4s'))!;
    expect(initLine).toContain('v=123');
    expect(segLine).toContain('v=123');
  });
});

/**
 * クエリキー（`?api_key=`）で HLS を再生する経路。
 *
 * プレイリストの子 URI（media.m3u8 / init.mp4 / segment.m4s）は hlsContext が
 * **明示的に組み立てる**ため、引き継がないとキーが落ちて途中から 401 になる
 * （Safari のネイティブ HLS のようにヘッダーを足せないクライアントで詰む）。
 *
 * 上流の createApiKeyAuth が載せる `req.apiKey` の形だけを再現する
 * （stubAuth が req.user を再現しているのと同じ流儀。キー検証自体は
 * server/middleware/apiKeyAuth.test.ts が担当する）。
 */
describe('クエリキー（?api_key=）の HLS プレイリストへの伝播', () => {
  let keyApp!: express.Express;

  beforeAll(() => {
    keyApp = express();
    keyApp.use(express.json());
    keyApp.use(stubAuth());
    keyApp.use((req, _res, next) => {
      if (typeof req.query.api_key === 'string') {
        req.apiKey = { id: 'k1', scopes: ['files:read'], via: 'query' };
      }
      next();
    });
    keyApp.use('/api', createVideoRouter(db, tmpDataDir, transcoder));
  });

  const hlsUrl = (file: string) =>
    `/api/contents/${contentId}/video/hls/${file}?fileIndex=0&codec=h264&h=src&api_key=ta_testkey`;

  it('master.m3u8 の media.m3u8 URI にキーが載る', async () => {
    const res = await request(keyApp).get(hlsUrl('master.m3u8'));
    expect(res.status).toBe(200);
    const mediaLine = res.text.split('\n').find((l: string) => l.includes('media.m3u8'))!;
    expect(mediaLine).toContain('api_key=ta_testkey');
  });

  it('media.m3u8 の init.mp4 / segment.m4s URI にキーが載る', async () => {
    const res = await request(keyApp).get(hlsUrl('media.m3u8'));
    expect(res.status).toBe(200);
    const lines = res.text.split('\n');
    expect(lines.find((l: string) => l.includes('init.mp4'))!).toContain('api_key=ta_testkey');
    expect(lines.find((l: string) => l.includes('segment.m4s'))!).toContain('api_key=ta_testkey');
  });

  it('ヘッダー認証や Cookie ではキーを載せない', async () => {
    // 不要な露出を増やさない。ヘッダーを付けられるクライアントは子 URI でも付けられる
    const res = await request(app).get(
      `/api/contents/${contentId}/video/hls/master.m3u8?fileIndex=0&codec=h264&h=src`
    );
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('api_key');
  });
});
