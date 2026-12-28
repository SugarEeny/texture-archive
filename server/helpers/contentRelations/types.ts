import type { UploadPhase } from '../uploadTasks/busyContents';
import type { RelationRole } from './roles';

/** 関連付けの相手が登録済みの作品のとき */
export interface RelationWork {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  platformName: string | null;
  volNumber: number | null;
  /** 閲覧者の進捗。シリーズの棚と同じ規則 */
  progressPercent: number;
  isCompleted: boolean;
  /** アップロード処理中なら開けないので、ビューアーではなく詳細へ送る */
  uploadState: UploadPhase | null;
}

/** 関連付けの相手が未所持（題名と URL だけ）のとき */
export interface RelationExternal {
  title: string;
  url: string;
  /** 表示用のホスト名 */
  host: string;
}

/** work と external はどちらか片方だけが入る */
export type RelationTarget =
  { work: RelationWork; external: null } | { work: null; external: RelationExternal };

/** GET /contents/:id の relations の 1 件。role は開いている作品から見た相手の役割 */
export type ContentRelationDto = {
  id: number;
  role: RelationRole;
  note: string | null;
} & RelationTarget;

/**
 * 「続きの作品」。手で付けた続きがあればそれ、無ければ同じシリーズの次の巻（保存しない導出）。
 * relation は relations の中の 1 件と同じもの。
 */
export type NextWorkDto =
  { source: 'relation'; relation: ContentRelationDto } | { source: 'series'; work: RelationWork };

/** 詳細の応答に足す部分。関連付けの書き込み API もこの形で返す */
export interface ContentRelationsPayload {
  relations: ContentRelationDto[];
  nextWork: NextWorkDto | null;
}

/** 追加するときの入力。相手は登録済みの作品か、未所持の題名 + URL のどちらか */
export type RelationInput = {
  role: RelationRole;
  note?: string | null;
} & ({ partnerContentId: number } | { externalTitle: string; externalUrl: string });

/** 変更の入力。相手の指定は、未所持の行を登録済みの作品へ置き換えるときだけ付ける */
export interface RelationPatch {
  role?: RelationRole;
  note?: string | null;
  partnerContentId?: number;
  externalTitle?: string;
  externalUrl?: string;
}
