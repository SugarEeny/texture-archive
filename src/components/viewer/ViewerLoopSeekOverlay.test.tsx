import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { ViewerLoopSeekOverlay } from './ViewerLoopSeekOverlay';
import { formatLoopTime, type LoopRange } from '../../utils/loopRange';

const OFF: LoopRange = { phase: 'off', a: null, b: null, count: 0 };
const ARMED: LoopRange = { phase: 'armed', a: 25, b: null, count: 0 };
const LOOPING: LoopRange = { phase: 'looping', a: 25, b: 60, count: 3 };

describe('ViewerLoopSeekOverlay', () => {
  it('duration<=0 なら null', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={LOOPING} duration={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('duration が NaN/Infinity なら null', () => {
    const { container: nan } = render(
      <ViewerLoopSeekOverlay range={LOOPING} duration={Number.NaN} />
    );
    expect(nan.firstChild).toBeNull();
    const { container: inf } = render(
      <ViewerLoopSeekOverlay range={LOOPING} duration={Number.POSITIVE_INFINITY} />
    );
    expect(inf.firstChild).toBeNull();
  });

  it('phase=off なら null', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={OFF} duration={100} />);
    expect(container.firstChild).toBeNull();
  });

  it('armed: 縦線1本 + ラベル1つ（帯・リップは出ない）', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={ARMED} duration={100} />);
    expect(container.querySelectorAll('span')).toHaveLength(2);
    expect(container.querySelectorAll('.bg-warning')).toHaveLength(1);
    expect(container.querySelectorAll('.bg-primary')).toHaveLength(0);
    expect(container.textContent).toBe(`A ${formatLoopTime(25)}`);
  });

  it('armed: 縦線の左位置は (seconds/duration)*100%', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={ARMED} duration={100} />);
    const line = container.querySelector<HTMLElement>('.bg-warning');
    expect(line?.style.left).toBe('25%');
  });

  it('armed: ラベルは位置に応じて寄せ方を変え、左端・右端でバーの外（時刻表示）へはみ出さない', () => {
    // 中央揃え固定だと A が左端近くのときラベルの左半分が「0:05」の上へはみ出していた
    const at = (a: number) => {
      const { container } = render(
        <ViewerLoopSeekOverlay range={{ ...ARMED, a }} duration={100} />
      );
      const label = [...container.querySelectorAll<HTMLElement>('span')].find((el) =>
        el.textContent?.startsWith('A ')
      );
      return label?.style.transform;
    };
    expect(at(0)).toContain('translateX(-0%)');
    expect(at(25)).toContain('translateX(-25%)');
    expect(at(100)).toContain('translateX(-100%)');
  });

  it('looping: 帯 + 両端リップ(2本) のみで、時刻ラベルは出さない', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={LOOPING} duration={100} />);
    // span 合計 = 帯1 + リップ2 = 3
    expect(container.querySelectorAll('span')).toHaveLength(3);
    expect(container.querySelectorAll('.bg-primary')).toHaveLength(1); // 帯のみ
    // 同じ時刻がループ行にも出て二重になるうえ、区間が短いと A と B のラベルが
    // 互いに重なって読めなくなるため（実機で確認して決めた）
    expect(container.textContent).toBe('');
  });

  it('looping: 帯の左位置は a、幅は (b-a)/duration*100%', () => {
    const { container } = render(<ViewerLoopSeekOverlay range={LOOPING} duration={100} />);
    const band = container.querySelector<HTMLElement>('.bg-primary');
    expect(band?.style.left).toBe('25%');
    expect(band?.style.width).toBe('35%');
  });

  it('左位置・幅は100%を超えないようクランプする', () => {
    // b(150) が duration(100) を超える壊れた範囲でも表示が100%を超えない
    const range: LoopRange = { phase: 'looping', a: 0, b: 150, count: 0 };
    const { container } = render(<ViewerLoopSeekOverlay range={range} duration={100} />);
    const spans = container.querySelectorAll<HTMLElement>('span');
    const band = container.querySelector<HTMLElement>('.bg-primary');
    expect(band?.style.left).toBe('0%');
    expect(band?.style.width).toBe('100%'); // (150-0)/100*100=150 → 100 にクランプ
    // spans[1]=Aリップ・spans[2]=Bリップ（band, rip×2, label×2 の描画順）
    expect(spans[1].style.left).toBe('0%');
    expect(spans[2].style.left).toBe('100%'); // 150% → 100 にクランプ
  });
});
