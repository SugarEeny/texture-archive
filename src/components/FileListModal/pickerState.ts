import { buildPickerRows, initialContainerKey, localArchiveContentKey } from './buildPickerRows';
import type { PickerRow, PickerSource } from './pickerTypes';
import { isEntryContainerFile } from '../../utils/fileUtils';

/** SP は一覧とプレビューを切り替える。PC は常に両方見えるので pane を無視する */
export type PickerPane = 'list' | 'preview';

export interface PickerState {
  /** 今いる書庫の行 key。null は最上位 */
  containerKey: string | null;
  selectedKey: string | null;
  query: string;
  pane: PickerPane;
}

export type PickerAction =
  | { type: 'enter'; key: string }
  | { type: 'exit' }
  | { type: 'select'; key: string }
  | { type: 'query'; value: string }
  /** rows は今見えている行（絞り込み後）。pickable な行だけを渡り、書庫の行は飛ばす */
  | { type: 'move'; direction: 'up' | 'down'; rows: PickerRow[] }
  | { type: 'showList' }
  | { type: 'showPreview' };

const firstPickable = (rows: PickerRow[]) => rows.find((r) => r.pickable)?.key ?? null;

/**
 * 開いた時の状態。入る書庫: initialSelectedFile が書庫ならその中、
 * 無ければ「最上位に書庫が 1 つだけ」の書庫。選択: initialSelectedFile（書庫ならその中の先頭）→
 * 今いる階層の先頭のサムネにできる行 → 無し
 */
export function initPickerState(source: PickerSource, initialSelectedFile?: File): PickerState {
  const topRows = buildPickerRows(source, null, '');
  const initial = initialSelectedFile
    ? source.localFiles.find((f) => f === initialSelectedFile)
    : undefined;
  if (initial && isEntryContainerFile(initial.name)) {
    const key = topRows.find((r) => r.kind === 'local-archive' && r.file === initial)?.key;
    if (key) {
      const selectedKey = firstPickable(buildPickerRows(source, key, ''));
      return { containerKey: key, selectedKey, query: '', pane: 'list' };
    }
  }
  if (initial) {
    const key = `lf:${localArchiveContentKey(source.slotId, initial)}`;
    const row = topRows.find((r) => r.key === key);
    if (row?.pickable) return { containerKey: null, selectedKey: key, query: '', pane: 'list' };
  }
  const containerKey = initialContainerKey(source);
  const rows = containerKey ? buildPickerRows(source, containerKey, '') : topRows;
  return { containerKey, selectedKey: firstPickable(rows), query: '', pane: 'list' };
}

function move(state: PickerState, direction: 'up' | 'down', rows: PickerRow[]): PickerState {
  const keys = rows.filter((r) => r.pickable).map((r) => r.key);
  if (keys.length === 0) return state;
  const i = state.selectedKey == null ? -1 : keys.indexOf(state.selectedKey);
  let next: number;
  if (i === -1) next = direction === 'down' ? 0 : keys.length - 1;
  else next = Math.min(keys.length - 1, Math.max(0, i + (direction === 'down' ? 1 : -1)));
  return keys[next] === state.selectedKey ? state : { ...state, selectedKey: keys[next] };
}

export function pickerReducer(state: PickerState, action: PickerAction): PickerState {
  switch (action.type) {
    case 'enter':
      return { ...state, containerKey: action.key, query: '' };
    case 'exit':
      return { ...state, containerKey: null, query: '' };
    case 'select':
      return { ...state, selectedKey: action.key };
    case 'query':
      return { ...state, query: action.value };
    case 'move':
      return move(state, action.direction, action.rows);
    case 'showList':
      return { ...state, pane: 'list' };
    case 'showPreview':
      return { ...state, pane: 'preview' };
  }
}
