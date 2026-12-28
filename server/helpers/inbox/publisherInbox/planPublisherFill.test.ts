import { describe, expect, it } from 'vitest';
import { planPublisherFill, type PublisherFillTarget } from './planPublisherFill';
import type { PublisherFillBasis } from './publisherInboxDtoTypes';

const basis = (over: Partial<PublisherFillBasis> = {}): PublisherFillBasis => ({
  hasIcon: true,
  nameReading: 'つきかげ',
  reflectedPublisherId: null,
  iconRemembered: false,
  reflectedNameReading: null,
  ...over
});

const target = (over: Partial<PublisherFillTarget> = {}): PublisherFillTarget => ({
  id: 5,
  iconPath: null,
  nameReading: null,
  ...over
});

describe('planPublisherFill', () => {
  it('対応先のアイコンと読みが空なら両方入る', () => {
    expect(planPublisherFill(basis(), target())).toEqual({ icon: true, nameReading: true });
  });

  it('空文字は空として扱う', () => {
    expect(planPublisherFill(basis(), target({ iconPath: '', nameReading: '' }))).toEqual({
      icon: true,
      nameReading: true
    });
  });

  it('対応先に既に値があれば入らない', () => {
    expect(
      planPublisherFill(basis(), target({ iconPath: 'publishers/5.png', nameReading: 'よみ' }))
    ).toEqual({ icon: false, nameReading: false });
  });

  it('受け皿に値が無ければ入らない', () => {
    expect(planPublisherFill(basis({ hasIcon: false, nameReading: null }), target())).toEqual({
      icon: false,
      nameReading: false
    });
  });

  it('同じ対応先へ前に埋めた値は、人が消していても入らない', () => {
    // 反映（reflectPublisherProfileRow）は同じ値を埋め直さないので、表示もそれに合わせる
    expect(
      planPublisherFill(
        basis({ reflectedPublisherId: 5, iconRemembered: true, reflectedNameReading: 'つきかげ' }),
        target()
      )
    ).toEqual({ icon: false, nameReading: false });
  });

  it('前に埋めた先が別の Publisher なら、印は無いものとして入る', () => {
    expect(
      planPublisherFill(
        basis({ reflectedPublisherId: 9, iconRemembered: true, reflectedNameReading: 'つきかげ' }),
        target()
      )
    ).toEqual({ icon: true, nameReading: true });
  });

  it('同じ対応先でも、届いた読みが前に埋めた値と違えば入る', () => {
    expect(
      planPublisherFill(
        basis({ reflectedPublisherId: 5, reflectedNameReading: 'ふるいよみ' }),
        target()
      )
    ).toEqual({ icon: true, nameReading: true });
  });
});
