import { relationUrlKey } from '../../../server/helpers/contentRelations/relationUrl';
import type { ContentRelationDto, RelationInput, RelationValue } from '../../types/contentRelation';

/** フォームで持つ関連付け 1 件。id が null ならまだ保存していない追加ぶん */
export interface RelationDraft {
  /** 画面内で行を指す鍵。持ち越しの前後でも変わらない */
  key: string;
  id: number | null;
  value: RelationValue;
}

let sequence = 0;
/** 復元した下書きと衝突しないよう、画面をまたいで進む連番にする */
export function newRelationDraft(value: RelationValue): RelationDraft {
  sequence += 1;
  return { key: `new-${sequence}`, id: null, value };
}

export function toRelationDrafts(relations: ContentRelationDto[]): RelationDraft[] {
  return relations.map(({ id, ...value }) => ({ key: `saved-${id}`, id, value }));
}

export function toRelationInput({ role, note, work, external }: RelationValue): RelationInput {
  return work
    ? { role, note, partnerContentId: work.id }
    : { role, note, externalTitle: external.title, externalUrl: external.url };
}

/**
 * 同じ相手を 2 回結ぼうとしているなら理由を返す。others は対象の行を除いた下書き全体。
 * 未所持の URL は表記の違いを吸収して比べる（サーバの一意キーと同じ規則）
 */
export function duplicateRelationReason(
  value: RelationValue,
  others: RelationDraft[]
): string | null {
  if (value.work) {
    const id = value.work.id;
    return others.some((d) => d.value.work?.id === id) ? 'この作品はすでに関連付けています' : null;
  }
  const key = relationUrlKey(value.external.url);
  const same = others.some((d) => d.value.external && relationUrlKey(d.value.external.url) === key);
  return same ? 'この URL はすでに関連付けています' : null;
}
