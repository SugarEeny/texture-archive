import { useState } from 'react';
import type { FolderImportItemDto, FolderImportTargetDto } from '../../types/folderImport';
import {
  arrangementProblem,
  initialArrangement,
  toArrangementMembers,
  withLabel,
  withRole,
  type ArrangementRole,
  type ArrangementRow
} from '../../utils/folderImport/arrangementDraft';
import { isEditableItem } from '../../utils/folderImport/importItemView';
import { isDecidedWork, workKeyOf } from '../../utils/folderImport/workView';
import { afterModalRewind } from '../../utils/modalHistoryStack';
import type { useMatchActions } from './useMatchActions';
import { useMatchKeys } from './useMatchKeys';

interface Options {
  items: readonly FolderImportItemDto[];
  /** 閉じた後に、一覧の選択を移す */
  moveTo: (item: FolderImportItemDto) => void;
  actions: Pick<ReturnType<typeof useMatchActions>, 'decide' | 'arrange'>;
  isBusy: boolean;
  keysEnabled: boolean;
}

interface Edit {
  rows: ArrangementRow[];
  target: FolderImportTargetDto | null;
}

const canArrange = (item: FolderImportItemDto) => item.work.length > 0 && isEditableItem(item);

/** 直しかけの持ち主。読み直して構成が変わっていたら、前の直しかけは使わない */
const editKeyOf = ({ work }: FolderImportItemDto) =>
  work.map(({ id, role, variantLabel }) => `${id}:${role}:${variantLabel ?? ''}`).join('|');

/**
 * 責務: 「構成を直す」ダイアログの状態。開いている作品・直しかけの構成と相手・確定して次の作品へ進むこと
 * 利用元: useMatchDecisions（表示は ArrangementDialog）
 * 依存: useMatchActions（保存）・useMatchKeys・modalHistoryStack
 * 注意: 一覧の選択は、閉じて履歴が巻き戻った後にまとめて移す。SP の選択は ?id に載っているので、
 *       開いている間に書き換えると、閉じたときに前の作品へ戻ってしまう。
 *       直しかけは作品ごとに持ち、前後の作品を見て戻っても残る。閉じたら捨てる。
 */
export function useArrangementDialog({ items, moveTo, actions, isBusy, keysEnabled }: Options) {
  const [openKey, setOpenKey] = useState<number | null>(null);
  const [edits, setEdits] = useState<ReadonlyMap<string, Edit>>(new Map());

  const index = openKey === null ? -1 : items.findIndex((item) => workKeyOf(item) === openKey);
  const item = index >= 0 && canArrange(items[index]) ? items[index] : null;
  const edit = item === null ? undefined : edits.get(editKeyOf(item));
  const rows = edit?.rows ?? (item === null ? [] : initialArrangement(item.work));
  const target = edit?.target ?? null;
  const problem = arrangementProblem(rows);

  const change = (next: Partial<Edit>) => {
    if (item === null) return;
    setEdits((prev) => new Map(prev).set(editKeyOf(item), { rows, target, ...next }));
  };
  /** 構成のある作品だけをたどる。1 件だけの作品は、ここでは直すものが無い */
  const neighbor = (delta: 1 | -1) => {
    for (let i = index + delta; i >= 0 && i < items.length; i += delta) {
      if (canArrange(items[i])) return items[i];
    }
    return null;
  };
  const move = (delta: 1 | -1) => {
    const next = neighbor(delta);
    if (next !== null) setOpenKey(workKeyOf(next));
  };
  const open = (next: FolderImportItemDto) => {
    if (canArrange(next)) setOpenKey(workKeyOf(next));
  };
  const close = () => {
    setOpenKey(null);
    setEdits(new Map());
    if (item !== null) afterModalRewind(() => moveTo(item));
  };
  /** 保存を待つ間に閉じたり移ったりしていたら、何もしない */
  const moveOrClose = () => {
    const next = neighbor(1);
    if (next === null) return close();
    setOpenKey((current) => (current === openKey ? workKeyOf(next) : current));
  };
  const confirm = async () => {
    if (item === null || isBusy || problem !== null) return;
    if (edit !== undefined || !isDecidedWork(item)) {
      const input = {
        members: toArrangementMembers(rows),
        ...(target === null
          ? {}
          : { target: { contentId: target.contentId, collectedId: target.collectedId } })
      };
      if ((await actions.arrange(item, input)) === null) return;
    }
    moveOrClose();
  };
  const skip = async () => {
    if (item === null || isBusy) return;
    const isSkipped = item.decision === 'skip';
    if ((await actions.decide(item, isSkipped ? 'none' : 'skip')) && !isSkipped) moveOrClose();
  };

  const handlers = { onConfirm: () => void confirm(), onSkip: () => void skip() };
  useMatchKeys(keysEnabled && item !== null, { ...handlers, onMove: move }, { inDialog: true });

  return {
    item,
    index,
    rows,
    target,
    problem,
    isChanged: edit !== undefined,
    open,
    close,
    setRole: (id: number, role: ArrangementRole) => {
      if (item !== null) change({ rows: withRole(rows, item.work, id, role) });
    },
    setLabel: (id: number, label: string) => change({ rows: withLabel(rows, id, label) }),
    pickTarget: (next: FolderImportTargetDto) => change({ target: next }),
    ...handlers
  };
}
