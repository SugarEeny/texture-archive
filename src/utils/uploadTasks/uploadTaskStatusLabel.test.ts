import { describe, it, expect } from 'vitest';
import {
  FINALIZE_STEP_LABEL,
  UPLOAD_TASK_STATUS_LABEL,
  formatFinalizeStep
} from './uploadTaskStatusLabel';
import { UPLOAD_TASK_STATUSES } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import type { FinalizeProgress } from '../uploadJobLabel';

const fp = (over: Partial<FinalizeProgress>): FinalizeProgress => ({
  step: 'hashing',
  slotOrdinal: 1,
  slotCount: 1,
  ...over
});

describe('uploadTaskStatusLabel', () => {
  it('サーバーの全状態に日本語名がある', () => {
    for (const s of UPLOAD_TASK_STATUSES) expect(UPLOAD_TASK_STATUS_LABEL[s]).toBeTruthy();
  });

  it('工程名は件数付きで出す', () => {
    expect(formatFinalizeStep(fp({ done: 120, total: 340 }))).toBe('ハッシュを計算中 120/340');
    expect(formatFinalizeStep(fp({ step: 'thumbnail' }))).toBe(FINALIZE_STEP_LABEL.thumbnail);
  });

  it('知らない工程でも落ちない', () => {
    expect(formatFinalizeStep(fp({ step: 'unknown' as never }))).toBe('処理中');
  });
});
