import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { TrackList } from './TrackList';

const files = [
  { fileIndex: 0, fileName: 'ep1.mp4', length: 60000, position: 30000, isFinished: false },
  { fileIndex: 1, fileName: 'ep2.mp4', length: 90000, position: 90000, isFinished: true }
];

describe('TrackList — 音声のトラック名', () => {
  it('メタデータの曲名があればファイル名より優先する', () => {
    render(
      <TrackList
        files={[
          { fileIndex: 0, fileName: '01_track.mp3', length: 180000, trackTitle: '朝のテーマ' }
        ]}
        isAudio
        onSeekFile={vi.fn()}
        open
      />
    );
    expect(screen.getByText('朝のテーマ')).toBeInTheDocument();
  });

  it('isAudio かつメタデータが無ければ拡張子を除いたファイル名を出す', () => {
    render(
      <TrackList
        files={[{ fileIndex: 0, fileName: '01.mp3', length: 180000 }]}
        isAudio
        onSeekFile={vi.fn()}
        open
      />
    );
    expect(screen.getByText('01')).toBeInTheDocument();
  });

  it('動画（isAudio なし）は従来どおり拡張子付きのファイル名を出す', () => {
    render(
      <TrackList
        files={[{ fileIndex: 0, fileName: 'ep1.mp4', length: 60000 }]}
        onSeekFile={vi.fn()}
        open
      />
    );
    expect(screen.getByText('ep1.mp4')).toBeInTheDocument();
  });
});

describe('TrackList', () => {
  const setup = (onSeekFile = vi.fn(), extra: Record<string, unknown> = {}) => {
    render(
      <TrackList
        files={files}
        lastReadFileIndex={0}
        onSeekFile={onSeekFile}
        open={false}
        {...extra}
      />
    );
    return { onSeekFile };
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('ファイル数分の行が描画される', () => {
    setup();
    expect(screen.getAllByTestId('track-row')).toHaveLength(2);
  });

  it('トラック番号とファイル名が別要素で表示される（桁数ずれなし）', () => {
    setup();
    expect(screen.getByTestId('track-number-0')).toHaveTextContent('1');
    expect(screen.getByTestId('track-number-1')).toHaveTextContent('2');
    expect(screen.getByText('ep1.mp4')).toBeInTheDocument();
    expect(screen.getByText('ep2.mp4')).toBeInTheDocument();
  });

  it('各行に総尺が表示される', () => {
    setup();
    // ep1: 60000ms=1:00, ep2: 90000ms=1:30
    expect(screen.getByTestId('track-duration-0')).toHaveTextContent('1:00');
    expect(screen.getByTestId('track-duration-1')).toHaveTextContent('1:30');
  });

  it('完了ファイル（ep2, isFinished=true）にチェックアイコンが描画される', () => {
    setup();
    const rows = screen.getAllByTestId('track-row');
    expect(rows[1].querySelector('svg')).toBeInTheDocument();
    expect(rows[0].querySelector('svg')).toBeNull();
  });

  it('lastReadFileIndex=0 の行がハイライトされ、それ以外はされない', () => {
    setup();
    const rows = screen.getAllByTestId('track-row');
    // 現在地は面 + 文字色の対（docs/design_system.md §6）。
    // 否定形はクラス名を変えると常に真になるので、肯定側と同じ名前で見る
    expect(rows[0]).toHaveClass('bg-primary-soft');
    expect(rows[0]).toHaveClass('text-primary');
    expect(rows[1]).not.toHaveClass('bg-primary-soft');
  });

  it('行の右クリックで onTrackContextMenu が fileIndex 付きで呼ばれる', () => {
    const onTrackContextMenu = vi.fn();
    setup(vi.fn(), { onTrackContextMenu });
    fireEvent.contextMenu(screen.getAllByTestId('track-row')[1]);
    expect(onTrackContextMenu).toHaveBeenCalledWith(1);
  });

  it('長いファイル名は折り返さず省略表示になる（truncate/flex-nowrap）', () => {
    setup();
    const rows = screen.getAllByTestId('track-row');
    expect(rows[0]).toHaveClass('flex-nowrap');
    const title = screen.getByText('ep1.mp4');
    expect(title).toHaveClass('truncate');
  });

  it('行クリック（短タップ）で onSeekFile が position ベース・seek=false で呼ばれる（キャッシュ位置再開、巻き戻り防止のガード対象）', () => {
    const { onSeekFile } = setup();
    const rows = screen.getAllByTestId('track-row');
    fireEvent.click(rows[0]);
    // file0: position=30000, isFinished=false → rowResumeMs=30000
    expect(onSeekFile).toHaveBeenCalledWith(0, 30000, false);
  });

  it('長押し→ドラッグ→離すで onSeekFile が fraction ベースで呼ばれる', () => {
    const { onSeekFile } = setup();
    const row = screen.getAllByTestId('track-row')[0];

    // getBoundingClientRect をスタブ
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, bottom: 0, right: 200, height: 0 }),
      configurable: true
    });

    act(() => {
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    });
    // 250ms 長押し成立
    act(() => {
      vi.advanceTimersByTime(250);
    });
    // clientX=100 → fraction=0.5 → rowSeekMs(60000, 0.5)=30000
    act(() => {
      fireEvent.pointerMove(row, { pointerId: 1, clientX: 100, clientY: 0 });
    });
    act(() => {
      fireEvent.pointerUp(row, { pointerId: 1, clientX: 100, clientY: 0 });
    });

    expect(onSeekFile).toHaveBeenCalledWith(0, 30000, true);
  });

  it('長押し中はトラック時刻ラベルが位置の時刻に変化する', () => {
    setup();
    const row = screen.getAllByTestId('track-row')[0];
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, bottom: 0, right: 200, height: 0 }),
      configurable: true
    });

    // 初期は総尺
    expect(screen.getByTestId('track-duration-0')).toHaveTextContent('1:00');

    act(() => {
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    // clientX=60 → fraction=0.3 → rowSeekMs(60000, 0.3)=18000ms=0:18
    act(() => {
      fireEvent.pointerMove(row, { pointerId: 1, clientX: 60, clientY: 0 });
    });
    expect(screen.getByTestId('track-duration-0')).toHaveTextContent('0:18');

    act(() => {
      fireEvent.pointerUp(row, { pointerId: 1, clientX: 60, clientY: 0 });
    });
    // 離した後はラベルが総尺に戻る
    expect(screen.getByTestId('track-duration-0')).toHaveTextContent('1:00');
  });

  it('スクラブ成立前は進捗塗りバーに transition-[width] が付く（通常時の滑らかな復帰）', () => {
    setup();
    const fill = screen.getAllByTestId('track-progress-fill')[0];
    expect(fill.className).toContain('transition-[width]');
  });

  it('長押し成立後は進捗塗りバーの transition-[width] が外れる（指への追従を遅延させない）', () => {
    setup();
    const row = screen.getAllByTestId('track-row')[0];
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, bottom: 0, right: 200, height: 0 }),
      configurable: true
    });

    act(() => {
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });

    const fill = screen.getAllByTestId('track-progress-fill')[0];
    expect(fill.className).not.toContain('transition-[width]');

    act(() => {
      fireEvent.pointerUp(row, { pointerId: 1, clientX: 0, clientY: 0 });
    });
    // 離すと通常表示に戻り transition が復活する
    expect(fill.className).toContain('transition-[width]');
  });

  it('スクラブ直後のクリックは resume を呼ばない（click 抑止）', () => {
    const { onSeekFile } = setup();
    const row = screen.getAllByTestId('track-row')[0];
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, bottom: 0, right: 200, height: 0 }),
      configurable: true
    });

    act(() => {
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      fireEvent.pointerUp(row, { pointerId: 1, clientX: 100, clientY: 0 });
    });

    // pointerup 後にブラウザが発火する click をシミュレート
    fireEvent.click(row);
    // onSeekFile はスクラブの seek 分（1 回）だけ呼ばれ、resume では呼ばれない
    expect(onSeekFile).toHaveBeenCalledTimes(1);
  });

  it('open=true のとき opacity-100 と pointer-events-auto クラスが付く', () => {
    setup(undefined, { open: true });
    const list = screen.getByTestId('track-list');
    expect(list.className).toContain('opacity-100');
    expect(list.className).toContain('pointer-events-auto');
  });

  it('open=false のときは透明でクリックを奪わず、ホバーでも表示しない', () => {
    setup();
    const list = screen.getByTestId('track-list');
    expect(list).toHaveClass('opacity-0', 'pointer-events-none');
    expect(list.className).not.toContain('group-hover');
  });

  it('TrackList に transition-opacity クラスが付く（フェード）', () => {
    setup();
    const list = screen.getByTestId('track-list');
    expect(list.className).toContain('transition-opacity');
  });

  it('TrackList クリックが外側に伝播しない（stopPropagation）', () => {
    const outerClick = vi.fn();
    render(
      <div onClick={outerClick}>
        <TrackList files={files} lastReadFileIndex={null} onSeekFile={vi.fn()} open={true} />
      </div>
    );
    fireEvent.click(screen.getByTestId('track-list'));
    expect(outerClick).not.toHaveBeenCalled();
  });

  it('多数ファイルでリストが縦スクロール（overflow-y-auto）', () => {
    setup();
    const list = screen.getByTestId('track-list');
    expect(list.className).toContain('overflow-y-auto');
  });

  it('ファイルが空の場合は行が描画されない', () => {
    render(<TrackList files={[]} lastReadFileIndex={null} onSeekFile={vi.fn()} open={false} />);
    expect(screen.queryByTestId('track-row')).not.toBeInTheDocument();
  });

  it('onSelectIntent が true を返すとき行クリックで onSeekFile が呼ばれない', () => {
    const onSeekFile = vi.fn();
    const onSelectIntent = vi.fn().mockReturnValue(true);
    render(
      <TrackList
        files={files}
        lastReadFileIndex={0}
        onSeekFile={onSeekFile}
        open={true}
        onSelectIntent={onSelectIntent}
      />
    );
    const rows = screen.getAllByTestId('track-row');
    fireEvent.click(rows[0]);
    expect(onSelectIntent).toHaveBeenCalled();
    expect(onSeekFile).not.toHaveBeenCalled();
  });

  it('onSelectIntent が true を返すとき長押しスクラブで onSeekFile が呼ばれない', () => {
    const onSeekFile = vi.fn();
    const onSelectIntent = vi.fn().mockReturnValue(true);
    render(
      <TrackList
        files={files}
        lastReadFileIndex={0}
        onSeekFile={onSeekFile}
        open={true}
        onSelectIntent={onSelectIntent}
      />
    );
    const row = screen.getAllByTestId('track-row')[0];
    Object.defineProperty(row, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 200, top: 0, bottom: 0, right: 200, height: 0 }),
      configurable: true
    });
    act(() => {
      fireEvent.pointerDown(row, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    act(() => {
      fireEvent.pointerMove(row, { pointerId: 1, clientX: 100, clientY: 0 });
    });
    act(() => {
      fireEvent.pointerUp(row, { pointerId: 1, clientX: 100, clientY: 0 });
    });
    expect(onSeekFile).not.toHaveBeenCalled();
  });

  it('onSelectIntent が true を返すときリスト背景クリックで onSelectIntent が呼ばれる', () => {
    const onSelectIntent = vi.fn().mockReturnValue(true);
    render(
      <TrackList
        files={files}
        lastReadFileIndex={0}
        onSeekFile={vi.fn()}
        open={true}
        onSelectIntent={onSelectIntent}
      />
    );
    fireEvent.click(screen.getByTestId('track-list'));
    expect(onSelectIntent).toHaveBeenCalled();
  });
});
