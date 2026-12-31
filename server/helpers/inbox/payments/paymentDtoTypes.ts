/**
 * 決済の画面（§16）の応答の型。**Prisma もサーバーの他のモジュールも import しない純粋な型ファイル**
 * （`collectedDtoTypes.ts` と同じ規約）。フロントの API クライアントと、サーバーの各ルートが
 * **同じ型を import する**（写すと片方だけ増えて実機で落ちる）。
 */
import type { PaymentProposal, PlanContract } from './planPaymentProposals';

/** 決済 1 件（`GET /inbox/payments` の要素、案の応答の `payments`） */
export interface PaymentDto {
  id: number;
  platformId: number;
  platform: string;
  paymentId: string;
  paidAt: string;
  paidDay: string;
  amount: number;
  currency: string;
  payee: { externalId: string; name: string };
  extra: Record<string, string | number> | null;
  receivedAt: string;
  /** 取り込み先の契約。null なら未取り込み */
  contractId: number | null;
  skipped: boolean;
}

/** 支払先に対応するクリエイター。決まらなければ null */
export interface PayeeCreatorDto {
  id: number;
  name: string;
}

/** 名前で引けたクリエイターの候補（本名一致が先、別名一致が後） */
/**
 * 候補に挙げた理由。上ほど確か。
 * account = プロフィールが互いか片方のアカウントを指している / link = 同じ先へのリンクがある /
 * name・alias = 本名・別名が同じ / announcement = 末尾の告知を除くと同じ / at = 「@」より前が同じ
 */
export type CreatorCandidateVia = 'account' | 'link' | 'name' | 'alias' | 'announcement' | 'at';

export interface CreatorCandidateDto {
  id: number;
  name: string;
  distinguishingText: string | null;
  via: CreatorCandidateVia;
}

/** どちらで決まったか: 人が選んで覚えた対応 / 名前の一致 */
export type PayeeCreatorMatchKind = 'remembered' | 'name';

/** 支払先の未処理の案の件数（種類ごと）。案の応答の `proposals` を種類で数えたもの */
export interface PayeeOpenCounts {
  new: number;
  extend: number;
  review: number;
  end: number;
}

/** `GET /inbox/payments/payees` の 1 行（左ペイン） */
export interface PayeeListItem {
  platformId: number;
  platform: string;
  payeeExternalId: string;
  payeeName: string;
  pendingCount: number;
  importedCount: number;
  latestPaidDay: string;
  /** 未処理の案の件数。end だけ残った支払先（pendingCount が 0）も、ここで分かる */
  open: PayeeOpenCounts;
  creator: PayeeCreatorDto | null;
  match: PayeeCreatorMatchKind | null;
}

/** 案の応答の契約。`label` は一覧と同じ表示名（プランは「クリエイター / プラン」、プラットフォーム契約は名前） */
export type PaymentContractDto = PlanContract & { label: string };

/** 契約の候補になるプラン */
export interface PlanCandidateDto {
  id: number;
  name: string;
  tier: number;
  authorId: number;
  archived: boolean;
  /** そのプランの契約の額・通貨（重複なし）。「同じ額の契約あり」の判定は画面がカードごとに行う */
  contractAmounts: { amount: number; currency: string }[];
  /** プランの月額（未設定は null）。「月額が同じ」の判定は画面がカードごとに行う */
  fee: number | null;
  currency: string | null;
  /** 結んだ採録プラン（CollectedPlan）がいま支援中か。結びが無ければ false */
  supporting: boolean;
}

/** 拡張から届いたサイトのプラン（`CollectedPlan`）。支払先の行だけを案の応答に載せる */
export interface CollectedPlanDto {
  id: number;
  name: string;
  fee: number;
  currency: string;
  description: string | null;
  adult: boolean | null;
  supporting: boolean;
  /** 一覧から消えている（goneAt あり） */
  gone: boolean;
  /** 結んだマスタのプラン。未登録なら null */
  planId: number | null;
  /** 受け皿に残した画像の配信 URL（`?v=` は画像の版）。画像が無ければ null */
  imageUrl: string | null;
}

/** `GET /inbox/payments/proposals` の応答（右ペイン） */
export interface PaymentProposalsResponse {
  platform: string;
  payee: { externalId: string; name: string } | null;
  /** 案の計算に使った今日のカレンダー日 */
  today: string;
  creator: PayeeCreatorDto | null;
  match: PayeeCreatorMatchKind | null;
  /** 名前（本名・別名）で引けたクリエイター。2 件以上なら creator は null で、人が選ぶ */
  creatorCandidates: CreatorCandidateDto[];
  payments: PaymentDto[];
  contracts: PaymentContractDto[];
  proposals: PaymentProposal[];
  plans: PlanCandidateDto[];
  /** この支払先に届いたサイトのプラン。消えていない行（position 順）→ 消えた行の順。無ければ空 */
  collectedPlans: CollectedPlanDto[];
}

// ============================================
// 書き込みの要求・応答（`POST /inbox/payments/import` / `/skip`）
// ============================================
// zod の本文スキーマ（`routes/inbox/paymentsImport.ts` / `paymentsSkip.ts`）とは、型の相互代入で一致を
// 固定している（片方だけ変えると typecheck が落ちる）。フロントの API クライアントはこちらを import する。

/** 取り込む案の種類（`PaymentProposal.kind` の、確定できるもの） */
export type PaymentImportKind = 'new' | 'extend' | 'end';

/** 案を契約として確定する要求。`new` のときだけ target・期間・額を持てる */
export interface PaymentImportRequest {
  platform: string;
  payee: { externalId: string };
  kind: PaymentImportKind;
  paymentIds: number[];
  /** extend / end のとき、案の契約 */
  contractId?: number;
  /** new のみ。契約の対象。collectedPlanId は拡張から届いた未登録のサイトのプラン（creatorId が要る） */
  target?: { planId: number } | { platformId: number } | { collectedPlanId: number };
  /** new のみ。人が直した値（省略は案の値） */
  startedAt?: string;
  endedAt?: string | null;
  amount?: number;
  currency?: string;
  /** 支払先 → クリエイターの対応を覚える */
  creatorId?: number;
}

export interface PaymentImportResponse {
  contractId: number;
  /** 契約に結んだ決済の件数（end は 0） */
  linked: number;
}

/** 決済に「取り込まない」印を付け外しする要求 */
export interface PaymentSkipRequest {
  paymentIds: number[];
  skipped: boolean;
}

export interface PaymentSkipResponse {
  /** 印の状態が実際に変わった件数 */
  updated: number;
}

/** 採録の作者のサイト上の ID → クリエイターの対応を覚える要求（`POST /inbox/payee-creators/remember`） */
export interface PayeeCreatorRememberRequest {
  platformId: number;
  payeeExternalId: string;
  creatorId: number;
}

export interface PayeeCreatorRememberResponse {
  /** created = 新規 / updated = 別のクリエイターから上書き / unchanged = 同じ対応で書かず */
  outcome: 'created' | 'updated' | 'unchanged';
}

/** 終了の案を「継続のまま」にして見送る要求。`endedAt` は見送る案の最後の日（今の案と一致しなければ 409） */
export interface PaymentKeepOpenRequest {
  platform: string;
  payee: { externalId: string };
  contractId: number;
  endedAt: string;
}

export interface PaymentKeepOpenResponse {
  contractId: number;
}
