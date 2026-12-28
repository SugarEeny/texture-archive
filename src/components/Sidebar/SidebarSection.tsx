import type { ReactNode } from 'react';
import { NavAccordion } from '../common/NavAccordion';
import { SIDEBAR_SECTIONS, type SidebarSectionId } from './sidebarSections';

interface Props {
  id: SidebarSectionId;
  open: boolean;
  /** 中に現在地の行があるか。畳んでいる間だけルート行が現在地を肩代わりする */
  activeInside?: boolean;
  /** 畳んでいる間だけルート行に出す未処理の点 */
  indicator?: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** サイドバーのアコーディオンルート。開閉と見た目は `NavAccordion` が持つ */
export function SidebarSection({ id, open, activeInside, indicator, onToggle, children }: Props) {
  const { label, icon } = SIDEBAR_SECTIONS[id];
  return (
    <NavAccordion
      panelId={`sidebar-section-${id}`}
      icon={icon}
      label={label}
      open={open}
      // 開いている間は子の行が現在地を示すので、ルートまで光ると現在地が2つに見える
      highlighted={!open && !!activeInside}
      indicator={!open && !!indicator}
      onToggle={onToggle}
    >
      {children}
    </NavAccordion>
  );
}
