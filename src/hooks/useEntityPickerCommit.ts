/**
 * 責務: エンティティ選択モーダルの「確定」まわり（single / multiple の分岐・役割の同送・
 *       作成直後の扱い・候補0件のときの導線）を1箇所に集める。
 * 利用元: EntityPickerModal（本体は組み立てと描画に専念させる）
 * 依存: useEntityPicker の戻り値（状態の正はあちら側。ここは状態を持たない）
 *
 * 状態を持たないのは意図的で、モーダルを閉じたときのリセットは EntityPickerModal 側の
 * effect が picker に対して行う。ここで別の状態を抱えると2箇所でリセットが要る。
 */
import { useCallback } from 'react';
import type { EntitySuggestionItem } from '../services/api';
import type { UseEntityPickerReturn } from './useEntityPicker';
import type { EntityPickerModalProps } from '../components/entity-picker/EntityPickerModal';
import type { EntityPickerCreatedPerson } from '../components/entity-picker/EntityPickerCreateForm';

export interface UseEntityPickerCommitReturn {
  /** 判別ユニオンの枝ごとの prop。creator 以外では undefined になる */
  creatorTypes: readonly { id: string; name: string }[] | undefined;
  role: string | undefined;
  onRoleChange: ((role: string) => void) | undefined;
  /** series のみ。候補0件のとき「この名前を使う」を出すかの目印にも使う */
  onUseQueryAsNew: ((name: string) => void) | undefined;
  /** 'single' 相当。押した1件でそのまま確定して閉じる */
  isSingle: boolean;
  /** 前後の空白を落とした検索文字列。新規名として採用するときはこちらを渡す */
  trimmedQuery: string;
  /** 候補0件かつ検索文字列あり。「作成」「この名前を使う」を出す条件 */
  canAct: boolean;
  handleToggle: (id: number) => void;
  handleCommitAndClose: () => void;
  handleCommitAndContinue: () => void;
  handleClose: () => void;
  handleCreated: (person: EntityPickerCreatedPerson) => void;
  handleUseQueryAsNew: () => void;
}

/**
 * 作成直後の人物を候補アイテムの形へ寄せる。作品0件なので件数は空で始まる
 * （single は選択状態を経由しないため、useEntityPicker が内部で作る同じ形を受け取れない）
 */
function toSuggestionItem(person: EntityPickerCreatedPerson): EntitySuggestionItem {
  // 作成直後なので別名は無い
  return {
    ...person,
    iconPath: null,
    imageUrl: null,
    totalCount: 0,
    countsByContentType: {},
    aliases: []
  };
}

export function useEntityPickerCommit(
  props: EntityPickerModalProps,
  picker: UseEntityPickerReturn
): UseEntityPickerCommitReturn {
  const { kind, selectionMode = 'multiple', onCommit, onOpenChange } = props;
  // 判別ユニオンの枝ごとの prop はここで一度だけ narrow する（以降は undefined 判定で扱える）
  const creatorTypes = props.kind === 'series' ? undefined : props.creatorTypes;
  const role = props.kind === 'series' ? undefined : props.role;
  const onRoleChange = props.kind === 'series' ? undefined : props.onRoleChange;
  const onUseQueryAsNew = props.kind === 'series' ? props.onUseQueryAsNew : undefined;
  const isSingle = selectionMode === 'single';
  const { clearSelection, acceptCreated, items, selected, toggle, query } = picker;

  const commit = useCallback(
    (entities: EntitySuggestionItem[]) => {
      onCommit(entities, kind === 'creator' ? role : undefined);
      clearSelection();
    },
    [onCommit, kind, role, clearSelection]
  );

  const commitAndClose = useCallback(
    (entities: EntitySuggestionItem[]) => {
      commit(entities);
      onOpenChange(false);
    },
    [commit, onOpenChange]
  );

  // single は選択状態を持たない（＝リングもチェックも付かない）。押された id を候補から
  // 引き当てて、その1件だけで確定する。multiple はこれまで通り toggle をそのまま渡す
  const selectSingle = useCallback(
    (id: number) => {
      const picked = items.find((item) => item.person.id === id);
      if (picked !== undefined) commitAndClose([picked.person]);
    },
    [items, commitAndClose]
  );

  // 作成直後も同じ扱い。acceptCreated は両モードで呼ぶ（作った人を候補一覧へ載せる refresh が
  // 要る）が、single ではそれが入れた選択済みを commitAndClose の clearSelection が打ち消す
  const handleCreated = useCallback(
    (person: EntityPickerCreatedPerson) => {
      acceptCreated(person);
      if (isSingle) commitAndClose([toSuggestionItem(person)]);
    },
    [acceptCreated, isSingle, commitAndClose]
  );

  const trimmedQuery = query.trim();
  // 候補が1件でもあれば出さない（既存を探さずに同名を作らせないため）
  const canAct = items.length === 0 && trimmedQuery !== '';

  // series は「入力欄へ確定して閉じる」だけ。マスタへは作らない（保存時の find-or-create に任せる）
  const handleUseQueryAsNew = useCallback(() => {
    onUseQueryAsNew?.(trimmedQuery);
    onOpenChange(false);
  }, [onUseQueryAsNew, trimmedQuery, onOpenChange]);

  return {
    creatorTypes,
    role,
    onRoleChange,
    onUseQueryAsNew,
    isSingle,
    trimmedQuery,
    canAct,
    handleToggle: isSingle ? selectSingle : toggle,
    handleCommitAndClose: useCallback(() => commitAndClose(selected), [commitAndClose, selected]),
    handleCommitAndContinue: useCallback(() => commit(selected), [commit, selected]),
    handleClose: useCallback(() => onOpenChange(false), [onOpenChange]),
    handleCreated,
    handleUseQueryAsNew
  };
}
