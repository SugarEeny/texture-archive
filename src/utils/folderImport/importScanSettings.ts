import type {
  FolderImportRoute,
  FolderImportScanDto,
  FolderImportSettings,
  ImportUnitKind
} from '../../types/folderImport';

/** 走査の設定の入力途中。作品形式は選ぶまで null（既定で決めると、違う形式で数万件を走査してしまう） */
export type ImportScanDraft = Omit<FolderImportSettings, 'contentTypeId'> & {
  contentTypeId: string | null;
};

export const INITIAL_SCAN_DRAFT: ImportScanDraft = {
  rootPath: '',
  contentTypeId: null,
  route: 'purchase',
  platformId: null,
  unit: 'id',
  fallbackRatingId: null,
  compareMode: 'quick'
};

export const IMPORT_ROUTE_LABELS: Record<FolderImportRoute, string> = {
  purchase: '購入',
  subscription: '定期購読',
  social_media: 'SNS'
};

/** 「ファイルごと」は、同じフォルダの同じ ID だけをまとめる `id` を指す */
export const IMPORT_UNIT_OPTIONS: { value: ImportUnitKind; label: string; description: string }[] =
  [
    {
      value: 'id',
      label: 'ファイルごと',
      description: '1 つのファイルを 1 作品にする。同じ ID の連番（_p0、_p1 …）は 1 作品にまとめる'
    },
    {
      value: 'folder',
      label: 'フォルダごと',
      description: '1 つのフォルダを 1 作品にする'
    }
  ];

export const COMPARE_MODE_OPTIONS: {
  value: FolderImportSettings['compareMode'];
  label: string;
  description: string;
}[] = [
  {
    value: 'quick',
    label: 'かんたんに比べる',
    description: '大きさと、ファイルの先頭・末尾だけを比べる。大きなファイルも全部は読まない'
  },
  {
    value: 'full',
    label: '中身を全部比べる',
    description: 'ファイルを最後まで読んで比べる。同じファイルが多いと時間がかかる'
  }
];

/** 画面に出すパス（コンテナの中での場所） */
export function importPathLabel(relPath: string): string {
  return relPath === '' ? '/import' : `/import/${relPath.normalize('NFC')}`;
}

/** フォルダを選んだときの設定。前に走査したフォルダなら、そのときの設定に戻す */
export function draftForFolder(
  scans: readonly FolderImportScanDto[],
  rootPath: string,
  current: ImportScanDraft
): ImportScanDraft {
  const scan = scans.find((s) => s.rootPath === rootPath);
  if (!scan) return { ...current, rootPath };
  const { contentTypeId, route, platformId, fallbackRatingId, compareMode } = scan;
  // 何もまとめない 'file' は、前の版で走査したフォルダにだけ残っている
  const unit = scan.unit === 'file' ? 'id' : scan.unit;
  return { rootPath, contentTypeId, route, platformId, unit, fallbackRatingId, compareMode };
}

export function toScanSettings(draft: ImportScanDraft): FolderImportSettings | null {
  const { contentTypeId } = draft;
  return contentTypeId === null ? null : { ...draft, contentTypeId };
}

/** 走査ごとの進み具合。決まった件 = 対象にしたもの + 取り込み済み */
export function scanProgress(
  scan: Pick<FolderImportScanDto, 'itemCount' | 'selectedCount' | 'doneCount'>
): { percent: number; label: string } {
  const { itemCount, selectedCount, doneCount } = scan;
  const settled = selectedCount + doneCount;
  const percent = itemCount === 0 ? 0 : Math.floor((settled / itemCount) * 100);
  if (itemCount > 0 && doneCount === itemCount) return { percent, label: '取り込み済み' };
  return { percent, label: `確定 ${settled.toLocaleString()}` };
}
