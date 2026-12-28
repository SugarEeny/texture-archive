// 作品の関連付けの型。サーバの定義が唯一の正なので、写さずに再輸出する
import type { RelationRole } from '../../server/helpers/contentRelations/roles';
import type { RelationTarget } from '../../server/helpers/contentRelations/types';

export type { RelationRole };
export type {
  ContentRelationDto,
  ContentRelationsPayload,
  NextWorkDto,
  RelationExternal,
  RelationInput,
  RelationPatch,
  RelationTarget,
  RelationWork
} from '../../server/helpers/contentRelations/types';

/**
 * 行やダイアログが描くのに要る分。保存済みの ContentRelationDto も、
 * 追加 / 編集フォームの下書き（まだ id が無い）もこの形で渡せる
 */
export type RelationValue = { role: RelationRole; note: string | null } & RelationTarget;

/** GET /relation-url-matches の 1 件（同じ URL を持つ登録済みの作品） */
export interface RelationUrlMatch {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  platformName: string | null;
}
