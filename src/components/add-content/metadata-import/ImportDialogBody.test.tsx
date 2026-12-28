import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ImportDialogBody } from './ImportDialogBody';

const REVIEW = <div data-testid='stub-review' />;
const READY = <div data-testid='stub-ready' />;
const COLLECTED = <div data-testid='stub-collected' />;

describe('ImportDialogBody', () => {
  it('左列に要確認と紐付け、右列にそのまま入るを置く', () => {
    render(<ImportDialogBody review={REVIEW} ready={READY} collected={COLLECTED} />);

    const left = within(screen.getByTestId('import-dialog-left'));
    expect(left.getByTestId('stub-review')).toBeInTheDocument();
    expect(left.getByTestId('stub-collected')).toBeInTheDocument();

    const right = within(screen.getByTestId('import-dialog-right'));
    expect(right.getByTestId('stub-ready')).toBeInTheDocument();
    expect(right.queryByTestId('stub-review')).not.toBeInTheDocument();
  });

  it('collected が null なら左列は要確認だけになる', () => {
    render(<ImportDialogBody review={REVIEW} ready={READY} collected={null} />);

    const left = within(screen.getByTestId('import-dialog-left'));
    expect(left.getByTestId('stub-review')).toBeInTheDocument();
    expect(left.queryByTestId('stub-collected')).not.toBeInTheDocument();
  });

  it('DOM 順は 要確認 → 紐付け → そのまま入る（縦積み時に1本のスクロールへ畳むため）', () => {
    render(<ImportDialogBody review={REVIEW} ready={READY} collected={COLLECTED} />);

    const order = Array.from(document.body.querySelectorAll('[data-testid^="stub-"]')).map((el) =>
      el.getAttribute('data-testid')
    );

    expect(order).toEqual(['stub-review', 'stub-collected', 'stub-ready']);
  });

  // jsdom はコンテナクエリでの実レイアウトを計算できないため、ここだけクラス名で
  // 「本文は縦積みで1本のスクロールに畳み、@3xl 以上では列ごとに独立スクロールする」
  // という構造上の性質を確認する（レイアウトの荷重を担う部分のため、他のテストでは
  // クラス名を固定しない方針の例外として1件だけ許容）
  it('本文は縦積みで1本、@3xl以上では列ごとに独立スクロールするクラスを持つ', () => {
    render(<ImportDialogBody review={REVIEW} ready={READY} collected={COLLECTED} />);

    const body = screen.getByTestId('import-dialog-body');
    expect(body.className).toContain('overflow-y-auto');
    expect(body.className).toContain('@3xl:overflow-hidden');

    const left = screen.getByTestId('import-dialog-left');
    expect(left.className).toContain('@3xl:overflow-y-auto');

    const right = screen.getByTestId('import-dialog-right');
    expect(right.className).toContain('@3xl:overflow-y-auto');
  });
});
