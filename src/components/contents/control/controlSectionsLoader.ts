import type { ComponentType } from 'react';

/**
 * 統合ドロワーの中身を必要になるまで読み込まない。フィルタ・ソート・表示設定の
 * フォーム一式は重く、一覧を開いただけの人には不要なので entry チャンクから外す。
 * ボタンの hover / pointerdown で先読みしておき、実際に開いたときには揃っている状態にする。
 */
let promise: Promise<ComponentType> | null = null;

export function loadControlSections(): Promise<ComponentType> {
  if (!promise) {
    promise = import('./ControlSections').then((m) => m.ControlSections as ComponentType);
  }
  return promise;
}

export function prefetchControlSections(): void {
  void loadControlSections();
}
