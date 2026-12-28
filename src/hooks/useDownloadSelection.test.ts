import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { DownloadTarget } from '../utils/downloadTargets';
import { createMockContentDetailFile } from '../test-utils/mockContentDetail';
import { useDownloadSelection } from './useDownloadSelection';

const targets: DownloadTarget[] = [
  {
    contentId: 1,
    label: '本体',
    isMain: true,
    files: [
      createMockContentDetailFile({ fileIndex: 0, fileName: '01.mp3', fileSize: 100 }),
      createMockContentDetailFile({ fileIndex: 1, fileName: '02.mp3', fileSize: 200 })
    ]
  },
  {
    contentId: 2,
    label: 'PDF版',
    isMain: false,
    files: [createMockContentDetailFile({ fileIndex: 0, fileName: '本編.pdf', fileSize: 50 })]
  }
];

describe('useDownloadSelection', () => {
  it('既定で全て選択されている', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    expect(result.current.selectedCount).toBe(3);
    expect(result.current.totalBytes).toBe(350);
  });

  it('対象ごとにまとめて外せる', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleTarget(2));

    expect(result.current.selectedCount).toBe(2);
    expect(result.current.checkStateOf(2)).toBe('none');
  });

  it('外した対象をまとめて戻せる', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleTarget(2));
    act(() => result.current.toggleTarget(2));

    expect(result.current.checkStateOf(2)).toBe('all');
    expect(result.current.selectedCount).toBe(3);
  });

  it('ファイル単位で外すと対象は partial になる', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleFile(1, 0));

    expect(result.current.checkStateOf(1)).toBe('partial');
    expect(result.current.selectedCount).toBe(2);
    expect(result.current.totalBytes).toBe(250);
  });

  it('対象ごとの選択件数を返す', () => {
    // partial のとき「1/3件」と出すために使う（チェックボックスの見た目だけでは伝わらない）
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleFile(1, 0));

    expect(result.current.selectedCountOf(1)).toBe(1);
    expect(result.current.selectedCountOf(2)).toBe(1);
  });

  it('ファイルの選択状態を個別に見られる', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleFile(1, 0));

    expect(result.current.isFileChecked(1, 0)).toBe(false);
    expect(result.current.isFileChecked(1, 1)).toBe(true);
  });

  it('全選択なら items を * に畳む', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    expect(result.current.selectionParam).toBe('1:*|2:*');
  });

  it('一部だけの選択は添字で表す', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleFile(1, 0));
    act(() => result.current.toggleTarget(2));

    expect(result.current.selectionParam).toBe('1:1');
  });

  it('何も選ばれていなければ開始できない', () => {
    const { result } = renderHook(() => useDownloadSelection(targets));

    act(() => result.current.toggleTarget(1));
    act(() => result.current.toggleTarget(2));

    expect(result.current.selectedCount).toBe(0);
    expect(result.current.canStart).toBe(false);
  });

  it('サイズ不明のファイルは合計に加えない', () => {
    const withUnknown: DownloadTarget[] = [
      {
        contentId: 1,
        label: '本体',
        isMain: true,
        files: [
          createMockContentDetailFile({ fileIndex: 0, fileName: 'a.cbz', fileSize: 100 }),
          createMockContentDetailFile({ fileIndex: 1, fileName: 'b.cbz', fileSize: null })
        ]
      }
    ];
    const { result } = renderHook(() => useDownloadSelection(withUnknown));

    expect(result.current.totalBytes).toBe(100);
    // 合計が実際より小さいことを画面側で断れるようにする
    expect(result.current.hasUnknownSize).toBe(true);
  });

  it('対象が差し替わったら選択を作り直す', () => {
    const { result, rerender } = renderHook(({ t }) => useDownloadSelection(t), {
      initialProps: { t: targets }
    });
    act(() => result.current.toggleTarget(2));

    rerender({ t: [targets[0]] });

    expect(result.current.selectedCount).toBe(2);
    expect(result.current.selectionParam).toBe('1:*');
  });
});
