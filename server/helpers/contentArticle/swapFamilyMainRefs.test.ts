import { describe, expect, it } from 'vitest';
import { swapFamilyMainRefs } from './swapFamilyMainRefs';

const IDS = { oldMainId: 10, newMainId: 20 };

describe('swapFamilyMainRefs', () => {
  it('短い形は旧本体の content 形へ、新本体の content 形は短い形へ', () => {
    const md =
      '![a](ta:page/3) [b](ta:file/0) ![c](ta:content/20/page/2) [d](ta:content/20/file/1)';
    expect(swapFamilyMainRefs(md, IDS)).toBe(
      '![a](ta:content/10/page/3) [b](ta:content/10/file/0) ![c](ta:page/2) [d](ta:file/1)'
    );
  });

  it('removed の印も同じ規則で入れ替わる', () => {
    const md = '![a](ta:removed/page/3) ![b](ta:removed/content/20/file/2)';
    expect(swapFamilyMainRefs(md, IDS)).toBe(
      '![a](ta:removed/content/10/page/3) ![b](ta:removed/file/2)'
    );
  });

  it('兄弟の content 形・旧本体の content 形・pending・採録の参照・外部 URL は触らない', () => {
    const md = [
      '![a](ta:content/30/page/1)',
      '![b](ta:pending/abc)',
      '![c](ta:image/4)',
      '![d](https://example.com/x.png)',
      '![e](ta:content/10/page/1)'
    ].join('\n');
    expect(swapFamilyMainRefs(md, IDS)).toBe(md);
  });

  it('フェンス内・インラインコード内は触らない', () => {
    const md = '```\n![a](ta:page/1)\n```\n`![b](ta:page/2)` ![c](ta:page/3)';
    expect(swapFamilyMainRefs(md, IDS)).toBe(
      '```\n![a](ta:page/1)\n```\n`![b](ta:page/2)` ![c](ta:content/10/page/3)'
    );
  });

  it('役割を逆にしてもう 1 回かけると元へ戻る', () => {
    const md = [
      '![a](ta:page/3) ![b](ta:content/20/file/1)',
      '![c](ta:removed/page/1) ![d](ta:removed/content/20/page/9)',
      '![e](ta:content/30/page/1)'
    ].join('\n');
    const once = swapFamilyMainRefs(md, IDS);
    expect(once).not.toBe(md);
    expect(swapFamilyMainRefs(once, { oldMainId: 20, newMainId: 10 })).toBe(md);
  });
});
