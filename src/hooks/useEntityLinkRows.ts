import { useState } from 'react';
import { isSameLinks, isValidLinkRows, toLinkInputs, toLinkRows } from '@/utils/entityLinkRows';
import type { LinkRow } from '@/utils/entityLinkRows';
import type { EntityLink, EntityLinkInput } from '@/services/api';

export interface EntityLinkRowsApi {
  rows: LinkRow[];
  setRows: (rows: LinkRow[]) => void;
  /** フィールドが未変更でも保存できるようにするための dirty（`extraDirty` へ） */
  isDirty: boolean;
  /** 不正な URL があるあいだは保存を止める（`extraValid` へ） */
  isValid: boolean;
  /**
   * 保存 body へ合流させるリンク。**未変更なら undefined**。
   * `links` を省略するとサーバーは既存リンクに触らないので、
   * 無関係な保存のたびに全置換して id を振り直すのを避けられる。
   */
  submitLinks: EntityLinkInput[] | undefined;
  /** 送信成功後に初期状態へ戻す（EntityFormDialog はフィールドしか reset しない） */
  resetAfterSubmit: () => void;
}

/**
 * マスタ編集ダイアログのリンクパネル用の状態。
 * 初期値はマウント時に確定する（編集ダイアログは対象ごとに key で作り直される前提）。
 */
export function useEntityLinkRows(links?: EntityLink[]): EntityLinkRowsApi {
  const [initialRows] = useState(() => toLinkRows(links ?? []));
  const [rows, setRows] = useState<LinkRow[]>(initialRows);

  const isDirty = !isSameLinks(rows, initialRows);

  return {
    rows,
    setRows,
    isDirty,
    isValid: isValidLinkRows(rows),
    submitLinks: isDirty ? toLinkInputs(rows) : undefined,
    resetAfterSubmit: () => setRows(initialRows)
  };
}
