/**
 * パブリッシャーのプロフィールの口（`POST /api/inbox/publisher-profiles`、§21）の応答の型。
 * **Prisma もサーバーの他のモジュールも import しない純粋な型ファイル**（`collectedDtoTypes.ts` と同じ規約）。
 * 受け皿に覚える画像の印（sha256）は応答に出さず、状態の文字列だけを返す。
 */

/** written = 埋めた / kept = 触らなかった / none = 受け皿に値が無い / failed = 例外 */
export type PublisherReflectionStatus = 'written' | 'kept' | 'none' | 'failed';

export interface PublisherProfileReflectionDto {
  icon: PublisherReflectionStatus;
  nameReading: PublisherReflectionStatus;
}

export interface SavePublisherProfileResultDto {
  outcome: 'created' | 'updated' | 'unchanged';
  /** 対応するパブリッシャー。null なら対応が無いので受け皿で待つ */
  publisherId: number | null;
  /** 対応が無ければ null */
  reflection: PublisherProfileReflectionDto | null;
  /** 解決したプラットフォームが仮登録のときだけ true（それ以外はキーごと出さない） */
  platformProvisional?: true;
}

/** サイト上のパブリッシャー ID → Publisher の対応を覚える要求（`POST /inbox/site-publishers/remember`） */
export interface SitePublisherRememberRequest {
  platformId: number;
  publisherExternalId: string;
  publisherId: number;
}

export interface SitePublisherRememberResponse {
  /** created = 新規 / updated = 別のパブリッシャーから上書き / unchanged = 同じ対応で書かず */
  outcome: 'created' | 'updated' | 'unchanged';
}
