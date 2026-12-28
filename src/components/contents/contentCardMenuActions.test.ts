import { describe, it, expect, vi } from 'vitest';
import type { PointerEvent } from 'react';
import { buildMenuActions, ignoreContextMenuOpeningRelease } from './contentCardMenuActions';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

function createPointerEvent(button: number): PointerEvent {
  return { button, preventDefault: vi.fn() } as unknown as PointerEvent;
}

describe('buildMenuActions', () => {
  const labels = (actions: ReturnType<typeof buildMenuActions>) =>
    actions.filter((a) => a.type === 'item').map((a) => a.label);

  it('onAddTrackToQueue 指定時「このトラックをキューに追加」がキュー追加の直後に並ぶ', () => {
    const actions = buildMenuActions(createMockPurchaseContent({ type: 'audio' }), {
      onNavigate: vi.fn(),
      onAddToQueue: vi.fn(),
      onAddTrackToQueue: vi.fn()
    });
    const l = labels(actions);
    expect(l.indexOf('このトラックをキューに追加')).toBe(l.indexOf('キューに追加') + 1);
  });

  it('onOverlay 指定時「重ねて再生」がキュー追加系の直後・詳細を見るの前に並ぶ', () => {
    const onOverlay = vi.fn();
    const actions = buildMenuActions(createMockPurchaseContent({ type: 'audio' }), {
      onNavigate: vi.fn(),
      onAddToQueue: vi.fn(),
      onAddTrackToQueue: vi.fn(),
      onOverlay
    });
    const l = labels(actions);
    expect(l.indexOf('重ねて再生')).toBe(l.indexOf('このトラックをキューに追加') + 1);
    expect(l.indexOf('詳細を見る')).toBe(l.indexOf('重ねて再生') + 1);
    const item = actions.find((a) => a.type === 'item' && a.label === '重ねて再生');
    if (item?.type === 'item') item.onClick();
    expect(onOverlay).toHaveBeenCalledOnce();
  });

  it('onOverlay 未指定時は「重ねて再生」が出ない', () => {
    expect(
      labels(buildMenuActions(createMockPurchaseContent(), { onNavigate: vi.fn() }))
    ).not.toContain('重ねて再生');
  });

  it('onAddTrackToQueue 未指定時はトラック項目が出ない', () => {
    const actions = buildMenuActions(createMockPurchaseContent(), { onNavigate: vi.fn() });
    expect(labels(actions)).not.toContain('このトラックをキューに追加');
  });

  it('onShowVariants 指定時「バリアント一覧」が「詳細を見る」の直後に並ぶ', () => {
    const actions = buildMenuActions(createMockPurchaseContent(), {
      onNavigate: vi.fn(),
      onShowVariants: vi.fn()
    });
    const l = labels(actions);
    expect(l.indexOf('バリアント一覧')).toBe(l.indexOf('詳細を見る') + 1);
  });

  it('onShowVariants 未指定時はバリアント項目が出ない', () => {
    const actions = buildMenuActions(createMockPurchaseContent(), { onNavigate: vi.fn() });
    expect(labels(actions)).not.toContain('バリアント一覧');
  });

  it('onDownload 指定時「ダウンロード」が編集の手前に並ぶ', () => {
    const actions = buildMenuActions(createMockPurchaseContent(), {
      onNavigate: vi.fn(),
      onEdit: vi.fn(),
      onDownload: vi.fn()
    });
    const l = labels(actions);
    expect(l.indexOf('ダウンロード')).toBe(l.indexOf('編集') - 1);
  });

  it('onDownload 未指定時はダウンロード項目が出ない', () => {
    // ゴミ箱では実体を落とせない（サーバーが 404 を返す）ので導線自体を出さない
    const actions = buildMenuActions(createMockPurchaseContent(), { onNavigate: vi.fn() });
    expect(labels(actions)).not.toContain('ダウンロード');
  });
});

describe('ignoreContextMenuOpeningRelease', () => {
  it('右ボタン(button===2)の pointerup では preventDefault を呼ぶ', () => {
    const event = createPointerEvent(2);
    ignoreContextMenuOpeningRelease(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });

  it('左ボタン(button===0)の pointerup では preventDefault を呼ばない', () => {
    const event = createPointerEvent(0);
    ignoreContextMenuOpeningRelease(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
