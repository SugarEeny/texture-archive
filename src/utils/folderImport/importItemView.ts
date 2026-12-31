import type {
  FolderImportFilterKind,
  FolderImportItemDto,
  FolderImportTargetDto
} from '../../types/folderImport';
import { formatSize } from '../fileUtils';

export const IMPORT_KIND_LABELS: Record<FolderImportFilterKind, string> = {
  all: 'すべて',
  id: 'ID が一致',
  title: '題名が一致',
  similar: '似ている',
  waiting: '採録待ち',
  none: '候補なし',
  registered: '取り込み済み',
  blocked: '取り込めない'
};

type Item = FolderImportItemDto;

/** 決定を変えられるか。実行待ち・取り込み済みと、作品を作った後で失敗した件は変えられない（サーバーと同じ条件） */
export function isEditableItem({ state, contentId, matchKind }: Item): boolean {
  if (matchKind === 'blocked' || matchKind === 'registered') return false;
  return state === 'idle' || (state === 'failed' && contentId === null);
}

/** 決定を変えられない理由。変えられるときは null */
export function lockedReason(item: Item): string | null {
  if (isEditableItem(item)) return null;
  if (item.matchKind === 'blocked') return item.reviewReason ?? '取り込めません';
  if (item.state === 'failed') {
    return `${item.errorMessage ?? '取り込みに失敗しました'}（作品は作成済みです。取り込みの画面の再試行で続きから行います）`;
  }
  if (item.state === 'done') return 'この件は取り込み済みです';
  if (item.matchKind === 'registered') return 'この作品には、すでにファイルがあります';
  return '取り込みの順番を待っています';
}

/** 取り込みの対象になっているか */
export const isTargetedItem = ({ decision }: Item): boolean =>
  decision === 'target' || decision === 'new';

/**
 * チェックを押したときの動き。
 * - `target` / `none`: その場で対象に入れる / 外す
 * - `pick`: 相手が無いので、「新規登録へ回す」ために選ぶだけ（持ち主を決めてから対象に入る）
 * - null: 選べない（チェックを出さない）
 */
export function toggleActionOf(item: Item): 'target' | 'none' | 'pick' | null {
  if (!isEditableItem(item)) return null;
  if (isTargetedItem(item)) return 'none';
  if (item.target !== null) return 'target';
  return item.matchKind === 'id' ? null : 'pick';
}

export type ImportBadgeTone = 'normal' | 'warning' | 'waiting' | 'error';

/** 人が選べる相手。決めた相手・照合の候補・検索で足したもの、の順で重複を除く */
export function importTargetChoices(
  { target, candidates }: Pick<Item, 'target' | 'candidates'>,
  found: readonly FolderImportTargetDto[] = []
): FolderImportTargetDto[] {
  const all = [...(target === null ? [] : [target]), ...candidates, ...found];
  return [...new Map(all.map((choice) => [importTargetKey(choice), choice])).values()];
}

export const importTargetKey = ({
  contentId,
  collectedId
}: Pick<FolderImportTargetDto, 'contentId' | 'collectedId'>): string =>
  `${contentId ?? ''}:${collectedId ?? ''}`;

/** 新規の作品にできるか。ID が一致したものは採録か作品が既にあるので、二重に作らせない */
export const canRegisterAsNew = (item: Item): boolean =>
  isEditableItem(item) && item.matchKind !== 'id';

/** 行の右端の札 */
export function importItemBadge(item: Item): { label: string; tone: ImportBadgeTone } {
  const { state, matchKind, decision, reviewReason, waitingHint } = item;
  if (state === 'done') return { label: IMPORT_KIND_LABELS.registered, tone: 'normal' };
  if (state === 'queued' || state === 'running') return { label: '取り込み待ち', tone: 'normal' };
  if (state === 'failed') return { label: '失敗', tone: 'error' };
  if (decision === 'skip') return { label: '飛ばす', tone: 'normal' };
  const label = IMPORT_KIND_LABELS[matchKind];
  if (isTargetedItem(item) || matchKind === 'registered' || matchKind === 'blocked') {
    return { label, tone: 'normal' };
  }
  if (matchKind === 'waiting' && waitingHint === null) return { label, tone: 'waiting' };
  if (matchKind === 'similar' || matchKind === 'waiting' || reviewReason !== null) {
    return { label: `${label}・要確認`, tone: 'warning' };
  }
  return { label, tone: 'normal' };
}

/** 行の右側（取り込む先）の 2 行と絵 */
export function importItemDestination(item: Item): {
  title: string;
  detail: string | null;
  thumbnailUrl: string | null;
  /** 相手が決まっていない・無い */
  isEmpty: boolean;
} {
  const { matchKind, decision, target, candidates, externalId } = item;
  const empty = (title: string, detail: string | null = null) => ({
    title,
    detail,
    thumbnailUrl: null,
    isEmpty: true
  });
  if (item.state === 'failed') return empty(item.errorMessage ?? '取り込みに失敗しました');
  if (matchKind === 'blocked') return empty(item.reviewReason ?? '取り込めません');
  if (decision === 'new') {
    return { ...empty('新規の作品として登録', item.newTitle ?? item.parsedTitle), isEmpty: false };
  }
  const shown = target ?? candidates[0];
  if (shown !== undefined) {
    const others = target === null ? candidates.length - 1 : 0;
    const detail = [shown.ownerName, others > 0 ? `ほか ${others} 候補` : null]
      .filter((part) => part !== null)
      .join(' ');
    return {
      title: shown.title ?? '削除された作品',
      detail: detail === '' ? null : detail,
      thumbnailUrl: shown.thumbnailUrl,
      isEmpty: false
    };
  }
  if (matchKind === 'waiting') {
    return empty(item.waitingHint?.message ?? '採録がまだありません', `ID ${externalId ?? ''}`);
  }
  return empty('一致する作品がありません');
}

/** 「購入/星見ストア/ ・ 24 ファイル ・ 186 MB」。名前（題）に出ている部分は、場所の側では省く */
export function importItemSummary({ sourcePath, name, fileCount, totalBytes }: Item): string {
  const full = sourcePath.normalize('NFC');
  const slash = full.lastIndexOf('/') + 1;
  // ID でまとめたものは、名前が ID で、sourcePath はファイルのあるフォルダ
  const parent = full.slice(slash) === name || full === '' ? full.slice(0, slash) : `${full}/`;
  return `${parent === '' ? '' : `${parent} ・ `}${importFilesLabel(fileCount, totalBytes)}`;
}

export function importFilesLabel(fileCount: number, totalBytes: number): string {
  return `${fileCount.toLocaleString()} ファイル ・ ${formatSize(totalBytes)}`;
}

/** 一覧の行の DOM の id（aria-activedescendant 用） */
export const matchRowId = (itemId: number): string => `folder-import-row-${itemId}`;
