// 抽出結果のクレジットに、いま選ばれている作品形式で役割を割り当て直す。
//
// 抽出時点では作品形式が確定していない（ドロップ直後は拡張子からの推測しか無い）ため、
// 役割は保存された値ではなく常にここで導出する。sourceRole を残してあるのはこのため。
//
// 採録レーン（roleId が undefined でない）は例外で、サーバの役割対応表で引いた id を使う。
// 対応表はサイトごとの表記を人が育てるもので、roleMap（ファイル形式の固定語彙）には乗せない。

import type { MetadataSource } from './types';
import { mapRole } from './roleMap';

/**
 * 未割当。ダイアログでは空の Select + バッジで出し、既定チェックを外す。
 * 人が役割を選んだ行だけ取り込む（applyMetadataImport はこの値の行を落とす）
 */
export const UNASSIGNED_ROLE = '';

/** マスタは環境によって入れ替わる。存在しない id を初期値にすると Select が空になる */
function toKnownRole(roleId: string, creatorTypeIds: string[] | undefined): string {
  if (!creatorTypeIds || creatorTypeIds.includes(roleId)) return roleId;
  return creatorTypeIds.includes('author') ? 'author' : (creatorTypeIds[0] ?? roleId);
}

/**
 * 採録レーンの役割。対応表に無い（null）も、マスタから消えた id も未割当にする。
 * ファイル由来のように作者へ倒さないのは、人が気付かないまま別の役割で保存されるのを防ぐため
 */
function collectedRole(roleId: string | null, creatorTypeIds: string[] | undefined): string {
  if (roleId === null) return UNASSIGNED_ROLE;
  if (creatorTypeIds && !creatorTypeIds.includes(roleId)) return UNASSIGNED_ROLE;
  return roleId;
}

export function resolveCreatorRoles(
  metadata: {
    source: MetadataSource;
    creators: readonly { sourceRole: string; roleId?: string | null }[];
  },
  contentTypeId: string | undefined,
  creatorTypeIds: string[] | undefined
): string[] {
  return metadata.creators.map((c) =>
    c.roleId !== undefined
      ? collectedRole(c.roleId, creatorTypeIds)
      : toKnownRole(mapRole(metadata.source, c.sourceRole, contentTypeId), creatorTypeIds)
  );
}
