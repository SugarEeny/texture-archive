import type { PrismaClient } from '../../prismaClient';
import { getTitleIndex, type TitleIndex } from '../../titleCarryover/titleIndexCache';
import { titleInfo, type TitleInfo } from './titleCompare';

export interface OwnedContentIndex {
  infoById: Map<number, TitleInfo>;
  /** 比較キー → 作品 id。key が空の題名は載せない */
  byKey: Map<string, number[]>;
}

/**
 * TitleIndex を鍵にした派生のキャッシュ。TitleIndex が作り直されれば（invalidateTitleIndexCache・TTL）
 * 別オブジェクトになるので、無効化の配線を足さなくても追従する。
 */
const derived = new WeakMap<TitleIndex, OwnedContentIndex>();

/** TitleIndex から照会用の索引を作る（同じ TitleIndex なら同一参照を返す） */
export function deriveOwnedContentIndex(index: TitleIndex): OwnedContentIndex {
  const cached = derived.get(index);
  if (cached) return cached;
  const infoById = new Map<number, TitleInfo>();
  const byKey = new Map<string, number[]>();
  for (const row of index.rows) {
    const info = titleInfo(row.title);
    infoById.set(row.id, info);
    if (info.key === '') continue;
    const bucket = byKey.get(info.key);
    if (bucket) bucket.push(row.id);
    else byKey.set(info.key, [row.id]);
  }
  const value = { infoById, byKey };
  derived.set(index, value);
  return value;
}

/**
 * 作品の題名の索引。元の索引の仕様のまま、本体（parentContentId が null）・ゴミ箱以外だけを載せる。
 * 子（バリアント）の題名は題名の経路では当たらない。
 */
export async function getOwnedContentIndex(db: PrismaClient): Promise<OwnedContentIndex> {
  return deriveOwnedContentIndex(await getTitleIndex(db));
}
