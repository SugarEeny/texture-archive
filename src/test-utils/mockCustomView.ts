import { DEFAULT_CONTENTS_VIEW } from '../utils/contentsView';
import type { CustomView } from '../types/customView';

/** カスタムビュー1件。上書きしたいフィールドだけ渡す */
export function createMockCustomView(overrides: Partial<CustomView> = {}): CustomView {
  return {
    id: 'view-1',
    name: '未読の漫画',
    icon: 'list-filter',
    query: 'ct=manga&sort=rating:desc',
    view: { ...DEFAULT_CONTENTS_VIEW },
    ...overrides
  };
}
