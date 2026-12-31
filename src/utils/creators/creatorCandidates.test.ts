import { describe, expect, it } from 'vitest';
import { quickCreateName } from './creatorCandidates';

describe('quickCreateName', () => {
  it('末尾の告知を除いた名前で作る', () => {
    expect(quickCreateName('みずたま@C105 土曜東A-01a', [])).toBe('みずたま');
  });

  it('名前以外の手がかりや、「@」の前が同じだけの候補があっても作れる', () => {
    expect(quickCreateName('みずたま', [{ via: 'account' }, { via: 'link' }, { via: 'at' }])).toBe(
      'みずたま'
    );
  });

  it.each(['name', 'alias', 'announcement'] as const)('同じ名前の人がいれば null（%s）', (via) => {
    expect(quickCreateName('みずたま', [{ via }])).toBeNull();
  });
});
