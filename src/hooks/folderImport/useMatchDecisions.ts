import type { FolderImportItemDto } from '../../types/folderImport';
import {
  initialArrangement,
  toArrangementMembers
} from '../../utils/folderImport/arrangementDraft';
import {
  canRegisterAsNew,
  importTargetKey,
  isEditableItem
} from '../../utils/folderImport/importItemView';
import { isDecidedWork, workKeyOf } from '../../utils/folderImport/workView';
import { useArrangementDialog } from './useArrangementDialog';
import type { useMatchActions } from './useMatchActions';
import { useMatchKeys } from './useMatchKeys';
import { useTargetChoice } from './useTargetChoice';

interface Options {
  items: readonly FolderImportItemDto[];
  /** 選んでいる行（workKeyOf の値） */
  selectedKey: number | null;
  /** 続けて決めるために、前後の件へ移る */
  moveTo: (item: FolderImportItemDto) => void;
  actions: Pick<ReturnType<typeof useMatchActions>, 'choose' | 'decide' | 'arrange'>;
  isBusy: boolean;
  keysEnabled: boolean;
  onRegisterNew: (item: FolderImportItemDto) => void;
}

/**
 * 責務: 選んでいる 1 件の決定（確定・飛ばす・新規登録）と、決めた後に次の件へ進むこと。キー操作も受ける
 * 利用元: MatchStep
 * 依存: useTargetChoice・useArrangementDialog・useMatchKeys（保存は useMatchActions に任せる）
 * 注意: 保存できなかったときは次へ進まない。もう決まっている件の確定は、保存せずに次へ進む。
 */
export function useMatchDecisions({
  items,
  selectedKey,
  moveTo,
  actions,
  isBusy,
  keysEnabled,
  onRegisterNew
}: Options) {
  const index = items.findIndex((item) => workKeyOf(item) === selectedKey);
  const item = index < 0 ? null : items[index];
  const { choices, chosen, choose, addFound } = useTargetChoice(item);

  const arrangement = useArrangementDialog({ items, moveTo, actions, isBusy, keysEnabled });

  const move = (delta: 1 | -1) => {
    const next = items[index + delta];
    if (next) moveTo(next);
  };
  /** まとめた作品は、見ている構成のまま確定する */
  const confirmWork = async (lead: FolderImportItemDto) => {
    if (isBusy || !isEditableItem(lead)) return;
    const members = toArrangementMembers(initialArrangement(lead.work));
    if (isDecidedWork(lead) || (await actions.arrange(lead, { members }))) move(1);
  };
  const confirm = async () => {
    if (item !== null && item.work.length > 0) return confirmWork(item);
    if (item === null || chosen === null || isBusy || !isEditableItem(item)) return;
    const isSame =
      item.decision === 'target' &&
      item.target !== null &&
      importTargetKey(item.target) === importTargetKey(chosen);
    if (isSame || (await actions.choose(item, chosen))) move(1);
  };
  const skip = async () => {
    if (item === null || isBusy || !isEditableItem(item)) return;
    const isSkipped = item.decision === 'skip';
    if ((await actions.decide(item, isSkipped ? 'none' : 'skip')) && !isSkipped) move(1);
  };
  const chooseAt = (at: number) => {
    if (item !== null && item.work.length > 0) return;
    const choice = choices[at];
    if (choice && !isBusy) choose(importTargetKey(choice));
  };
  const handlers = {
    onConfirm: () => void confirm(),
    onSkip: () => void skip(),
    onEdit: () => {
      if (item !== null) arrangement.open(item);
    },
    onRegisterNew: () => {
      if (item !== null && !isBusy && canRegisterAsNew(item)) onRegisterNew(item);
    }
  };
  useMatchKeys(keysEnabled, { ...handlers, onMove: move, onChoose: chooseAt });

  return { index, item, choices, chosen, choose, addFound, handlers, arrangement };
}
