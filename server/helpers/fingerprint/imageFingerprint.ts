import { isDegenerateImageHash } from '../duplicates/fingerprintQuality';

/**
 * 作品を代表する少数の指紋を、既に計算済みの ImageMeta から選ぶ。
 *
 * ここでは画像のデコードをしない。全ページの dHash は finalize で ImageMeta に
 * 入っているので、そこから選ぶだけで済む。
 */

/** 選定の入力。ImageMeta の必要な列だけ */
export interface ImageMetaPoint {
  fileIndex: number;
  entryIndex: number | null;
  pHash64: string;
}

/** ページの並び順。cbz なら entryIndex、loose 画像なら fileIndex が効く */
const pageOrder = (m: ImageMetaPoint): number => m.fileIndex * 1e9 + (m.entryIndex ?? 0);

/**
 * 代表点を選ぶ。
 *
 * **位置（「全体の 5%, 11%, …」）で選んではいけない。** 同じ作品でも版によって
 * ページ数が違うことがあり、先頭に 1 枚多いだけで全点が別ページにずれる。
 * dHash は別ページなら完全に別の値になるので、集合一致でも救えない。
 *
 * 代わりに**ハッシュの値そのもので選ぶ**。dHash は劣化しても上位ビットがよく保存され
 * 下位ビットが揺れるので（実測）、値の昇順は 1〜3 ビットの揺れでは大きく動かない。
 * 逆にハッシュをスクランブルしてから選ぶ（xxhash 等）のは最悪手で、
 * 1 ビットの差で選択が完全にランダム化する。
 *
 * 表紙だけは別扱いで無条件に入れる。版が違っても表紙は一致することが多く、
 * 人が画面で見比べるときの手がかりにもなる。
 */
export function selectImageRepresentatives(
  metas: readonly ImageMetaPoint[],
  limit: number
): ImageMetaPoint[] {
  // 情報量の無いページを外し、同じハッシュのページは 1 点に畳む
  // （畳むときはページ順で先のものを残す。入力の並び順に結果を依存させない）
  const byHash = new Map<string, ImageMetaPoint>();
  for (const m of metas) {
    if (isDegenerateImageHash(m.pHash64).degenerate) continue;
    const prev = byHash.get(m.pHash64);
    if (prev === undefined || pageOrder(m) < pageOrder(prev)) byHash.set(m.pHash64, m);
  }

  const usable = [...byHash.values()];
  if (usable.length === 0 || limit <= 0) return [];

  const cover = usable.reduce((min, m) => (pageOrder(m) < pageOrder(min) ? m : min));
  const rest = usable
    .filter((m) => m !== cover)
    .sort((x, y) => (x.pHash64 < y.pHash64 ? -1 : x.pHash64 > y.pHash64 ? 1 : 0));

  return [cover, ...rest.slice(0, limit - 1)];
}
