/**
 * プラン画面（`/inbox/plans`）の応答の型。**Prisma もサーバーの他のモジュールも値では import しない
 * 純粋な型ファイル**（`paymentDtoTypes.ts` と同じ規約）。フロントの API クライアントとサーバーの各ルートが
 * 同じ型を import する。反映結果の形は `applyPlanReflection.ts` / `planBanners.ts` の型と構造で一致させ、
 * ルート側で代入して固定する（片方だけ増やすと typecheck が落ちる）。
 */
import type {
  CollectedPlanDto,
  CreatorCandidateDto,
  PayeeCreatorDto,
  PayeeCreatorMatchKind,
  PayeeCreatorRememberResponse
} from '../payments/paymentDtoTypes';

/** 届いたプランを持つクリエイター 1 人（支払先 = プラットフォーム × サイト上の ID）。左の一覧の 1 行 */
export interface PlanCreatorItem {
  platformId: number;
  platform: string;
  /** サイト上のクリエイター ID（決済の payee.externalId と同じもの） */
  creatorExternalId: string;
  /** 最新の表記 */
  creatorName: string;
  /** 最後に投函で見えた時刻（ISO）。行のうち最も新しい lastSeenAt */
  lastReceivedAt: string;
  /** 一覧から消えていないプランの数 */
  planCount: number;
  /** 消えていなくて、まだマスタに結ばれていないプランの数 */
  unregisteredCount: number;
  /** 一覧から消えていて、結ばれていないプランの数（確定で廃止済みとして登録される） */
  goneUnboundCount: number;
  /** 覚えた対応 > 名前の一致。決まらなければ null */
  creator: PayeeCreatorDto | null;
  match: PayeeCreatorMatchKind | null;
  creatorCandidates: CreatorCandidateDto[];
  /** 消えていない行（position 順）→ 消えた行（position 順） */
  plans: CollectedPlanDto[];
}

/** プランの反映の結果（`ReflectionSummary` と同じ形） */
export interface PlanReflectionSummaryDto {
  created: number;
  updated: number;
  bound: number;
  renameSkipped: Array<{ externalId: string; name: string }>;
  conflicts: Array<{ rowId: number; externalId: string; name: string }>;
}

/** バナーを写した結果（`BannerResult` と同じ形） */
export interface PlanBannerResultDto {
  written: number;
  failed: number;
}

/** クリエイターを確定して届いたプランをまとめて登録する要求 */
export interface PlanConfirmRequest {
  platformId: number;
  creatorExternalId: string;
  creatorId: number;
}

export interface PlanConfirmResponse {
  /** 対応表の変化。同じ対応でも反映はやり直す */
  outcome: PayeeCreatorRememberResponse['outcome'];
  plans: PlanReflectionSummaryDto;
  banners: PlanBannerResultDto;
}

/** 取り込みの種類ごとの「まだ片付いていない件数」（`GET /inbox/counts`） */
export interface InboxCountsResponse {
  /** 作品に結ばれていない採録 */
  metadata: number;
  /** 決済・プラン・プロフィールのどれかが未処理のクリエイター（支払先）の数 */
  creators: number;
  /** 対応先の Publisher を覚えていないパブリッシャーのプロフィールの数 */
  publishers: number;
}
