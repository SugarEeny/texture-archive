/**
 * サブスクプランの横長バナー画像まわりの純粋関数・定数・型。
 * サーバ（`server/routes/subscriptionPlans.ts`）が受け付ける形式・上限と揃える。
 * SVG はスクリプトを含み得るため受け付けない（決定事項）。
 */

/** 受け付ける画像の MIME */
export const BANNER_ACCEPT_TYPES: readonly string[] = [
  'image/png',
  'image/webp',
  'image/jpeg',
  'image/gif'
];

/** `<input type="file" accept>` へそのまま渡せるカンマ区切り */
export const BANNER_ACCEPT_ATTR = BANNER_ACCEPT_TYPES.join(',');

/** 上限 50MB（サーバの `express.raw` の上限と同値） */
export const BANNER_MAX_BYTES = 50 * 1024 * 1024;

/** MIME が空のブラウザ向けの拡張子表（小文字・ドットなし） */
const BANNER_EXTENSIONS: readonly string[] = ['png', 'webp', 'jpg', 'jpeg', 'gif'];

const FORMATS_HINT = 'png / webp / jpeg / gif';

/**
 * フォームが持つバナーの変更内容。
 * - `set`: この画像で登録 / 差し替える
 * - `clear`: 登録済みのバナーを外す（プラン作成時は意味を持たない）
 * 変更しない場合は値ごと持たない（`undefined`）。
 */
export type BannerChange = { kind: 'set'; file: File } | { kind: 'clear' };

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * 選んだファイルを送ってよいか検査する。OK なら null、NG なら表示用の日本語文言を返す。
 * MIME で判定し、MIME が空（ブラウザが判定できなかった）ときだけ拡張子で判定する。
 * 中身の検証はサーバが行う（ここは早めに人へ伝えるための足切り）。
 */
export function validateBannerFile(file: {
  type: string;
  name: string;
  size: number;
}): string | null {
  const mime = file.type.toLowerCase();
  if (mime === 'image/svg+xml' || (mime === '' && extensionOf(file.name) === 'svg')) {
    return `SVG は使えません（${FORMATS_HINT}）`;
  }
  const supported =
    mime !== ''
      ? BANNER_ACCEPT_TYPES.includes(mime)
      : BANNER_EXTENSIONS.includes(extensionOf(file.name));
  if (!supported) return `対応していない画像形式です（${FORMATS_HINT}）`;
  if (file.size > BANNER_MAX_BYTES) {
    return `ファイルが大きすぎます（上限 ${BANNER_MAX_BYTES / (1024 * 1024)}MB）`;
  }
  return null;
}

/** 保存パスのファイル名部分を `?v=` に載せた画像 URL（差し替えでキャッシュを掴ませない） */
function versionedMediaUrl(base: string, storedPath: string | null): string | null {
  if (!storedPath) return null;
  const fileName = storedPath.slice(storedPath.lastIndexOf('/') + 1);
  return `${base}?v=${encodeURIComponent(fileName)}`;
}

/**
 * プランのバナー画像の URL。バナーが無ければ null。
 *
 * **バナー URL の組み立てはこの関数だけで行うこと。** `bannerPath` のファイル名部分
 * （`banner-<hash12>.<ext>`）を `?v=` に載せているため、画像を差し替えると URL が変わり、
 * ブラウザが古い画像のキャッシュを掴み続けない。各所で URL を手組みするとこの版管理が壊れる。
 * サーバは `?v=` を無視するので、値そのものに意味は無い（URL を変えるためだけの印）。
 */
export function subscriptionPlanBannerUrl(plan: {
  id: number;
  bannerPath: string | null;
}): string | null {
  return versionedMediaUrl(`/api/media/subscription-plans/${plan.id}/banner`, plan.bannerPath);
}

/**
 * クリエイターのカバー画像の URL。カバーが無ければ null。
 * 版管理の考え方は `subscriptionPlanBannerUrl` と同じ（URL の組み立てはこの関数だけで行う）。
 */
export function creatorCoverUrl(creator: { id: number; coverPath: string | null }): string | null {
  return versionedMediaUrl(`/api/media/creators/${creator.id}/cover`, creator.coverPath);
}
