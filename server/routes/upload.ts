import { Router } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import type { ServerResponse } from 'http';
import { logger } from '../helpers/logger';
import { asyncHandler } from '../helpers/asyncHandler';
import { evaluateUploadCreate, type UploadGateDeps } from '../helpers/uploads/uploadGate';
import { UPLOAD_ID_PATTERN, parseDecimalInt } from './inbox/uploadsShared';

/** Express の req.headers は同名ヘッダーが複数あると配列になる。先頭値だけを使う */
function headerValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/**
 * tusd が絶対URL（tusd 自身のホスト）を Location に返しても、クライアントが同一オリジンで
 * 継続できるよう、パス部分だけへ正規化する（例: `/api/upload/<id>` を保つ）。
 * `server/routes/inbox/uploads.ts` も同じ正規化をしてから自分の口のパスへ書き換えるため export する
 * （挙動はここでは変えていない）。
 */
export function normalizeProxyLocation(loc: string): string {
  try {
    const u = new URL(loc, 'http://placeholder.invalid');
    return u.pathname + u.search;
  } catch {
    // 相対パスなどで解析できない場合はそのまま透過する
    return loc;
  }
}

/**
 * 標準（TUS）アップロードを Go 製 tusd（フォーク版・checksum 対応）へ中継するリバースプロキシ。
 * 認証は本ルータより前の requireAuth / originCheck が担うため、ここでは cookie を透過するだけでよい。
 * アップロード完了時の .tusd_uploads → .staging 移動は tusd の pre-finish フック（tusdHooks.ts）が行う。
 *
 * `dataDir` は作成（POST）の事前検証（1ファイルの上限・ディスクの空き）専用。
 * `deps` はテストで `getFreeBytes` を固定値に差し替えるための注入口
 * （`server/helpers/uploads/uploadGate.ts` の `UploadGateDeps` 参照）。
 */
export function createUploadRouter(
  tusdUrl: string,
  dataDir: string,
  deps: Partial<UploadGateDeps> = {}
) {
  const router = Router();

  const proxy = createProxyMiddleware({
    target: tusdUrl,
    changeOrigin: true,
    // X-Forwarded-* を付与し、tusd（-behind-proxy）が正しい Location を組めるようにする
    xfwd: true,
    // ルータのマウント深さに依存せず、常に元の完全パス（/api/upload/...）を tusd へ渡す
    pathRewrite: (_path, req) => (req as unknown as { originalUrl: string }).originalUrl,
    on: {
      proxyRes: (proxyRes) => {
        const loc = proxyRes.headers['location'];
        if (typeof loc === 'string' && loc.length > 0) {
          proxyRes.headers['location'] = normalizeProxyLocation(loc);
        }
      },
      error: (err, _req, res) => {
        logger.error('upload', 'tusd proxy error', err);
        const r = res as ServerResponse;
        if (typeof r.writeHead === 'function' && !r.headersSent) {
          r.writeHead(502, { 'Content-Type': 'application/json' });
          r.end(JSON.stringify({ error: 'アップロードサーバーに接続できません' }));
        }
      }
    }
  });

  // 作成（POST）の事前検証。継続リクエスト（PATCH/HEAD/DELETE、`/upload/:id`）は
  // Upload-Length を持たずここでは判定できないため、そのまま中継へ通す
  // （不正な継続リクエストは tusd 自身のプロトコル検証に委ねる）。
  // ルーティングは上から順に試されるため、この POST ハンドラは下の catch-all より先に効く。
  router.post(
    '/upload',
    asyncHandler(async (req, res, next) => {
      if (req.headers['upload-defer-length'] !== undefined) {
        // 大きさを事前に確かめられないため、そもそも受け付けない
        res.status(400).json({ error: 'Upload-Defer-Length はサポートしていません' });
        return;
      }
      if (req.headers['upload-concat'] !== undefined) {
        // 部分アップロードの結合は、結合後の大きさを作成時に確かめられないため受け付けない
        res.status(400).json({ error: 'Upload-Concat はサポートしていません' });
        return;
      }
      const length = parseDecimalInt(headerValue(req.headers['upload-length']));
      if (length === null) {
        // tusd は Go の ParseInt で読むため '+…' や 2^53 超も受け付ける。ここで解釈できない値を
        // 中継すると 1 ファイルの上限を迂回できるので、tusd へは渡さず断る
        res.status(400).json({ error: 'Upload-Length が必要です' });
        return;
      }
      const result = await evaluateUploadCreate(dataDir, length, deps);
      if (!result.ok) {
        res.status(result.status).json({ error: result.message });
        return;
      }
      next();
    })
  );

  router.all('/upload', proxy);
  // 中継は元の URL をそのまま渡すので、`%2e%2e%2f` などを含むパスが tusd まで届くと
  // アップロード用フォルダの外を指せてしまう（GHSA-4jc4-7xx3-gfcv）。ID の形のものだけ通す
  router.all('/upload/{*splat}', (req, res, next) => {
    const segments = req.params.splat as unknown as string[];
    if (segments.length !== 1 || !UPLOAD_ID_PATTERN.test(segments[0])) {
      res.status(404).json({ error: 'アップロードが見つかりません' });
      return;
    }
    next();
  });
  router.all('/upload/{*splat}', proxy);

  return router;
}
