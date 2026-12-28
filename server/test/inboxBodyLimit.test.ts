// @vitest-environment node
/**
 * 採録の投函だけボディ上限を上げる配線（server/index.ts）の退行検知。
 *
 * 拡張はサムネイル画像を base64 で運ぶため、投函のボディは既定の 100kb を必ず超える。
 * `express.json({ limit })` をパス限定で置くこと自体は素直だが、**グローバルの
 * `express.json()` より後ろに置くと効かない** — 先に走る 100kb 側が body を読み切って
 * 413 を投げるため。この順序依存はコードを見ても分かりにくく、壊すと
 * 「なぜか投函だけ落ちる」形で出るので、機構そのものをここで固定する。
 */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { errorHandler } from '../middleware/errorHandler';
import {
  INBOX_JSON_LIMIT_BYTES,
  INBOX_CREATOR_PROFILES_JSON_LIMIT_BYTES,
  INBOX_PUBLISHER_PROFILES_JSON_LIMIT_BYTES,
  INBOX_PLANS_JSON_LIMIT_BYTES,
  JSON_ESCAPE_BYTES_PER_CHAR,
  mountJsonParsers
} from '../helpers/jsonBodyParsers';
import { ARTICLE_BODY_MAX } from '../helpers/contentArticle/articleLimits';
import { COLLECTED_LIMITS } from '../helpers/inbox/collectedSchema';
import { CREATOR_PROFILE_LIMITS } from '../helpers/inbox/creatorProfiles/creatorProfilesSchema';
import { INBOX_LIMITS } from '../helpers/inbox/schemaFields';

/** 100kb を超え上限に収まるボディ。実際のサムネイル付き投函と同じ桁 */
const BIG = 'x'.repeat(400 * 1024);

function buildApp(scopedFirst: boolean) {
  const app = express();
  const scoped = express.json({ limit: INBOX_JSON_LIMIT_BYTES });
  if (scopedFirst) app.use('/api/inbox', scoped);
  app.use(express.json()); // 既定 100kb（server/index.ts と同じく limit 未指定）
  if (!scopedFirst) app.use('/api/inbox', scoped);
  app.post('/api/inbox/collected', (req, res) => {
    res.json({ size: (req.body as { blob?: string }).blob?.length ?? 0 });
  });
  app.post('/api/other', (_req, res) => res.json({ ok: true }));
  app.use(errorHandler);
  return app;
}

describe('採録の投函だけボディ上限を上げる配線', () => {
  it('グローバルより前に置けば、100kb を超えるボディがルータまで届く', async () => {
    const res = await request(buildApp(true)).post('/api/inbox/collected').send({ blob: BIG });
    expect(res.status).toBe(200);
    // 途中で切られず全長が届いていること
    expect(res.body.size).toBe(BIG.length);
  });

  it('グローバルより後ろに置くと効かない（この順序にしてはいけない）', async () => {
    // 「パス限定で足したのに直らない」を再現する。順序が本質であることの対の証明
    const res = await request(buildApp(false)).post('/api/inbox/collected').send({ blob: BIG });
    expect(res.status).toBe(413);
  });

  it('上限を上げるのは投函だけで、他の API は 100kb のまま', async () => {
    const res = await request(buildApp(true)).post('/api/other').send({ blob: BIG });
    expect(res.status).toBe(413);
  });

  it('上限超過は 500 ではなく 413 で返る', async () => {
    // errorHandler が entity.too.large を拾わないと 500 に化ける（過去にそうだった）
    const tooBig = 'y'.repeat(INBOX_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildApp(true)).post('/api/inbox/collected').send({ blob: tooBig });
    expect(res.status).toBe(413);
    expect(res.body.error).toBeTruthy();
  });
});

describe('投函ボディ上限の見積もり', () => {
  it('サムネイルの base64 最大 + 日本語の記事本文最大 + 余裕が上限に収まる', () => {
    const headroom = 64 * 1024; // 他の欄・封筒・JSON の記号
    const worst = COLLECTED_LIMITS.thumbnailBase64 + ARTICLE_BODY_MAX * 3 + headroom;
    expect(worst).toBeLessThanOrEqual(INBOX_JSON_LIMIT_BYTES);
  });
});

describe('プラン一覧の投函だけ本文上限が 16 MiB（本番の mountJsonParsers を通す）', () => {
  function buildMounted() {
    const app = express();
    mountJsonParsers(app);
    app.use(express.json()); // 既定 100kb。パーサ側が先に body を消費している必要がある
    app.post('/api/inbox/plans', (req, res) => {
      res.json({ size: (req.body as { blob?: string }).blob?.length ?? 0 });
    });
    app.post('/api/inbox/collected', (req, res) => {
      res.json({ size: (req.body as { blob?: string }).blob?.length ?? 0 });
    });
    app.use(errorHandler);
    return app;
  }
  const over3MiB = 'x'.repeat(INBOX_JSON_LIMIT_BYTES + 1024);

  it('plans は 3 MiB を超えても届く', async () => {
    const res = await request(buildMounted()).post('/api/inbox/plans').send({ blob: over3MiB });
    expect(res.status).toBe(200);
    expect(res.body.size).toBe(over3MiB.length);
  });

  it('plans も 16 MiB を超えたら 413', async () => {
    const huge = 'y'.repeat(INBOX_PLANS_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildMounted()).post('/api/inbox/plans').send({ blob: huge });
    expect(res.status).toBe(413);
  });

  it('他の inbox の口は 3 MiB のまま', async () => {
    const res = await request(buildMounted()).post('/api/inbox/collected').send({ blob: over3MiB });
    expect(res.status).toBe(413);
  });
});

describe('クリエイターのプロフィールの投函だけ本文上限が 32 MiB（本番の mountJsonParsers を通す）', () => {
  function buildMounted() {
    const app = express();
    mountJsonParsers(app);
    app.use(express.json());
    app.post('/api/inbox/creator-profiles', (req, res) => {
      res.json({ size: (req.body as { blob?: string }).blob?.length ?? 0 });
    });
    app.use(errorHandler);
    return app;
  }

  it('3 MiB を超えても届く', async () => {
    const blob = 'x'.repeat(INBOX_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildMounted()).post('/api/inbox/creator-profiles').send({ blob });
    expect(res.status).toBe(200);
    expect(res.body.size).toBe(blob.length);
  });

  it('32 MiB を超えたら 413', async () => {
    const blob = 'y'.repeat(INBOX_CREATOR_PROFILES_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildMounted()).post('/api/inbox/creator-profiles').send({ blob });
    expect(res.status).toBe(413);
  });

  it('上限は最悪見積り（アイコン + カバーの base64 + 説明 + リンク 30 件）以上', () => {
    const headroom = 64 * 1024;
    const textChars = CREATOR_PROFILE_LIMITS.description + CREATOR_PROFILE_LIMITS.links * 2000;
    const worst =
      COLLECTED_LIMITS.profileImageBase64 * 2 + textChars * JSON_ESCAPE_BYTES_PER_CHAR + headroom;
    expect(worst).toBeGreaterThan(INBOX_JSON_LIMIT_BYTES);
    expect(worst).toBeLessThanOrEqual(INBOX_CREATOR_PROFILES_JSON_LIMIT_BYTES);
  });
});

describe('パブリッシャーのプロフィールの投函だけ本文上限が 16 MiB（本番の mountJsonParsers を通す）', () => {
  function buildMounted() {
    const app = express();
    mountJsonParsers(app);
    app.use(express.json());
    app.post('/api/inbox/publisher-profiles', (req, res) => {
      res.json({ size: (req.body as { blob?: string }).blob?.length ?? 0 });
    });
    app.use(errorHandler);
    return app;
  }

  it('3 MiB を超えても届く', async () => {
    const blob = 'x'.repeat(INBOX_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildMounted()).post('/api/inbox/publisher-profiles').send({ blob });
    expect(res.status).toBe(200);
    expect(res.body.size).toBe(blob.length);
  });

  it('16 MiB を超えたら 413', async () => {
    const blob = 'y'.repeat(INBOX_PUBLISHER_PROFILES_JSON_LIMIT_BYTES + 1024);
    const res = await request(buildMounted()).post('/api/inbox/publisher-profiles').send({ blob });
    expect(res.status).toBe(413);
  });

  it('上限は最悪見積り（アイコンの base64 + 名前・読み・ID）以上', () => {
    // 文字列の欄は shortTextField が 5 つ（platform / platformType / externalId / name / nameReading）
    const headroom = 64 * 1024;
    const textChars = INBOX_LIMITS.shortText * 5;
    const worst =
      COLLECTED_LIMITS.profileImageBase64 + textChars * JSON_ESCAPE_BYTES_PER_CHAR + headroom;
    expect(worst).toBeGreaterThan(INBOX_JSON_LIMIT_BYTES);
    expect(worst).toBeLessThanOrEqual(INBOX_PUBLISHER_PROFILES_JSON_LIMIT_BYTES);
  });
});
