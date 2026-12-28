// 取り込みダイアログ確定後の「作品ファイル（束）→ サムネイル」の段。
// 配線フック（useCollectedImportWiring）から切り出した、I/O を引数で受ける async 関数。

import type {
  CollectedDialogContext,
  CollectedFilesImportRequest,
  FilesImportPlan,
  CollectedImportExtras
} from '../../utils/collected/collectedTypes';
import {
  applyThumbnailChoice,
  imagesPreviewUrlOf
} from '../../utils/collected/collectedFilesImport';
import type { MetadataPatch } from '../../utils/fileMetadata/applyMetadataImport';
import { fetchCollectedThumbnailFile } from './fetchCollectedThumbnailFile';

const EMPTY_PLAN: FilesImportPlan = { main: null, variants: [] };

export interface ApplyCollectedFilesAndThumbnailArgs {
  patch: MetadataPatch;
  context: CollectedDialogContext;
  extras?: Pick<CollectedImportExtras, 'importPlan' | 'thumbnailSource'>;
  /** 作品ファイル（束）を載せる口。戻り値は失敗時の日本語メッセージ（成功は null） */
  onImportFiles?: (request: CollectedFilesImportRequest) => Promise<string | null>;
  /** サムネイル欄へ入れる口。無ければサムネイルは取り込まない */
  setThumbnailFromFile?: (file: File, preview: string) => void;
  fetchThumbnail?: (url: string) => Promise<File | null>;
  createPreviewUrl?: (file: File) => string;
}

/**
 * 作品ファイルを**先に**載せ、そのあとサムネイルを入れる（載せ直しで入れたサムネイルが消えないように）。
 * 失敗は例外にせず、日本語の問題メッセージの配列で返す
 */
export async function applyCollectedFilesAndThumbnail({
  patch,
  context,
  extras,
  onImportFiles,
  setThumbnailFromFile,
  fetchThumbnail = fetchCollectedThumbnailFile,
  createPreviewUrl = (file) => URL.createObjectURL(file)
}: ApplyCollectedFilesAndThumbnailArgs): Promise<string[]> {
  const problems: string[] = [];
  // 何も選ばない確定でも、束の一覧があるときは空の計画で呼ぶ（前回載せたこの採録の束を外すため）。
  // 詳細は取りに行かない（呼び出し側が空の計画を見て、スロットから外すだけにする）
  const plan = extras?.importPlan ?? (context.fileSets?.length ? EMPTY_PLAN : undefined);
  if (plan && onImportFiles) {
    const problem = await onImportFiles({
      collectedId: context.collectedId,
      platformName: context.platformName,
      externalId: context.externalId,
      plan,
      sets: context.fileSets ?? []
    });
    if (problem) problems.push(problem);
  }

  // サムネイルに作品ファイルの1枚目を選んでいれば、配信 URL を差し替えてから同じ経路に流す
  const thumbnailPatch =
    extras?.thumbnailSource === 'files'
      ? applyThumbnailChoice(patch, 'files', imagesPreviewUrlOf(context.fileSets))
      : patch;
  if (thumbnailPatch.thumbnailUrl && setThumbnailFromFile) {
    const file = await fetchThumbnail(thumbnailPatch.thumbnailUrl);
    if (file) setThumbnailFromFile(file, createPreviewUrl(file));
    else problems.push('採録のサムネイルを取得できませんでした');
  }
  return problems;
}
