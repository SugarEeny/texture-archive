import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { parseDecimalInt } from './uploadsShared';
import type { UploadsProxy } from './uploadsProxy';
import { evaluateUploadCreate, type UploadGateDeps } from '../../helpers/uploads/uploadGate';

/**
 * `POST /inbox/uploads`（作成）の事前検証と、`OPTIONS /inbox/uploads`（TUS のディスカバリ）。
 * 実体ファイル（採録に添える原寸画像・本文テキスト）を tusd へ送る中継口の一部。
 * 既存の `/api/upload`（作品のアップロード）と同じ tusd を使うが、口は別に分ける
 * — 拡張のキー（inbox:write）に作品側のアップロード権限まで渡さないため。
 */

function headerValue(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** `key base64value,key2` 形式（TUS の Upload-Metadata）をパースする。値は省略可 */
function parseUploadMetadata(header: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const pair of header.split(',')) {
    const trimmed = pair.trim();
    if (trimmed.length === 0) continue;
    const spaceIndex = trimmed.indexOf(' ');
    const key = spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex);
    if (key.length === 0) continue;
    const value = spaceIndex === -1 ? '' : trimmed.slice(spaceIndex + 1);
    // Buffer.from(..., 'base64') は不正な文字を投げずに読み飛ばすだけなので try/catch は不要
    map.set(key, Buffer.from(value, 'base64').toString('utf8'));
  }
  return map;
}

interface CreateOk {
  ok: true;
  setId: number;
  index: number;
}
interface CreateNg {
  ok: false;
  status: number;
  message: string;
}

/** POST（作成）の事前検証。束の存在・state・index範囲・宣言サイズとの一致まで確かめる */
async function validateCreateRequest(
  db: PrismaClient,
  headers: NodeJS.Dict<string | string[]>,
  dataDir: string,
  deps: Partial<UploadGateDeps>
): Promise<CreateOk | CreateNg> {
  if (headers['upload-defer-length'] !== undefined) {
    return { ok: false, status: 400, message: 'Upload-Defer-Length はサポートしていません' };
  }
  if (headers['upload-concat'] !== undefined) {
    return { ok: false, status: 400, message: 'Upload-Concat はサポートしていません' };
  }

  const metadata = parseUploadMetadata(headerValue(headers['upload-metadata']));
  const setId = parseDecimalInt(metadata.get('setId'));
  const index = parseDecimalInt(metadata.get('index'));
  if (setId === null || index === null) {
    return {
      ok: false,
      status: 400,
      message: 'Upload-Metadata に setId / index（10進整数）が必要です'
    };
  }

  const length = parseDecimalInt(headerValue(headers['upload-length']));
  if (length === null) {
    return { ok: false, status: 400, message: 'Upload-Length が必要です' };
  }

  const set = await db.collectedFileSet.findUnique({ where: { id: setId } });
  if (!set) return { ok: false, status: 404, message: '束が見つかりません' };
  if (set.state !== 'pending') {
    return { ok: false, status: 409, message: '束は受信中ではありません' };
  }
  if (index < 0 || index >= set.fileCount) {
    return { ok: false, status: 400, message: 'index が範囲外です' };
  }

  const manifest = JSON.parse(set.manifest) as Array<{ bytes: number; sha256: string }>;
  const expected = manifest[index];
  if (!expected || expected.bytes !== length) {
    return { ok: false, status: 400, message: 'Upload-Length が宣言と一致しません' };
  }

  // 1ファイルの上限・ディスクの空き（settings.json の uploads）。宣言時の上限（画像 2 GiB 等）が
  // 通常はこれ以下のため滅多に効かないが、admin が maxFileBytes を低く設定した場合や
  // 束の宣言後にディスクが埋まった場合の保険として、作成のたびに読み直して効かせる
  const gate = await evaluateUploadCreate(dataDir, length, deps);
  if (!gate.ok) {
    return { ok: false, status: gate.status, message: gate.message };
  }

  return { ok: true, setId, index };
}

export function registerInboxUploadsCreateRoute(
  router: Router,
  db: PrismaClient,
  uploadsProxy: UploadsProxy,
  dataDir: string,
  deps: Partial<UploadGateDeps> = {}
) {
  router.post(
    '/inbox/uploads',
    asyncHandler(async (req, res, next) => {
      const validation = await validateCreateRequest(db, req.headers, dataDir, deps);
      if (!validation.ok) throw new HttpError(validation.status, validation.message);
      uploadsProxy.prepareCreate(req, validation.setId, validation.index);
      uploadsProxy.handle(req, res, next);
    })
  );

  // TUS のディスカバリ（capabilities）。状態を変えないので検証なしでそのまま中継する
  router.options('/inbox/uploads', uploadsProxy.handle);
}
