import type { ShellTab } from '../../utils/shellTabs';

/** テスト用の ShellTab ファクトリ */
export function makeShellTab(over: Partial<ShellTab> = {}): ShellTab {
  return {
    key: 'slot:main',
    id: { kind: 'slot', slotId: 'main' },
    type: 'main',
    label: 'main',
    placeholder: 'main',
    modified: false,
    unsaved: false,
    removable: false,
    labelEditable: true,
    pendingRemoval: false,
    promoteContentId: null,
    ...over
  };
}
