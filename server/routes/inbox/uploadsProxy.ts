import type { IncomingMessage, ServerResponse } from 'http';
import { createProxyMiddleware, type RequestHandler } from 'http-proxy-middleware';
import { logger } from '../../helpers/logger';
import { normalizeProxyLocation } from '../upload';
import { markUploadStart, markUploadEnd } from '../../helpers/inbox/files/uploadActivity';
import { UPLOAD_ID_PATTERN } from './uploadsShared';

/**
 * tusd への中継本体。`createProxyMiddleware` の設定・Upload-Metadata の作り直し・
 * Location の書き換えをここに閉じ込める。
 *
 * ## サーバー側で Upload-Metadata を作り直す
 * 拡張が送る `setId` / `index` を検証した上で、tusd へは `inboxSetId` / `inboxIndex`
 * という別名で送り直す（`contentId` 等を混ぜても tusd へは届かない）。この2値は
 * tusd の post-finish フック（次段）が実ファイルをどの束のどの位置に組み込むかを
 * 判断する唯一の材料になるので、ここで検証済みの値だけに絞る意味が大きい。
 * 呼び出し側（`uploadsCreate.ts`）は検証済みの setId/index を `prepareCreate` に渡すだけで、
 * ヘッダーの組み立てと WeakMap への出し入れはここが担う。
 */

const INBOX_UPLOADS_PREFIX = '/api/inbox/uploads';
const UPLOAD_PREFIX = '/api/upload';

function buildInboxMetadataHeader(setId: number, index: number): string {
  const b64 = (v: string) => Buffer.from(v, 'utf8').toString('base64');
  return `inboxSetId ${b64(String(setId))},inboxIndex ${b64(String(index))}`;
}

/** originalUrl（/api/inbox/uploads/...）を tusd 向け（/api/upload/...）へ書き換える */
function toUploadPath(originalUrl: string): string {
  if (!originalUrl.startsWith(INBOX_UPLOADS_PREFIX)) return originalUrl;
  return UPLOAD_PREFIX + originalUrl.slice(INBOX_UPLOADS_PREFIX.length);
}

/** tusd から返る Location（正規化済み）を自分の口のパスへ書き戻す */
function toInboxUploadsLocation(location: string): string {
  if (!location.startsWith(UPLOAD_PREFIX)) return location;
  return INBOX_UPLOADS_PREFIX + location.slice(UPLOAD_PREFIX.length);
}

export interface UploadsProxy {
  /** POST(作成) / OPTIONS(discovery) / ALL(:uploadId 再開系) の全ハンドラから直接呼ぶ中継本体 */
  handle: RequestHandler;
  /**
   * 作成リクエストの直前に、検証済みの setId/index を Upload-Metadata の作り直しと
   * 通信記録の両方へ仕込む（`proxyReq`/`proxyRes` が同じ req を見て使う）
   */
  prepareCreate: (req: IncomingMessage, setId: number, index: number) => void;
}

/** tusd への中継を1本組み立てる。ルータからは `tusdUrl` を渡すだけで良い */
export function createUploadsProxy(tusdUrl: string): UploadsProxy {
  // 出来上がった Upload-Metadata を1リクエスト分だけ差し込むための入れ物。
  // create ハンドラでだけ set し、`on.proxyReq` が同じ req を見て上書きする
  const metadataOverrides = new WeakMap<IncomingMessage, string>();
  // POST（作成）の通信も記録するための入れ物。tusd が発行する uploadId は応答（Location）まで
  // 分からないため、ここに setId/index だけ控えておき `proxyRes` で uploadId が分かった時点で記録する
  const createContext = new WeakMap<IncomingMessage, { setId: number; index: number }>();

  const proxy = createProxyMiddleware({
    target: tusdUrl,
    changeOrigin: true,
    xfwd: true,
    pathRewrite: (_path, req) =>
      toUploadPath((req as unknown as { originalUrl: string }).originalUrl),
    on: {
      proxyReq: (proxyReq, req) => {
        const override = metadataOverrides.get(req);
        if (override !== undefined) proxyReq.setHeader('Upload-Metadata', override);
      },
      proxyRes: (proxyRes, req) => {
        const loc = proxyRes.headers['location'];
        let rewritten: string | undefined;
        if (typeof loc === 'string' && loc.length > 0) {
          rewritten = toInboxUploadsLocation(normalizeProxyLocation(loc));
          proxyRes.headers['location'] = rewritten;
        }
        // POST（作成）の記録。応答が返った時点で tusd との通信は終わっているので、
        // 開始と終了をまとめて記す（「記録が一瞬で終わる」だけで、通信自体は瞬時ではない）
        const created = createContext.get(req);
        if (created && rewritten) {
          const uploadId = rewritten.split('/').filter(Boolean).pop();
          if (uploadId && UPLOAD_ID_PATTERN.test(uploadId)) {
            markUploadStart(created.setId, uploadId, created.index);
            markUploadEnd(created.setId, uploadId);
          }
        }
      },
      error: (err, _req, res) => {
        logger.error('inbox/uploads', 'tusd proxy error', err);
        const r = res as ServerResponse;
        if (typeof r.writeHead === 'function' && !r.headersSent) {
          r.writeHead(502, { 'Content-Type': 'application/json' });
          r.end(JSON.stringify({ error: 'アップロードサーバーに接続できません' }));
        }
      }
    }
  });

  return {
    handle: proxy,
    prepareCreate: (req, setId, index) => {
      metadataOverrides.set(req, buildInboxMetadataHeader(setId, index));
      createContext.set(req, { setId, index });
    }
  };
}
