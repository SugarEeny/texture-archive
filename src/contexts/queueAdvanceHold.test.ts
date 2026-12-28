import { describe, it, expect, beforeEach } from 'vitest';
import {
  isQueueAdvanceHeld,
  resetQueueAdvanceHoldForTest,
  setQueueAdvanceHold
} from './queueAdvanceHold';

describe('queueAdvanceHold', () => {
  beforeEach(() => resetQueueAdvanceHoldForTest());

  it('既定は開いている', () => {
    expect(isQueueAdvanceHeld()).toBe(false);
  });
  it('閉じて、開け直せる', () => {
    setQueueAdvanceHold(true);
    expect(isQueueAdvanceHeld()).toBe(true);
    setQueueAdvanceHold(false);
    expect(isQueueAdvanceHeld()).toBe(false);
  });
  it('テスト用リセットで開く', () => {
    setQueueAdvanceHold(true);
    resetQueueAdvanceHoldForTest();
    expect(isQueueAdvanceHeld()).toBe(false);
  });
});
