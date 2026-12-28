import { describe, expect, it } from 'vitest';
import { planReadingFill } from './planReadingFill';

describe('planReadingFill', () => {
  it('受け皿に読みが無ければ none', () => {
    expect(planReadingFill({ incoming: null, current: null, remembered: null })).toBe('none');
  });

  it('Publisher の読みが null なら write', () => {
    expect(planReadingFill({ incoming: 'よみ', current: null, remembered: null })).toBe('write');
  });

  it('Publisher の読みが空文字でも write', () => {
    expect(planReadingFill({ incoming: 'よみ', current: '', remembered: null })).toBe('write');
  });

  it('Publisher に読みが既にあれば kept', () => {
    expect(planReadingFill({ incoming: 'よみ', current: '人の入力', remembered: null })).toBe(
      'kept'
    );
  });

  it('前に埋めた値と同じなら、人が消して空でも kept', () => {
    expect(planReadingFill({ incoming: 'よみ', current: null, remembered: 'よみ' })).toBe('kept');
  });

  it('前に埋めた値と違えば、空のとき write', () => {
    expect(planReadingFill({ incoming: 'よみ2', current: null, remembered: 'よみ' })).toBe('write');
  });
});
