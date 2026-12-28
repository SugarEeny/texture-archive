/**
 * 採録（ブラウザ拡張の投函）で届いたサムネイル画像1枚をディスクへ保存するヘルパー。
 *
 * 拡張は商品ページの画像を base64 で送ってくる。サーバ側から取りに行かないのは、
 * 商品ページの画像が参照元（Referer）や Cookie 前提で配信されることがあり、
 * 「そのページを見ている拡張」からしか確実に取れないため。
 *
 * ## 受け取ったバイト列を信用しない
 * 送り主は外部プロセス（拡張）で、サイト改装や拡張のバグで何が入ってくるか分からない。
 * ここが唯一の検証点なので、サイズ・base64 の妥当性・**マジックバイトによる形式判定**を
 * 全て通してからでないと書き込まない。拡張が名乗る Content-Type や拡張子は一切見ない
 * （細工されたら任意の拡張子のファイルを data/ 配下へ置けてしまう）。
 */

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { sniffImageFormat, type IconFormat } from '../entityIcon';
import { HttpError } from '../HttpError';
import { logger } from '../logger';

const LOG_MOD = 'inbox/collectedThumbnail';

/**
 * 受け入れるデコード後の最大バイト数。
 *
 * 採録のサムネイルは一覧に出す代表画像でしかなく、商品ページのサムネイルは実際には
 * 数十〜数百 KB に収まる。1MB を超えるものは「セレクタが外れて本編画像を掴んだ」等の
 * 壊れ方なので、受け取らずに 400 で気付けるようにする。
 */
export const MAX_COLLECTED_THUMBNAIL_BYTES = 1024 * 1024;

/**
 * クリエイター / パブリッシャーのプロフィール画像（アイコン・カバー）の上限。
 *
 * 作品より桁違いに数が少なく、カバーは横長の高解像度画像がそのまま来るので、サムネイルの
 * 1MB では正当な画像まで弾く。容量の総量が問題にならない範囲で緩めた値（ユーザー判断）。
 */
export const MAX_PROFILE_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * 保存先ディレクトリ（data 相対）。
 *
 * ドット始まりにしてあるのは、①`.gitignore` の `data/.*` に既に引っかかるので
 * 追記が要らない ②コンテンツのスキャン対象から外れる（`.meta` と同じ流儀）ため。
 */
export const INBOX_THUMBNAIL_DIR = '.inbox/thumbnails';

/** 保存を受け付ける画像形式（ラスタのみ。SVG は後述の理由で除外） */
type CollectedThumbnailFormat = Exclude<IconFormat, 'svg'>;

const EXT_BY_FORMAT: Record<CollectedThumbnailFormat, string> = {
  png: 'png',
  webp: 'webp',
  jpeg: 'jpeg',
  gif: 'gif'
};

const ALL_EXTENSIONS = Object.values(EXT_BY_FORMAT);

/**
 * 配信用の Content-Type（拡張子 → 型）。`EXT_BY_FORMAT` の逆引きで、形式名がそのまま
 * MIME のサブタイプ（`image/png` 等）になることを利用している。表は**閉じている**:
 * ここに無い拡張子は null で、配信側は octet-stream へ倒さず 404 にする。
 * `entityIcon.iconContentType` を使わないのは、あちらが svg と octet-stream へ倒れるため
 * （保存側が svg を受けない以上、svg のパスは DB の直接書き換えでしか生まれない）。
 */
const CONTENT_TYPE_BY_EXT: ReadonlyMap<string, string> = new Map(
  (Object.entries(EXT_BY_FORMAT) as [CollectedThumbnailFormat, string][]).map(([format, ext]) => [
    `.${ext}`,
    `image/${format}`
  ])
);

/** `thumbnailPath` の拡張子から配信用の Content-Type を決める。閉じた表に無ければ null */
export function collectedThumbnailContentType(thumbnailPath: string): string | null {
  return CONTENT_TYPE_BY_EXT.get(path.extname(thumbnailPath)) ?? null;
}

/** `data:image/png;base64,` のような data URL の頭。拡張が付けたまま送ってきても受ける */
const DATA_URL_PREFIX = /^data:[^,]*;base64,/i;

/** 標準 base64 の文字集合。base64url（`-` `_`）は受けない */
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * `(platformId, externalId)` から決まる保存名（拡張子なし）を作る。
 *
 * externalId をそのままファイル名にできないのは、サイトが発行する ID に `/` や `..`、
 * OS 依存の使用不可文字が入りうるため（そのまま使うとパス脱出になる）。ハッシュにすると
 * 同時に「同じ商品なら必ず同じ場所」になり、再投函がそのまま上書きになる。
 * 区切りに NUL を挟むのは `(1, '2x')` と `(12, 'x')` を同じ鍵にしないため。
 * 衝突耐性は sha256 の先頭128bit で十分（現実的な件数で誕生日衝突は起きない）。
 */
export function buildThumbnailKey(platformId: number, externalId: string): string {
  return crypto
    .createHash('sha256')
    .update(`${platformId}\0${externalId}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
}

/**
 * base64 文字列をデコードする。
 *
 * Node の `Buffer.from(s, 'base64')` は不正な文字を黙って読み飛ばすため、
 * 「デコードできた＝正しい base64 だった」にはならない。先にパターンで検証する。
 *
 * @throws HttpError(400) 空 / base64 として不正 / 上限超過
 */
function decodeBase64(base64: string, maxBytes: number): Buffer {
  const body = base64.replace(DATA_URL_PREFIX, '').replace(/\s+/g, '');
  if (body.length === 0) {
    throw new HttpError(400, 'サムネイル画像が空です');
  }
  if (body.length % 4 !== 0 || !BASE64_PATTERN.test(body)) {
    throw new HttpError(400, 'サムネイル画像が base64 として不正です');
  }

  // デコード前に長さから実バイト数を求め、上限超過なら Buffer を作らずに落とす
  const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
  const byteLength = (body.length / 4) * 3 - padding;
  if (byteLength > maxBytes) {
    throw new HttpError(400, `サムネイル画像は${maxBytes}バイト以内で指定してください`);
  }
  if (byteLength <= 0) {
    throw new HttpError(400, 'サムネイル画像が空です');
  }
  return Buffer.from(body, 'base64');
}

/**
 * マジックバイトから形式を決める。
 *
 * 判定そのものは `entityIcon.sniffImageFormat` を再利用する（PNG/JPEG/WebP/GIF の
 * マジックバイト表を二重に持たない）。ただし SVG はここでは受けない —
 * SVG はテキストでスクリプトを持ち得るうえ、採録のサムネイルは商品ページの写真であり
 * ベクタで届く道理が無い。受ける形式は狭いほど良い。
 *
 * @throws HttpError(400) 対応形式でない場合
 */
function detectFormat(buf: Buffer): CollectedThumbnailFormat {
  const format = sniffImageFormat(buf);
  if (format === null || format === 'svg') {
    throw new HttpError(400, 'サムネイル画像は png / jpeg / webp / gif のいずれかにしてください');
  }
  return format;
}

/**
 * 同じ鍵の別拡張子のファイルを消す。
 *
 * 再投函で形式が変わる（jpeg で採録していたサイトが webp に変わる等）と、拡張子違いの
 * 古いファイルが同じ鍵で残り、配信側が古い方を拾う事故になる。
 *
 * `entityIcon` は readdir で列挙しているが、あちらは1エンティティ1ディレクトリで中身が
 * 数個しかない。ここは全採録が1つのディレクトリに並ぶフラット構成で readdir のコストが
 * 件数に比例するため、**知っている拡張子だけを名指しで unlink** する。
 */
async function removeStaleFiles(dir: string, key: string, keepExt: string): Promise<void> {
  await Promise.all(
    ALL_EXTENSIONS.filter((ext) => ext !== keepExt).map((ext) =>
      fs.promises.unlink(path.join(dir, `${key}.${ext}`)).catch(() => undefined)
    )
  );
}

/** 検証を通った画像。`validateCollectedThumbnail` の戻り値で、保存はこれを受け取る */
export interface ValidatedThumbnail {
  bytes: Buffer;
  format: CollectedThumbnailFormat;
}

/**
 * base64 を検証してデコードする。**ディスクにも DB にも触れない純粋な検証**。
 *
 * 保存と2段に分けてあるのは、呼び出し側が「外部入力を全部弾いてから DB へ書く」順序を
 * 作れるようにするため。検証が DB 書き込みより後ろだと、壊れた画像に 400 を返しながら
 * 採録行だけが残る。しかもそれが上書きだった場合、payload は新しいのに絵は古いままの行
 * ＝「メタデータと絵の出所がずれた行」ができる（`kept` の分岐でわざわざ避けている状態）。
 *
 * @param base64   生の base64 文字列（`data:...;base64,` 付きでも可）
 * @param maxBytes デコード後の上限。既定は作品サムネイルの 1MB、プロフィール画像は `MAX_PROFILE_IMAGE_BYTES`
 * @throws HttpError(400) 空 / base64 不正 / 上限超過 / 対応形式でない場合
 */
export function validateCollectedThumbnail(
  base64: string,
  maxBytes: number = MAX_COLLECTED_THUMBNAIL_BYTES
): ValidatedThumbnail {
  const bytes = decodeBase64(base64, maxBytes);
  return { bytes, format: detectFormat(bytes) };
}

/**
 * 検証済みのサムネイル画像を保存し、data 相対パスを返す。
 *
 * 保存先は `(platformId, externalId)` から決まる決定的なパスなので、同じ商品を
 * 再投函すると同じ場所へ上書きされる（受け皿の行と実体が1対1で保たれる）。
 *
 * @param dataDir    data ディレクトリの絶対パス
 * @param platformId Platform マスタの id
 * @param externalId サイトが発行する商品 ID（ファイル名には使わない。ハッシュの材料）
 * @param thumbnail  `validateCollectedThumbnail` を通った画像
 * @returns 拡張子を含む data 相対パス（例: `.inbox/thumbnails/<hash>.png`）
 */
export async function saveCollectedThumbnail(
  dataDir: string,
  platformId: number,
  externalId: string,
  thumbnail: ValidatedThumbnail
): Promise<string> {
  const { bytes: buf, format } = thumbnail;
  const ext = EXT_BY_FORMAT[format];
  const key = buildThumbnailKey(platformId, externalId);
  const fileName = `${key}.${ext}`;

  const dir = path.join(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  // mkdir → 旧ファイル削除 → 書き込みは依存関係があるため直列（並列化しない）
  await fs.promises.mkdir(dir, { recursive: true });
  await removeStaleFiles(dir, key, ext);
  await fs.promises.writeFile(path.join(dir, fileName), buf);

  logger.info(LOG_MOD, 'Saved a collected thumbnail', {
    platformId,
    format,
    bytes: buf.length
  });
  return `${INBOX_THUMBNAIL_DIR}/${fileName}`;
}

/**
 * 採録行の削除に伴い、保存済みのサムネイル実体を消す。
 *
 * **best-effort**: 失敗しても throw しない（`logger.warn` に落とす）。呼び出し側
 * （`collectedDelete.ts`）は「DB 行を先に消してからこれを呼ぶ」順序を前提にしており、
 * ここが失敗しても DB との整合は崩れない —— 残るのは一覧から辿れない孤児ファイルで、
 * `DELETE /storage/inbox-thumbnails`（`/settings` のストレージ掃除）で回収できる
 * （逆に DB 側を後回しにすると、unlink 失敗時に
 * 「一覧に残るのに画像だけ 404 の行」という人が直せない壊れ方になる）。
 *
 * ENOENT（既に無い）も握り潰す。削除は何度呼んでも同じ結果になるべき操作で、
 * 再送・二重リクエストのたびに警告を積む必要は無い。
 *
 * @param dataDir      data ディレクトリの絶対パス
 * @param thumbnailPath DB の `thumbnailPath` 列（data 相対）。null なら何もしない
 */
export async function removeCollectedThumbnailFile(
  dataDir: string,
  thumbnailPath: string | null
): Promise<void> {
  if (thumbnailPath === null) return;

  // `INBOX_THUMBNAIL_DIR` の配下であることを前置きで確かめる。dataDir 内なら何でも
  // 消せる状態にしない — DB 由来の値は改竄され得る（`resolveIconAbsolutePath` と同じ
  // 考え方だが、あちらは dataDir 全体を許容範囲にする。ここはサムネイル保存先だけに絞る、
  // 配信口 `thumbnail.ts` より一段狭いガード）。範囲外は消さずに警告だけ残す
  const root = path.resolve(dataDir, ...INBOX_THUMBNAIL_DIR.split('/'));
  const absolutePath = path.resolve(dataDir, thumbnailPath);
  // 保存先ディレクトリ「そのもの」も弾く（`.inbox/thumbnails` を指す値で unlink を
  // 呼ぶと EISDIR になるだけだが、意図としては範囲外なのでここで落とす）
  if (!absolutePath.startsWith(root + path.sep)) {
    logger.warn(
      LOG_MOD,
      'Skipped deleting a collected thumbnail (path is outside the storage directory)',
      {
        thumbnailPath
      }
    );
    return;
  }

  try {
    await fs.promises.unlink(absolutePath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return;
    logger.warn(LOG_MOD, 'Failed to delete a collected thumbnail', {
      thumbnailPath,
      error: String(err)
    });
  }
}
