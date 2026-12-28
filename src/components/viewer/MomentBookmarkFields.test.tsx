import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MomentBookmarkFields } from './MomentBookmarkFields';
import type { ContentDetailBookmark } from '../../types/ui';

function makeBookmark(over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark {
  return {
    id: 1,
    fileIndex: 0,
    positionStart: 5000,
    positionEnd: null,
    comment: null,
    createdAt: '',
    ...over
  };
}

const noop = () => {};

describe('MomentBookmarkFields', () => {
  it('開始時刻が mm:ss で表示される（編集用 input は無い）', () => {
    render(
      <MomentBookmarkFields
        startMs={65000}
        isModified={false}
        onReset={noop}
        onStateChange={noop}
      />
    );
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /開始/ })).not.toBeInTheDocument();
  });

  it('既定は点が選択され、終了欄は出ない', () => {
    render(
      <MomentBookmarkFields startMs={5000} isModified={false} onReset={noop} onStateChange={noop} />
    );
    expect(screen.getByRole('radio', { name: '点' })).toBeChecked();
    expect(screen.queryByPlaceholderText('mm:ss')).not.toBeInTheDocument();
  });

  it('範囲へ切り替えると終了欄が現れ、onStateChange に isRange:true が渡る', () => {
    const onStateChange = vi.fn();
    render(
      <MomentBookmarkFields
        startMs={5000}
        isModified={false}
        onReset={noop}
        onStateChange={onStateChange}
      />
    );
    fireEvent.click(screen.getByRole('radio', { name: '範囲' }));
    expect(screen.getByPlaceholderText('mm:ss')).toBeInTheDocument();
    expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ isRange: true }));
  });

  it('終了時刻を mm:ss で入力すると ms へ変換されて onStateChange に渡る', () => {
    const onStateChange = vi.fn();
    render(
      <MomentBookmarkFields
        startMs={5000}
        isModified={false}
        onReset={noop}
        onStateChange={onStateChange}
      />
    );
    fireEvent.click(screen.getByRole('radio', { name: '範囲' }));
    fireEvent.change(screen.getByPlaceholderText('mm:ss'), { target: { value: '2:35' } });
    expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ endMs: 155000 }));
  });

  it('コメントを入力すると onStateChange に comment が渡る', () => {
    const onStateChange = vi.fn();
    render(
      <MomentBookmarkFields
        startMs={5000}
        isModified={false}
        onReset={noop}
        onStateChange={onStateChange}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), {
      target: { value: 'メモ' }
    });
    expect(onStateChange).toHaveBeenCalledWith(expect.objectContaining({ comment: 'メモ' }));
  });

  it('isModified=true のときだけリセットボタンが出て、押すと初期値へ戻り onReset が呼ばれる', () => {
    const onReset = vi.fn();
    const { rerender } = render(
      <MomentBookmarkFields
        startMs={5000}
        isModified={false}
        onReset={onReset}
        onStateChange={noop}
      />
    );
    expect(screen.queryByLabelText('ブックマークをリセット')).not.toBeInTheDocument();

    rerender(
      <MomentBookmarkFields
        startMs={5000}
        isModified={true}
        onReset={onReset}
        onStateChange={noop}
      />
    );
    fireEvent.click(screen.getByLabelText('ブックマークをリセット'));
    expect(onReset).toHaveBeenCalledTimes(1);
    // リセット後は点へ戻る（範囲の状態が残らない）
    expect(screen.getByRole('radio', { name: '点' })).toBeChecked();
  });

  describe('initialEndMs（A-B 区間リピートからの持ち込み。第15段）', () => {
    it('渡すと範囲ラジオが初期選択され、終了欄に mm:ss で入る', () => {
      render(
        <MomentBookmarkFields
          startMs={5000}
          initialEndMs={155000}
          isModified={false}
          onReset={noop}
          onStateChange={noop}
        />
      );
      expect(screen.getByRole('radio', { name: '範囲' })).toBeChecked();
      expect(screen.getByPlaceholderText('mm:ss')).toHaveValue('2:35');
    });

    it('渡さなければ点が初期選択される（従来どおり）', () => {
      render(
        <MomentBookmarkFields
          startMs={5000}
          isModified={false}
          onReset={noop}
          onStateChange={noop}
        />
      );
      expect(screen.getByRole('radio', { name: '点' })).toBeChecked();
    });

    it('編集時（bookmark.positionEnd あり）は initialEndMs より bookmark 側が優先される', () => {
      const bookmark = makeBookmark({ positionStart: 2000, positionEnd: 9000 });
      render(
        <MomentBookmarkFields
          startMs={5000}
          bookmark={bookmark}
          initialEndMs={155000}
          isModified={false}
          onReset={noop}
          onStateChange={noop}
        />
      );
      expect(screen.getByRole('radio', { name: '範囲' })).toBeChecked();
      expect(screen.getByPlaceholderText('mm:ss')).toHaveValue('0:09');
    });
  });
});

describe('MomentBookmarkFields timeless（曲単体）', () => {
  it('点/範囲の切り替えと開始・終了の時刻を出さず、コメントだけ出す', () => {
    render(
      <MomentBookmarkFields
        timeless
        startMs={0}
        bookmark={makeBookmark({ kind: 'file', positionStart: 0 })}
        isModified={false}
        onReset={noop}
        onStateChange={noop}
      />
    );
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText('開始')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('コメント（任意）')).toBeInTheDocument();
  });

  it('コメント変更は isRange=false / startMs=0 で通知される', () => {
    const onStateChange = vi.fn();
    render(
      <MomentBookmarkFields
        timeless
        startMs={0}
        bookmark={makeBookmark({ kind: 'file', positionStart: 0 })}
        isModified={false}
        onReset={noop}
        onStateChange={onStateChange}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), {
      target: { value: 'メモ' }
    });
    expect(onStateChange).toHaveBeenCalledWith({
      isRange: false,
      startMs: 0,
      endMs: undefined,
      comment: 'メモ'
    });
  });
});
