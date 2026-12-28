import { useState } from 'react';
import {
  addAliasChip,
  commitPendingAlias,
  isSameAliases,
  isValidPendingAlias,
  normalizeAliasChip,
  removeAliasChip
} from '@/utils/aliasChips';

export interface AliasChipsApi {
  aliases: string[];
  /** 入力欄に残っている文字列（Enter 前） */
  pending: string;
  setPending: (value: string) => void;
  /** 入力欄の文字列をチップへ確定させる（Enter） */
  addPending: () => void;
  removeAlias: (alias: string) => void;
  /** 別名しか触っていなくても保存できるようにするための dirty（ダイアログの hasChanges へ合流） */
  isDirty: boolean;
  /** 解釈できない入力が残っているあいだは保存を止める（ダイアログの isValid へ合流） */
  isValid: boolean;
  /**
   * 保存 body へ合流させる別名。**未変更なら undefined**。
   * `aliases` を省略するとサーバーは既存の別名に触らない。
   */
  submitAliases: string[] | undefined;
  /** 送信成功後に初期状態へ戻す */
  resetAfterSubmit: () => void;
}

/**
 * タグ編集ダイアログの別名パネル用の状態。
 * 初期値はマウント時に確定する（編集ダイアログは対象ごとに key で作り直される前提）。
 */
export function useAliasChips(initial?: string[]): AliasChipsApi {
  const [initialAliases] = useState(() => initial ?? []);
  const [aliases, setAliases] = useState<string[]>(initialAliases);
  const [pending, setPending] = useState('');

  // Enter を押し忘れたまま保存されても入力が消えないよう、送信内容は入力欄まで含めて決める
  const committed = commitPendingAlias(aliases, pending);
  const isDirty = !isSameAliases(committed, initialAliases);

  return {
    aliases,
    pending,
    setPending,
    addPending: () => {
      // 空入力は消さずに残す（既に登録済みの重複なら消して構わない）
      if (normalizeAliasChip(pending) === null) return;
      setAliases(addAliasChip(aliases, pending));
      setPending('');
    },
    removeAlias: (alias: string) => setAliases(removeAliasChip(aliases, alias)),
    isDirty,
    isValid: isValidPendingAlias(pending),
    submitAliases: isDirty ? committed : undefined,
    resetAfterSubmit: () => {
      setAliases(initialAliases);
      setPending('');
    }
  };
}
