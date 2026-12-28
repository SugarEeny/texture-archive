import { describe, it, expect } from 'vitest';
import { FORM_CARD, FORM_CARD_CONTENT } from './formCardClasses';

describe('formCardClasses', () => {
  it('PC のクラスは従来の文字列を保つ', () => {
    expect(FORM_CARD).toContain('p-0 border-0 gap-0 rounded-none @container');
    expect(FORM_CARD_CONTENT).toContain('space-y-0 divide-y divide-border z-0');
  });

  it('スマホ用は /shell のバリアントだけ', () => {
    expect(FORM_CARD).toContain('@max-[700px]/shell:bg-transparent');
    expect(FORM_CARD_CONTENT).toContain('@max-[700px]/shell:px-4');
    for (const s of [FORM_CARD, FORM_CARD_CONTENT]) {
      const bare = s.split(/\s+/).filter((c) => /^@max-\[700px\]:/.test(c));
      expect(bare).toEqual([]);
    }
  });
});
