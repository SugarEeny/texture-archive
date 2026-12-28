/**
 * 責務: ブックマークリストの連続再生の「手順」を組む純粋関数と、次の項目へ送る規則・帯の文言。
 * 利用元: bookmarkListPlaybackStore / useBookmarkListAutoAdvance / BookmarkListPlaybackBand
 * 依存: components/bookmarkList/bookmarkListEntry（行の素材・filterByKind・KIND_LABEL）
 * 注意: 欠番（unavailable / gotoUrl が null）は手順から外す。送りの設定の型は個人設定
 *       （server の zod）を唯一の正として別名で受ける。
 */
import type { BookmarkListPlaybackSetting } from '../types/bookmarkListPlaybackSetting';
import {
  KIND_LABEL,
  filterByKind,
  type BookmarkListEntry,
  type BookmarkListKind,
  type BookmarkListKindFilter,
  type BookmarkListMarker
} from '../components/bookmarkList/bookmarkListEntry';

export interface PlaybackStep {
  bookmarkId: number;
  contentId: number;
  kind: BookmarkListKind;
  marker: BookmarkListMarker;
  fileIndex: number;
  startMs: number;
  endMs: number | null;
  url: string;
  title: string;
  positionLabel: string;
}

export type PlaybackAdvanceSetting = BookmarkListPlaybackSetting;

export const DEFAULT_PLAYBACK_ADVANCE: PlaybackAdvanceSetting = {
  point: 'manual',
  pointSeconds: 10,
  page: 'manual',
  pageSeconds: 10,
  keepPlaying: false,
  keepProgress: true
};

export type AdvanceRule =
  | { type: 'range-end'; endSec: number }
  | { type: 'track-end' }
  | { type: 'file-end' }
  | { type: 'media-seconds'; atSec: number }
  | { type: 'timer'; ms: number }
  | { type: 'manual' };

/** 欠番を飛ばし、種類で絞って手順にする */
export function buildPlaybackSteps(
  entries: BookmarkListEntry[],
  filter: BookmarkListKindFilter
): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  for (const e of filterByKind(entries, filter)) {
    if (e.unavailable !== null || e.gotoUrl === null) continue;
    steps.push({
      bookmarkId: e.id,
      contentId: e.item.contentId,
      kind: e.kind,
      marker: e.marker,
      fileIndex: e.item.fileIndex,
      startMs: e.item.positionStart,
      endMs: e.item.positionEnd ?? null,
      url: e.gotoUrl,
      title: e.title,
      positionLabel: e.position
    });
  }
  return steps;
}

/** この手順をどう次へ送るか */
export function advanceRuleOf(step: PlaybackStep, setting: PlaybackAdvanceSetting): AdvanceRule {
  if (step.kind === 'image' || step.kind === 'document') {
    return setting.page === 'seconds'
      ? { type: 'timer', ms: setting.pageSeconds * 1000 }
      : { type: 'manual' };
  }
  if (step.marker === 'track') return { type: 'track-end' };
  if (step.marker === 'range' && step.endMs != null) {
    return { type: 'range-end', endSec: step.endMs / 1000 };
  }
  if (setting.point === 'file-end') return { type: 'file-end' };
  if (setting.point === 'seconds') {
    return { type: 'media-seconds', atSec: step.startMs / 1000 + setting.pointSeconds };
  }
  return { type: 'manual' };
}

/** 帯の進み具合。compact は SP 用（空白なし） */
export function playbackProgressLabel(
  filter: BookmarkListKindFilter,
  index: number,
  total: number,
  compact = false
): string {
  const pos = compact ? `${index + 1}/${total}` : `${index + 1} / ${total}`;
  if (filter === 'all') return pos;
  return `${KIND_LABEL[filter]}のみ ${pos}`;
}

/** 帯の次の予告 */
export function nextPreviewLabel(step: PlaybackStep | null): string {
  if (!step) return '最後の項目です';
  return step.positionLabel ? `次：${step.title} ${step.positionLabel}` : `次：${step.title}`;
}

const isMediaStep = (step: PlaybackStep | null): boolean =>
  step != null && (step.kind === 'video' || step.kind === 'audio');

/**
 * 再生キューの自動前進を止めるか。媒体（動画・音声）の手順の間は連続再生が送りを持つので止める。
 * ただし「止めずに鳴らし続ける」設定で次が媒体でないとき（画像・小説・最後）は、
 * キューの続きを BGM として流すので止めない。
 */
export function shouldHoldQueueAdvance(
  step: PlaybackStep | null,
  nextStep: PlaybackStep | null,
  keepPlaying: boolean
): boolean {
  if (!isMediaStep(step)) return false;
  if (!keepPlaying) return true;
  return isMediaStep(nextStep);
}
