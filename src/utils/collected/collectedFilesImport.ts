// 取り込みダイアログのサムネイル候補・スロットへの受け渡しを組む純関数。
//
// 表示の状態（バッジ・右パネル）は `collectedFileSetView.ts`、束の選び方は `collectedFilesChoice.ts` の担当で、
// こちらはサムネイル候補とスロットへ渡す値だけを持つ。

import type {
  CollectedFileSetGroupDetail,
  CollectedFilesDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';
import { COLLECTED_FILE_KIND_LABELS } from './collectedFileSetView';
import { collectedFileUrl } from './collectedRoutes';
import type { CollectedRefKind } from '../../../server/helpers/contentArticle/collectedRefs';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import type { CollectedDialogFileSet, CollectedSlotFiles } from './collectedTypes';
import type { MetadataPatch } from '../fileMetadata/applyMetadataImport';
import { firstRenderedFormatLabel, previewIndexOf } from './collectedFilePreview';
import { dedupExtensions } from '../fileSlotContent';

/**
 * この画面の固定文言（承認済みキャンバス C-1 から採る。無いものは新規に決めた候補案）。
 * 呼び出し元の報告に「キャンバス由来 / 新規」の対応表がある
 */
export const COLLECTED_FILES_IMPORT_WORDING = {
  thumbnailRowLabel: 'サムネイル — 2 つの候補からどちらかを選ぶ',
  pickCard: {
    extension: { title: '拡張のサムネイル', caption: '採録に添付' },
    filesTitle: '作品ファイル 1枚目'
  }
} as const;

/** 「作品ファイル 1枚目」ピックカードの添え書き。例:「画像40枚のうち先頭」 */
export function collectedFilesPickCardCaption(
  files: Pick<CollectedDialogFileSet, 'kind' | 'fileCount'>
): string {
  const { label, unit } = COLLECTED_FILE_KIND_LABELS[files.kind];
  return `${label}${files.fileCount}${unit}のうち先頭`;
}

/**
 * 束の一覧から、サムネイルの「作品ファイル 1 枚目」の URL を求める。完了・未取り込みの images の束
 * だけが持てる（kind を付けて、他の kind の束があっても images の束を指す）。
 * 配信口は psd / clip を返さない（404）ので、`<img>` で表示できる画像の先頭を指す。ファイル名が
 * 分かる束で表示できる画像が無ければ null（psd / clip だけの作品はサーバーが描画したサムネイルを付ける）。
 * ファイル名が不明な束は 0 枚目とみなす。無ければ null
 */
export function imagesPreviewUrlOf(
  sets: readonly CollectedDialogFileSet[] | undefined
): string | null {
  const images = sets?.find((s) => s.kind === 'images' && s.status === 'ready');
  if (!images) return null;
  const index = previewIndexOf(images.fileNames);
  return index === null ? null : collectedFileUrl(images.collectedId, index, 'images');
}

/**
 * 記事本文の `ta:<kind>/<n>` が指せる範囲（kind ごとの束の枚数）。本文の参照のうち
 * 1 ≦ n ≦ 枚数 のものだけが実在する。本文（text）の束は参照の対象外。受信中・取り込み済みの束も
 * 宣言された枚数で数える（参照は束が揃ってから解決される）。束の無い kind はキー無し = 参照は 0 件
 */
export function articleRefLimitsOf(
  sets: readonly CollectedDialogFileSet[] | undefined
): Partial<Record<CollectedRefKind, number>> {
  const limits: Partial<Record<CollectedRefKind, number>> = {};
  for (const set of sets ?? []) {
    if (set.kind !== 'text') limits[set.kind] = set.fileCount;
  }
  return limits;
}

export type ThumbnailSource = 'extension' | 'files';

export interface CollectedThumbnailCandidate {
  source: ThumbnailSource;
  url: string;
}

export interface CollectedThumbnailCandidates {
  /** 0〜2件。0件ならピックカード自体を出さない */
  candidates: CollectedThumbnailCandidate[];
  /** 拡張のサムネイルがあればそちら、無ければ作品ファイルの1枚目。候補が無ければ null */
  defaultSource: ThumbnailSource | null;
}

/** ピックカード（`ThumbnailPickCard`）に渡す 1 候補。題と添え書きまで解決済みの形 */
export interface ThumbnailPickOption {
  source: ThumbnailSource;
  url: string;
  title: string;
  /** 補足（「採録に添付」「画像40枚のうち先頭」等）。SP では省いて詰める */
  caption: string;
}

/** 候補に題と添え書きを付ける。並び（拡張が先）はそのまま */
export function toThumbnailPickOptions(
  candidates: CollectedThumbnailCandidate[],
  files: Pick<CollectedDialogFileSet, 'kind' | 'fileCount'> | undefined
): ThumbnailPickOption[] {
  const { pickCard } = COLLECTED_FILES_IMPORT_WORDING;
  return candidates.map((c) =>
    c.source === 'extension'
      ? { ...c, title: pickCard.extension.title, caption: pickCard.extension.caption }
      : {
          ...c,
          title: pickCard.filesTitle,
          caption: files ? collectedFilesPickCardCaption(files) : ''
        }
  );
}

/** サムネイルの2候補（拡張 / 作品ファイルの1枚目）と既定を決める */
export function buildThumbnailCandidates({
  extensionThumbnailUrl,
  filesPreviewUrl
}: {
  extensionThumbnailUrl: string | null | undefined;
  /** images の束の 1 枚目（`imagesPreviewUrlOf`）。無ければ null */
  filesPreviewUrl: string | null | undefined;
}): CollectedThumbnailCandidates {
  const candidates: CollectedThumbnailCandidate[] = [];
  if (extensionThumbnailUrl) candidates.push({ source: 'extension', url: extensionThumbnailUrl });
  if (filesPreviewUrl) candidates.push({ source: 'files', url: filesPreviewUrl });
  // 先頭が拡張優先の並びなので、既定はその先頭をそのまま使う（ユーザー要望: 無ければ1枚目）
  return { candidates, defaultSource: candidates[0]?.source ?? null };
}

/**
 * source が 'files' のときだけ、確定パッチのサムネイルを作品ファイルの1枚目へ差し替える。
 * previewUrl が無ければ何もしない（選べないはずの選択なので黙って無視する）
 */
export function applyThumbnailChoice(
  patch: MetadataPatch,
  source: ThumbnailSource,
  previewUrl: string | null | undefined
): MetadataPatch {
  if (source !== 'files' || !previewUrl) return patch;
  return { ...patch, thumbnailUrl: previewUrl };
}

export type ToSlotCollectedFilesFailureReason = 'notFound' | 'setMismatch' | 'imported' | 'missing';

export type ToSlotCollectedFilesResult =
  | { ok: true; value: CollectedSlotFiles }
  | { ok: false; reason: ToSlotCollectedFilesFailureReason };

export interface ToSlotCollectedFilesInput {
  collectedId: number;
  setId: number;
  platformName: string;
  externalId: string;
}

export interface ToSlotCollectedFilesByKindInput extends ToSlotCollectedFilesInput {
  kind: CollectedFileKind;
}

/**
 * 詳細の `groups` から kind で束を引いて `FileSlot.collectedFiles` の値を作る（束が kind ごとに複数ある版）。
 * 理由は kind ごとに返す。
 */
export function toSlotCollectedFilesByKind(
  detail: Pick<CollectedFilesDetail, 'groups'>,
  collected: ToSlotCollectedFilesByKindInput
): ToSlotCollectedFilesResult {
  const group: CollectedFileSetGroupDetail | undefined = detail.groups.find(
    (g) => g.kind === collected.kind
  );
  const complete = group?.complete;
  if (!complete) return { ok: false, reason: 'notFound' };
  if (complete.setId !== collected.setId) return { ok: false, reason: 'setMismatch' };
  if (complete.imported !== null) return { ok: false, reason: 'imported' };
  if (complete.missing.length > 0) return { ok: false, reason: 'missing' };
  const names = complete.files.map((f) => f.name);
  const previewIndex = complete.kind === 'images' ? previewIndexOf(names) : undefined;
  return {
    ok: true,
    value: {
      ...(previewIndex !== undefined
        ? {
            previewIndex,
            formatLabel: previewIndex === null ? firstRenderedFormatLabel(names) : null
          }
        : {}),
      collectedId: collected.collectedId,
      setId: complete.setId,
      kind: complete.kind,
      fileCount: complete.fileCount,
      totalBytes: complete.totalBytes,
      exts: dedupExtensions(names),
      platformName: collected.platformName,
      externalId: collected.externalId
    }
  };
}
