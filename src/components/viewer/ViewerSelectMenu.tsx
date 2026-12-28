import { useState, type ReactNode } from 'react';
import { ViewerAnchoredMenu } from './ViewerAnchoredMenu';

interface Props {
  /** メニューを開くトリガー要素（ボタンなど） */
  trigger: ReactNode;
  /** メニュー項目群 */
  children: ReactNode;
  /**
   * 開く向き。既定 'up'（下部コントロールから上へ）。
   * トップバーから開く場合は 'down' を渡す
   */
  placement?: 'up' | 'down';
  /**
   * false にすると項目クリックでメニューを閉じない。
   * チェックを続けて付け外しするメニュー（マイリスト）用。既定 true
   */
  closeOnSelect?: boolean;
}

/**
 * 自前で開閉を持つ軽量セレクトメニュー（ズーム切替・速度・マイリスト等）。
 * 面と配置は ViewerAnchoredMenu が持つ。開閉を呼び出し側の状態で決めたい時は
 * ViewerAnchoredMenu を直接使う。
 */
export function ViewerSelectMenu({
  trigger,
  children,
  placement = 'up',
  closeOnSelect = true
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <ViewerAnchoredMenu
      open={open}
      onDismiss={() => setOpen(false)}
      placement={placement}
      // トリガーラッパ: 子要素のクリックをバブルで受けて開閉
      trigger={<div onClick={() => setOpen((v) => !v)}>{trigger}</div>}
    >
      {/* 既定では項目クリックのバブルアップを受けて閉じる */}
      <div onClick={closeOnSelect ? () => setOpen(false) : undefined}>{children}</div>
    </ViewerAnchoredMenu>
  );
}
