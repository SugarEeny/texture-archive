import { useState } from 'react';
import {
  addDomainChip,
  commitPendingDomain,
  isSameDomains,
  isValidPendingDomain,
  normalizeDomainChip,
  removeDomainChip,
  widenDomains,
  widerDomains
} from '@/utils/platformDomains';

export interface PlatformDomainsApi {
  domains: string[];
  /** 入力欄に残っている文字列（Enter 前） */
  pending: string;
  setPending: (value: string) => void;
  /** 入力欄の文字列をチップへ確定させる（Enter） */
  addPending: () => void;
  removeDomain: (domain: string) => void;
  /** 登録を広げる案（`creator.example.net` に対する `example.net`） */
  widerDomains: string[];
  /** 案を採り、含まれる登録と置き換える */
  widenTo: (domain: string) => void;
  /** フィールドが未変更でも保存できるようにするための dirty（`extraDirty` へ） */
  isDirty: boolean;
  /** 解釈できない入力が残っているあいだは保存を止める（`extraValid` へ） */
  isValid: boolean;
  /**
   * 保存 body へ合流させるドメイン。**未変更なら undefined**。
   * `domains` を省略するとサーバーは既存ドメインに触らない。
   */
  submitDomains: string[] | undefined;
  /** 送信成功後に初期状態へ戻す（EntityFormDialog はフィールドしか reset しない） */
  resetAfterSubmit: () => void;
}

/**
 * プラットフォーム編集ダイアログのドメインパネル用の状態。
 * 初期値はマウント時に確定する（編集ダイアログは対象ごとに key で作り直される前提）。
 */
export function usePlatformDomains(initial?: string[]): PlatformDomainsApi {
  const [initialDomains] = useState(() => initial ?? []);
  const [domains, setDomains] = useState<string[]>(initialDomains);
  const [pending, setPending] = useState('');

  // Enter を押し忘れたまま保存されても入力が消えないよう、送信内容は入力欄まで含めて決める
  const committed = commitPendingDomain(domains, pending);
  const isDirty = !isSameDomains(committed, initialDomains);

  return {
    domains,
    pending,
    setPending,
    addPending: () => {
      // 解釈できない入力は消さずに残して直させる（既に登録済みの重複なら消して構わない）
      if (normalizeDomainChip(pending) === null) return;
      setDomains(addDomainChip(domains, pending));
      setPending('');
    },
    removeDomain: (domain: string) => setDomains(removeDomainChip(domains, domain)),
    widerDomains: widerDomains(domains),
    widenTo: (domain: string) => setDomains(widenDomains(domains, domain)),
    isDirty,
    isValid: isValidPendingDomain(pending),
    submitDomains: isDirty ? committed : undefined,
    resetAfterSubmit: () => {
      setDomains(initialDomains);
      setPending('');
    }
  };
}
