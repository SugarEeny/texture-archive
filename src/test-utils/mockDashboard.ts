import { DEFAULT_CANVAS } from '../types/dashboard';
import type { DashboardSummary } from '../types/dashboard';

/** 一覧 DTO 1件。意味を持つのは id / isOwner / sortOrder なので、それ以外は既定で埋める */
export function createMockDashboardSummary(
  overrides: Partial<DashboardSummary> = {}
): DashboardSummary {
  return {
    id: 'dash-1',
    name: 'マイダッシュ',
    icon: 'layout-dashboard',
    isPublic: false,
    sortOrder: 0,
    ...DEFAULT_CANVAS,
    isOwner: true,
    ownerName: 'me',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides
  };
}
