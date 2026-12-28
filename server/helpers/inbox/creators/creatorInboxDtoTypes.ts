/**
 * クリエイターの取り込み（`/inbox/creators`）の応答の型。決済・プラン・プロフィールを
 * 「サイト上のクリエイター」(platformId, externalId) 単位に束ねる。
 * **Prisma もサーバーの他のモジュールも値では import しない純粋な型ファイル**（`paymentDtoTypes.ts` と同じ規約）。
 * フロントの API クライアントとサーバーの各ルートが同じ型を import する（写すと片方だけ増えて実機で落ちる）。
 */
import type {
  CollectedPlanDto,
  CreatorCandidateDto,
  PayeeCreatorDto,
  PayeeCreatorMatchKind,
  PayeeCreatorRememberResponse,
  PayeeOpenCounts
} from '../payments/paymentDtoTypes';
import type { PlanBannerResultDto, PlanReflectionSummaryDto } from '../plans/planDtoTypes';

/** 決済の要約。決済が 1 件も無い人は null */
export interface CreatorInboxPayments {
  /** 契約に結ばれていない・見送っていない決済の数 */
  pendingCount: number;
  /** 取り込み済みの決済の数 */
  importedCount: number;
  /** 最も新しい決済日 `YYYY-MM-DD` */
  latestPaidDay: string;
  /** 未処理の案の件数（種類ごと）。行・チップ・タブのバッジはこの合計で数える */
  open: PayeeOpenCounts;
}

/** プランの要約と届いたプラン。プランが 1 件も届いていない人は null */
export interface CreatorInboxPlans {
  /** 一覧から消えていないプランの数 */
  planCount: number;
  /** 消えていなくて、まだマスタに結ばれていないプランの数 */
  unregisteredCount: number;
  /** 一覧から消えていて、結ばれていないプランの数（確定で廃止済みとして登録される） */
  goneUnboundCount: number;
  /** 消えていない行（position 順）→ 消えた行（position 順） */
  plans: CollectedPlanDto[];
}

/** プロフィールの要約。プロフィールが届いていない人は null。中身は `GET /inbox/creator-profiles/:id` で取る */
export interface CreatorInboxProfile {
  /** 受け皿（CollectedCreatorProfile）の id */
  id: number;
  /** 反映が済んでいない（覚えた対応が無い、または反映先が覚えた対応のクリエイターと違う） */
  pending: boolean;
}

/** サイト上のクリエイター 1 人。左の一覧の 1 行 */
export interface CreatorInboxItem {
  platformId: number;
  platform: string;
  /** サイト上のクリエイター ID（決済の payee.externalId・プランの creator.externalId と同じもの） */
  externalId: string;
  /** 表示名。プロフィール → プラン → 決済の支払先名 の順で取る */
  name: string;
  /** 3 種のうち最も新しく届いた時刻（ISO） */
  lastReceivedAt: string;
  /** 覚えた対応 > 名前の一致。決まらなければ null */
  creator: PayeeCreatorDto | null;
  match: PayeeCreatorMatchKind | null;
  creatorCandidates: CreatorCandidateDto[];
  payments: CreatorInboxPayments | null;
  plans: CreatorInboxPlans | null;
  profile: CreatorInboxProfile | null;
}

/** `GET /inbox/creators`。並びは 未処理あり → 最終受信の新しい順 → 名前 */
export interface CreatorInboxResponse {
  items: CreatorInboxItem[];
}

/** 対応づけを確定する要求（`POST /inbox/creators/confirm`） */
export interface CreatorConfirmRequest {
  platformId: number;
  externalId: string;
  creatorId: number;
}

/** 届いたプランとプロフィールを消す要求（`POST /inbox/creators/delete`） */
export interface CreatorInboxDeleteRequest {
  platformId: number;
  externalId: string;
}

/** 実際に消えた行数。決済・対応・マスタは消さない */
export interface CreatorInboxDeleteResponse {
  plans: number;
  profiles: number;
}

/** プロフィールの反映の結果（`ReflectProfileRowResult` を要約した形）。プロフィールが無ければ null */
export interface CreatorProfileReflectionDto {
  icon: 'written' | 'kept' | 'none' | 'failed';
  cover: 'written' | 'kept' | 'none' | 'failed';
  adult: 'written' | 'kept' | 'none' | 'failed';
  linksAdded: number;
}

export interface CreatorConfirmResponse {
  /** 対応表の変化。同じ対応でも反映はやり直す */
  outcome: PayeeCreatorRememberResponse['outcome'];
  /** 待っていたプランの登録の結果（§18 の規則。プランが無ければ件数 0） */
  plans: PlanReflectionSummaryDto;
  banners: PlanBannerResultDto;
  profile: CreatorProfileReflectionDto | null;
}

/** 比較表の項目 */
export type ProfileField =
  | 'icon'
  | 'cover'
  | 'links'
  | 'name'
  | 'description'
  | 'category'
  | 'adult'
  | 'userId';

/**
 * 比較表の状態。文言はフロント（`profileView.ts`）が持つ。
 * willReflect = 確定で反映 / willAdd = 確定で N 件追加 / masterHasValue = マスタに値あり /
 * same = 一致 / notReflected = 反映しない / afterMapping = 対応づけ後に反映
 */
export type ProfileRowState =
  | 'willReflect'
  | 'willAdd'
  | 'masterHasValue'
  | 'same'
  | 'notReflected'
  | 'afterMapping';

export interface ProfileComparisonRow {
  field: ProfileField;
  state: ProfileRowState;
  /** state が willAdd のときの追加件数。それ以外は 0 */
  addCount: number;
}

/** 届いたプロフィールの値（最新の投函。送られなかった項目は null） */
export interface ReceivedCreatorProfileDto {
  id: number;
  platformId: number;
  platform: string;
  externalId: string;
  name: string;
  userId: string | null;
  description: string | null;
  /** 正規化済みの URL（サイトの並び順）。送られなければ空 */
  links: string[];
  category: string | null;
  adult: boolean | null;
  /** 受け皿の画像の配信 URL（`/api/inbox/creator-profiles/:id/icon?v=…`）。無ければ null */
  iconUrl: string | null;
  coverUrl: string | null;
  lastSeenAt: string;
}

/**
 * 比べる相手のマスタのクリエイターの値。画像は path のまま返し、URL はフロントの
 * `entityIconUrl` / `creatorCoverUrl` で組む（版管理付きの URL の組み立てをそこへ一本化しているため）
 */
export interface MasterCreatorProfileDto {
  id: number;
  name: string;
  links: string[];
  iconPath: string | null;
  coverPath: string | null;
  adult: boolean | null;
}

/** `GET /inbox/creator-profiles/:id?creatorId=N`。creatorId が無ければ master は null で、画像・リンクは afterMapping */
export interface CreatorProfileDetailResponse {
  profile: ReceivedCreatorProfileDto;
  master: MasterCreatorProfileDto | null;
  rows: ProfileComparisonRow[];
}
