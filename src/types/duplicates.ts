// ============================================
// Duplicate Cleanup Types
// ============================================
// 重複整理（GET /api/duplicates 系）のレスポンス型。
// サーバ側の対は `server/helpers/duplicates/`（scanDuplicates.ts / loadPairBriefs.ts /
// blockIndex.ts）。**スキャン結果はサーバに保存されない** — 画面を開くたびに索引から
// 作り直すので、作品を編集・削除しても結果が陳腐化しない。保存されるのは
// 「これは重複ではない」という人の判断（却下＝dismissal）だけ。
//
// `src/services/api/types.ts` に置かないのは、同ファイルが行数の絶対上限に迫っているため。

/** 指紋の種別。1 作品の指紋は 1 種別しか持たない */
export type DuplicateKind = 'image' | 'video' | 'audio';

/**
 * 候補ペアに出てくる作品の表示情報。
 * サーバの `ContentBrief` と対だが、**`createdAt` は JSON を通るので `string`**（Date ではない）。
 */
export interface DuplicateContentBrief {
  id: number;
  title: string;
  contentTypeId: string;
  platformId: number | null;
  platformName: string | null;
  /**
   * `/api/media/<id>/thumbnail`。サムネ未設定は null。
   * サーバが組み立てて返す（内部の実パスは API に出てこない）
   */
  thumbnailUrl: string | null;
  /** ISO 8601 文字列 */
  createdAt: string;
  fileCount: number;
  /**
   * ファイルの合計バイト数。「どちらを実体の残す側にするか」の初期選択に使う
   * （大きい方＝高画質版を残す）
   */
  totalBytes: number;
  /** ContentFile.length の合計。画像系はページ数、動画・音声はミリ秒 */
  totalLength: number;
}

/** 重複候補のペア 1 件 */
export interface DuplicatePair {
  a: DuplicateContentBrief;
  b: DuplicateContentBrief;
  kind: DuplicateKind;
  /** 何ブロックで当たったか（一致の強さ） */
  hits: number;
  /** 一致した代表点の数 */
  matched: number;
  /** 比較の分母 */
  compared: number;
  /** matched / compared（0..1） */
  ratio: number;
  /** 精査を通ったか。一覧はこれが true のものを先に並べて返す */
  verified: boolean;
  /** 「代表点 16 点中 14 点が一致」など画面にそのまま出す根拠 */
  reason: string;
  /** false なら別プラットフォーム版どうし（この機能の主目的） */
  samePlatform: boolean;
}

/** ブロックごとの索引の偏り。**捨てる前**の実態（捨てた後だと偏りが見えない） */
export interface DuplicateBlockStat {
  blockNo: number;
  distinctKeys: number;
  maxBucket: number;
}

/** スキャンの内訳。画面では「なぜこの件数なのか」の説明に使う */
export interface DuplicateScanStats {
  scannedWorks: number;
  fingerprintRows: number;
  /** 精査する前の候補ペア数 */
  candidatePairs: number;
  verifiedPairs: number;
  /** 却下済みとして落としたペア数 */
  dismissedPairs: number;
  /** 上限に達して新規ペアの追加を止めたか。true なら結果は全体の一部 */
  truncated: boolean;
  /** 上限を超えて丸ごと捨てたバケット数 */
  droppedBuckets: number;
  /** 捨てたバケットに入っていた作品参照の総数 */
  droppedRows: number;
  /** 情報量が無くて索引に載せなかった点数 */
  degenerateSkipped: number;
  perBlock: DuplicateBlockStat[];
}

export interface DuplicateScanResponse {
  pairs: DuplicatePair[];
  stats: DuplicateScanStats;
}

/** 「このペアは重複ではない」という人の判断の記録。**スキャン結果側と違いサムネ URL は付かない** */
export interface DuplicateDismissal {
  a: DuplicateContentBrief;
  b: DuplicateContentBrief;
  /** ISO 8601 文字列 */
  dismissedAt: string;
}

export interface DuplicateDismissalsResponse {
  dismissals: DuplicateDismissal[];
}

/**
 * 却下の登録結果。**id の順序はサーバ側で正規化される**ので、
 * 送った contentIdA / contentIdB と入れ替わって返ることがある。
 */
export interface DuplicateDismissalResult {
  contentIdA: number;
  contentIdB: number;
  /** ISO 8601 文字列 */
  dismissedAt: string;
}

// ============================================
// 整理の実行（実体を寄せる / 統合削除）
// ============================================
// サーバの対は `server/helpers/duplicates/previewFileSource.ts` / `previewMerge.ts` /
// `applyFileSource.ts` / `applyMerge.ts` / `mergePlan.ts`。
// **下見と本実行はエンドポイントが別**（dryRun フラグにしない）。下見は通らない
// 組み合わせでも 200 + `ok: false` を返し、本実行は 409 を投げる。

/** 借り手に残っている読書位置・しおりを貸し元へ移すか捨てるか */
export type DuplicateTransferChoice = 'transfer' | 'discard';

/** 実体を寄せられない理由。サーバの `FileSourceRejection` と対 */
export type DuplicateFileSourceRejection =
  | 'not-found'
  | 'same-content'
  | 'borrower-not-finalized'
  | 'lender-not-finalized'
  | 'lender-is-borrower'
  | 'borrower-is-lender'
  | 'variant-child'
  | 'already-linked';

/** 「実体を片方に寄せる」下見。数えるだけで何も変わらない */
export interface DuplicateFileSourcePreview {
  ok: boolean;
  reason?: DuplicateFileSourceRejection;
  /** ok が false のときに画面へそのまま出す日本語 */
  message?: string;
  /** 借り手の実体を消すことで空くバイト数 */
  freedBytes: number;
  fileCount: number;
  progressCount: number;
  bookmarkCount: number;
  /** 指す先のページが無くなるので必ず消える件数 */
  annotationCount: number;
}

export interface DuplicateFileSourceResult {
  freedBytes: number;
  transferredProgress: number;
  transferredBookmarks: number;
  removedAnnotations: number;
}

/** 統合時に項目ごとの採用を選ばせるための差分 1 件。サーバの `MergeDiffField` と対 */
export interface DuplicateMergeDiffField {
  key: string;
  label: string;
  /** 表示用に文字列化済み。null は「未設定」 */
  keepValue: string | null;
  dropValue: string | null;
  /** 同じなら画面で折りたたむ */
  same: boolean;
}

/** 消える側から残す側へ移る（または消える）件数 */
export interface DuplicateMergeCounts {
  tags: number;
  creators: number;
  bookmarks: number;
  progress: number;
  priceRecords: number;
  listItems: number;
  articles: number;
  relations: number;
  viewSessions: number;
  /** 指す先のページが無くなるので必ず消える */
  annotations: number;
  files: number;
}

export interface DuplicateMergePreview {
  ok: boolean;
  message?: string;
  diff: DuplicateMergeDiffField[];
  counts: DuplicateMergeCounts;
}

export interface DuplicateMergeResult {
  movedBookmarks: number;
  movedProgress: number;
  movedPriceRecords: number;
  movedViewSessions: number;
  removedAnnotations: number;
}

/**
 * 項目ごとの採用。`union`（両方を合わせる）はタグ・クリエイターだけが取れる。
 * 指定の無い項目は「残す側の値を保つ」（サーバの既定）。
 */
export type DuplicateAdoptChoice = 'keep' | 'drop' | 'union';
export type DuplicateAdoption = Record<string, DuplicateAdoptChoice>;
