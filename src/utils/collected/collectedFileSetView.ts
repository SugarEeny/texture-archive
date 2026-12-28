// 採録に添えられた「作品ファイル」（束 = CollectedFileSet）を、一覧の行バッジ・右パネルの
// 「作品ファイル」節で表示するための純関数。API 呼び出しは持たない（`inboxFilesApi.ts` 側）。
//
// 型は境界の中立側（サーバの Prisma 非依存な型ファイル）から取る（`collectedFacts.ts` と
// 同じ理由）。写すと片方だけ増えて実機で落ちる

import type {
  CollectedFileSetGroup,
  CollectedFileSetGroupDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import { firstRenderedFormatLabel, previewIndexOf } from './collectedFilePreview';
import { formatSize } from '../fileUtils';
import { formatDateTimeForDisplay } from '../formatters';

/** kind ごとの呼び名と単位。動画等を足す時はここに1行足す（`collectedFileKinds.ts` と同じ方針） */
export const COLLECTED_FILE_KIND_LABELS: Record<
  CollectedFileKind,
  { label: string; unit: string }
> = {
  images: { label: '画像', unit: '枚' },
  text: { label: '本文', unit: '件' },
  audio: { label: '音声', unit: '本' },
  video: { label: '動画', unit: '本' },
  other: { label: 'その他', unit: '件' }
};

/**
 * この画面の固定文言。承認済みキャンバス（B-1 採用案）にある文言はそのまま採る。
 * キャンバスに無いもの（取り込み済み・作品は削除済み・削除確認モーダル）は新規に決めた
 * （呼び出し元の報告に「キャンバス由来 / 新規」の対応表がある）
 */
export const COLLECTED_FILE_SET_WORDING = {
  /** 完了と受信中が並走しているときに、完了の状態表示へ添える注記 */
  concurrentReceiving: '新しい作品ファイルを受信中（揃うと入れ替わる）',
  /** 受信開始から 24 時間超（サーバの掃除対象の基準と同じ） */
  stale: '放置（掃除の対象）',
  imported: '作品へ取り込み済み',
  /** imported.contentId が null（取り込み先の作品がゴミ箱経由等で消えている） */
  contentDeleted: '作品は削除済み',
  /** ready だが detail.complete.missing が空でない（実体の一部が置き場に無い） */
  missing: 'ファイルが一部欠けています',
  /** GET /files 自体が失敗した時。この関数群は返さない（呼び出し側の fetch 状態で扱う） */
  fetchError: '作品ファイルの情報を取得できませんでした',
  /** 「作品を作る」の止め/警告の注記（受信中は押せない・受信待ちは警告のみ） */
  createBlocked: {
    receiving: '作品ファイルを受信中です。届くと作れます',
    waiting: '作品ファイルがまだ届いていません。今作ると作品に入りません'
  },
  /**
   * 一覧の行バッジ専用の短い文言（Phase C の U-A。ユーザー承認済み表）。
   * パネルの `stale`（「放置（掃除の対象）」）より短い表記にしている
   */
  rowBadge: {
    receiving: '受信中',
    waiting: '受信待ち',
    stale: '放置'
  },
  deleteConfirm: {
    heading: '作品ファイルを削除しますか？',
    body: [
      '届いた作品ファイルを削除します。この操作は取り消せません。',
      '採録そのものは残ります。取り込み前なら、拡張機能から採録し直すと作品ファイルは再送されます。'
    ]
  }
} as const;

/** 束の要約に必要な列だけ（complete / pending の両方が満たす） */
interface FileSetCountable {
  kind: CollectedFileKind;
  fileCount: number;
  totalBytes: number;
}

/**
 * 「画像 40 枚・318.0 MB」。サイズの丸め桁は既存の `formatSize` に揃える
 * （キャンバスの表記「318 MB」とは小数点の有無が違うが、表記を増やさない）
 */
export function collectedFileSetSummaryLabel(set: FileSetCountable): string {
  const { label, unit } = COLLECTED_FILE_KIND_LABELS[set.kind];
  return `${label} ${set.fileCount} ${unit}・${formatSize(set.totalBytes)}`;
}

/**
 * 「N 分前から」「N 時間前から」「N 日前から」。`now` を引数で受けてテスト可能にする。
 * 未来の日時が渡っても（時計のずれ等）0 分前からにする
 */
export function collectedFileSetElapsedLabel(fromIso: string, now: Date): string {
  const diffMs = Math.max(0, now.getTime() - new Date(fromIso).getTime());
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 60) return `${minutes}分前から`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前から`;
  const days = Math.floor(hours / 24);
  return `${days}日前から`;
}

export type CollectedRowFileBadge =
  | { kind: 'ready'; text: string; fileKind: CollectedFileKind }
  | { kind: 'receiving' }
  | { kind: 'waiting' }
  | { kind: 'stale' }
  | null;

/**
 * 一覧の行バッジ。**ユーザー承認済み表**（キャンバス案 A-1 から変更。通信の記録
 * `pending.active` が入ったことに伴う仕様変更）:
 *
 * | 状態 | kind |
 * |---|---|
 * | 完了・未取り込み | `ready`（画像/本文のアイコン + 「画像40」等の pill） |
 * | 受信途中・通信中（`pending.active`） | `receiving`（回転スピナー + 「受信中」） |
 * | 受信途中・通信なし | `waiting`（スピナー無し「受信待ち」） |
 * | 放置（`pending.stale`） | `stale`（警告色のアイコン + 「放置」） |
 * | 取り込み済み / 両方無し | `null`（何も出さない。並走する受信途中があっても出さない） |
 *
 * 完了(未取り込み)と受信途中が並走していれば完了を優先する（変更なし）。
 * `stale` と `active` は同時に立たない（サーバ側の保証。`CollectedPendingFileSet.stale` 参照）が、
 * 万一両方立っていたら放置を優先する
 */
export function collectedRowFileBadge(
  fileSets: Pick<CollectedFileSetGroup, 'complete' | 'pending'>
): CollectedRowFileBadge {
  const { complete, pending } = fileSets;
  // 未取り込みの完了済みは、並走する受信途中より優先して出す。取り込み済みの完了済みは出さず、
  // 新しい作品ファイルが届き始めていれば下の受信の状態を出す（ユーザー承認済み）
  if (complete !== null && complete.imported === null) {
    const { label } = COLLECTED_FILE_KIND_LABELS[complete.kind];
    return { kind: 'ready', text: `${label}${complete.fileCount}`, fileKind: complete.kind };
  }
  if (pending !== null) {
    if (pending.stale) return { kind: 'stale' };
    if (pending.active) return { kind: 'receiving' };
    return { kind: 'waiting' };
  }
  return null;
}

export type FileSetPanelView =
  | { kind: 'none' }
  | {
      kind: 'receiving';
      /** detail 未取得の間は null（件数不明。届いたら差し替わる） */
      received: number | null;
      total: number;
      /** 進捗バーの分子。detail 未取得の間は null（`received` と同じ理由） */
      receivedBytes: number | null;
      /** 進捗バーの分母。summary（`pending.totalBytes`）から常に分かる */
      totalBytes: number;
      elapsedLabel: string;
      stale: boolean;
      /** 実際に通信しているか（一覧の行の「受信中 / 受信待ち」と同じ判定） */
      active: boolean;
    }
  | {
      kind: 'ready';
      summaryLabel: string;
      completedAtLabel: string;
      /** 先頭プレビューの有無。detail 未取得の間は false（`detail.complete.files` が要る） */
      hasPreview: boolean;
      /** 完了と同時に次の束を受信中（揃うと入れ替わる） */
      concurrentReceiving: boolean;
      /** 並走する受信が実際に通信中か（アイコンを回すかどうか）。省略は false */
      concurrentActive?: boolean;
      /**
       * 元の名前の一覧（`originalName ?? name`）。音声・動画・その他だけ。images・text と
       * detail 未取得の間は空（画像は名前を見せない）。
       * 既存の画面のテストが組む view を壊さないよう省略可（この関数は常に入れる）
       */
      names?: string[];
      /**
       * images の束の「`<img>` で出せる先頭の位置」。出せる画像が無ければ null（psd / clip だけ）。
       * images 以外と detail 未取得の間は無し（呼び出し側は hasPreview なら 0 とみなす）
       */
      previewIndex?: number | null;
      /** previewIndex が null のとき枠に出す形式ラベル（「PSD」「CLIP」）。それ以外は無し */
      formatLabel?: string | null;
    }
  | {
      kind: 'imported';
      contentId: number | null;
      atLabel: string;
      contentDeleted: boolean;
    }
  | {
      kind: 'missing';
      summaryLabel: string;
      missingCount: number;
    };

/** 名前を見せる kind（音声・動画・その他）だけ、detail の complete.files から一覧を作る */
const NAMED_KINDS: ReadonlySet<CollectedFileKind> = new Set(['audio', 'video', 'other']);

function fileNamesOf(
  kind: CollectedFileKind,
  detail: Pick<CollectedFileSetGroupDetail, 'complete'> | null
): string[] {
  if (!NAMED_KINDS.has(kind)) return [];
  return (detail?.complete?.files ?? []).map((f) => f.originalName ?? f.name);
}

/** images の束のプレビュー位置と、出せないときの形式ラベル。detail 未取得・images 以外は何も足さない */
function imagesPreviewOf(
  kind: CollectedFileKind,
  detail: Pick<CollectedFileSetGroupDetail, 'complete'> | null
): { previewIndex?: number | null; formatLabel?: string | null } {
  const files = detail?.complete?.files;
  if (kind !== 'images' || !files || files.length === 0) return {};
  const names = files.map((f) => f.name);
  const previewIndex = previewIndexOf(names);
  return {
    previewIndex,
    formatLabel: previewIndex === null ? firstRenderedFormatLabel(names) : null
  };
}

/**
 * 右パネル「作品ファイル」節の状態（1 群ぶん。群ごとの組み立ては `collectedFileSetGroupView.ts`）。
 *
 * `summary` は一覧と同じ要約（`CollectedItem.fileSetGroups` の 1 群。常にある）、`detail` は
 * `GET /inbox/collected/:id/files` の同じ kind の群（未取得・取得中は null）。detail が届く前も
 * summary だけで暫定の表示を組み、届いたら受信数・放置・欠け・先頭プレビューの有無を差し替える。
 * 取得失敗（fetch 自体が reject）はこの関数の外、呼び出し側の fetch 状態で扱う
 * （`COLLECTED_FILE_SET_WORDING.fetchError` を出す）
 */
export function buildFileSetPanelView(
  detail: Pick<CollectedFileSetGroupDetail, 'complete' | 'pending'> | null,
  summary: Pick<CollectedFileSetGroup, 'complete' | 'pending'>,
  now: Date
): FileSetPanelView {
  const { complete, pending } = summary;

  if (complete !== null) {
    if (complete.imported !== null) {
      return {
        kind: 'imported',
        contentId: complete.imported.contentId,
        atLabel: formatDateTimeForDisplay(complete.imported.at),
        contentDeleted: complete.imported.contentId === null
      };
    }

    const missingCount = detail?.complete?.missing.length ?? 0;
    if (missingCount > 0) {
      return {
        kind: 'missing',
        summaryLabel: collectedFileSetSummaryLabel(complete),
        missingCount
      };
    }

    return {
      kind: 'ready',
      summaryLabel: collectedFileSetSummaryLabel(complete),
      completedAtLabel: `${formatDateTimeForDisplay(complete.completedAt)} に完了`,
      hasPreview: (detail?.complete?.files.length ?? 0) > 0,
      concurrentReceiving: pending !== null,
      concurrentActive: detail?.pending?.active ?? pending?.active ?? false,
      names: fileNamesOf(complete.kind, detail),
      ...imagesPreviewOf(complete.kind, detail)
    };
  }

  if (pending !== null) {
    return {
      kind: 'receiving',
      received: detail?.pending?.received ?? null,
      total: pending.fileCount,
      receivedBytes: detail?.pending?.receivedBytes ?? null,
      totalBytes: pending.totalBytes,
      elapsedLabel: collectedFileSetElapsedLabel(pending.createdAt, now),
      stale: detail?.pending?.stale ?? false,
      // 詳細が届けばそちら（2 秒おきの取り寄せで最新）、届く前は一覧の要約の値
      active: detail?.pending?.active ?? pending.active
    };
  }

  return { kind: 'none' };
}
