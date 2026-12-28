import { describe, it, expect } from 'vitest';
import {
  boxStyleSchema,
  createDashboardSchema,
  dashboardBodySchema
} from '../../server/helpers/dashboard/schema';
import { DEFAULT_BOX_STYLE, DEFAULT_CANVAS, EMPTY_DASHBOARD_BODY } from './dashboard';

/**
 * フロントは zod を実行時に読み込まず、既定値をプレーンオブジェクトで持っている。
 * 二重管理になるので、ここで zod 側の既定値と一致していることを機械強制する
 * （ずれると「保存したのに見た目が変わらない」形で表に出るため、型では捕まえられない）。
 */
describe('フロントの既定値と zod スキーマの既定値', () => {
  it('DEFAULT_BOX_STYLE が boxStyleSchema の既定値と一致する', () => {
    expect(DEFAULT_BOX_STYLE).toEqual(boxStyleSchema.parse({}));
  });

  it('DEFAULT_CANVAS が createDashboardSchema の既定値と一致する', () => {
    const { cols, fitMode, rowHeight, rows, allowOverlap } = createDashboardSchema.parse({
      name: 'x'
    });
    expect(DEFAULT_CANVAS).toEqual({ cols, fitMode, rowHeight, rows, allowOverlap });
  });

  it('EMPTY_DASHBOARD_BODY が dashboardBodySchema の既定値と一致する', () => {
    expect(EMPTY_DASHBOARD_BODY).toEqual(dashboardBodySchema.parse({}));
  });
});
