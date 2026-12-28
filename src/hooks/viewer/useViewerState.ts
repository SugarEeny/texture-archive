/**
 * ViewerState の useReducer ラッパー。ページ番号・レイアウト・方向・フルスクリーンを集約管理する。
 *
 * 利用元: useViewerOrchestrator
 * 依存: pageGrouping (findGroupByPage / groupHead)
 *
 * 注意:
 *   - NEXT/PREV はグループ境界を越えてページ移動する（pageGroups が空の場合は no-op）
 *   - renderCountRef で無駄な再レンダリングを検知可能
 */
import { useReducer, useRef } from 'react';
import type {
  ViewerSurfaceSettings,
  ViewerDirection,
  ViewerLayout,
  ViewerPageMode
} from '../../types/viewer';
import type { PageGroup } from './pageGrouping';
import { findGroupByPage, groupHead } from './pageGrouping';

export type ViewerState = {
  pageNumber: number;
  totalPages: number;
  direction: ViewerDirection;
  layout: ViewerLayout;
  pageMode: ViewerPageMode;
  isFullscreen: boolean;
  /** ページ遷移でスクロールコンテナをリセットする位置。PREV 遷移時は 'bottom'、NEXT/GOTO は 'top' */
  enterEdge: 'top' | 'bottom';
};

export type ViewerAction =
  | { type: 'NEXT' }
  | { type: 'PREV' }
  | { type: 'GOTO'; page: number }
  | { type: 'SET_LAYOUT'; layout: ViewerLayout }
  | { type: 'SET_DIRECTION'; direction: ViewerDirection }
  | { type: 'SET_PAGE_MODE'; pageMode: ViewerPageMode }
  | { type: 'TOGGLE_FULLSCREEN' }
  | { type: 'SET_FULLSCREEN'; value: boolean };

function reducer(state: ViewerState, action: ViewerAction, groups: PageGroup[]): ViewerState {
  switch (action.type) {
    case 'NEXT': {
      const { index } = findGroupByPage(groups, state.pageNumber);
      const next = groups[Math.min(index + 1, groups.length - 1)];
      return { ...state, pageNumber: groupHead(next), enterEdge: 'top' };
    }
    case 'PREV': {
      const { index } = findGroupByPage(groups, state.pageNumber);
      const prev = groups[Math.max(index - 1, 0)];
      return { ...state, pageNumber: groupHead(prev), enterEdge: 'bottom' };
    }
    case 'GOTO': {
      const clamped = Math.min(Math.max(action.page, 1), state.totalPages);
      const { group } = findGroupByPage(groups, clamped);
      return { ...state, pageNumber: groupHead(group), enterEdge: 'top' };
    }
    case 'SET_LAYOUT':
      return { ...state, layout: action.layout };
    case 'SET_DIRECTION':
      return { ...state, direction: action.direction };
    case 'SET_PAGE_MODE':
      return { ...state, pageMode: action.pageMode };
    case 'TOGGLE_FULLSCREEN':
      return { ...state, isFullscreen: !state.isFullscreen };
    case 'SET_FULLSCREEN':
      return { ...state, isFullscreen: action.value };
    default:
      return state;
  }
}

export function useViewerState(
  initialPage: number,
  totalPages: number,
  settings: ViewerSurfaceSettings,
  groups: PageGroup[]
) {
  const groupsRef = useRef(groups);
  groupsRef.current = groups;

  const [state, dispatch] = useReducer(
    (s: ViewerState, a: ViewerAction) => reducer(s, a, groupsRef.current),
    null,
    () => {
      const { group } = findGroupByPage(groups, initialPage);
      return {
        pageNumber: groupHead(group),
        totalPages,
        direction: settings.direction,
        layout: settings.layout,
        pageMode: settings.pageMode,
        isFullscreen: false,
        enterEdge: 'top' as const
      };
    }
  );
  return { state, dispatch };
}
