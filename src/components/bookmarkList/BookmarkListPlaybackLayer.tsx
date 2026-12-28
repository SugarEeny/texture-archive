import { useContext, useEffect } from 'react';
import { VideoSessionContext } from '../../contexts/PersistentVideoContext';
import { AudioQueueContext } from '../../contexts/PersistentAudioContext';
import { BookmarkListPlaybackBand } from './BookmarkListPlaybackBand';
import { useBookmarkListPlaybackControls } from '../../hooks/useBookmarkListPlaybackControls';
import { useBookmarkListTimedAdvance } from '../../hooks/viewer/useBookmarkListTimedAdvance';
import {
  endPlayback,
  useBookmarkListPlayback,
  type BookmarkListPlaybackState
} from '../../utils/bookmarkListPlaybackStore';
import { useBookmarkListPlaybackSetting } from '../../utils/bookmarkListPlaybackSettingStore';
import { useViewerBarsVisible } from '../../utils/viewerBarsVisibility';
import { setQueueAdvanceHold } from '../../contexts/queueAdvanceHold';
import {
  DEFAULT_PLAYBACK_ADVANCE,
  advanceRuleOf,
  shouldHoldQueueAdvance,
  type PlaybackStep
} from '../../utils/bookmarkListPlayback';

const VIEWER_PATH = /^\/contents\/\d+\/view\/?$/;

/**
 * 帯の上端。各ビューアーの上部バー（閉じる・題名）の下に置く。音声は固定の見出し、
 * それ以外は浮いた上部バー（ViewerFloatingTopBar: 上から 1.5rem）
 */
function bandTop(kind: PlaybackStep['kind']): string {
  if (kind === 'audio') return 'calc(env(safe-area-inset-top) + 4rem)';
  return 'calc(var(--viewer-safe-top, env(safe-area-inset-top)) + 5.5rem)';
}

/**
 * ビューアーを離れたら連続再生を終える。アンマウントの片付けは StrictMode の擬似アンマウントでも
 * 走るので、その場で終えずに次のタスクでまだビューアーにいるかを見てから決める
 */
function useEndPlaybackOnLeave() {
  useEffect(
    () => () => {
      setTimeout(() => {
        if (!VIEWER_PATH.test(window.location.pathname)) endPlayback();
      }, 0);
    },
    []
  );
}

/**
 * 手順が別の種類へ移ったら、前の手順の動画・音声を止める。永続の動画・音声はビューアーから
 * ビューアーへの移動では鳴り続ける作り（再生キューの曲送りのため）なので、止めないと画像の手順の
 * 裏で前の動画が流れ続ける。閉じずに一時停止にとどめる（ミニプレイヤーから続きを聴ける）。
 * Provider が無い所（テスト等）では何もしない。
 * 「止めずに鳴らし続ける」設定が on なら止めない
 */
function usePauseOtherMedia(step: PlaybackStep, keepPlaying: boolean) {
  const videoRef = useContext(VideoSessionContext)?.videoRef;
  const audioRef = useContext(AudioQueueContext)?.audioRef;
  const { kind, bookmarkId } = step;
  useEffect(() => {
    if (keepPlaying) return;
    if (kind !== 'video') videoRef?.current?.pause();
    if (kind !== 'audio') audioRef?.current?.pause();
  }, [kind, bookmarkId, keepPlaying, videoRef, audioRef]);
}

/**
 * 再生キューの自動前進の門を、手順に合わせて閉じる。曲が終わった時にキューが次の曲を鳴らすと、
 * 連続再生が次の手順へ移って止めた後でもアルバムの続きが流れる。終了（アンマウント）で開け直す
 */
function useHoldQueueAdvance(
  step: PlaybackStep,
  nextStep: PlaybackStep | null,
  keepPlaying: boolean
) {
  const hold = shouldHoldQueueAdvance(step, nextStep, keepPlaying);
  useEffect(() => {
    setQueueAdvanceHold(hold);
  }, [hold]);
  useEffect(() => () => setQueueAdvanceHold(false), []);
}

interface ActiveProps {
  session: BookmarkListPlaybackState;
  contentId: number;
}

function ActiveBand({ session, contentId }: ActiveProps) {
  // 個人設定の取得はここで始める（連続再生していないビューアーでは取りに行かない）
  const loaded = useBookmarkListPlaybackSetting();
  const setting = loaded ?? DEFAULT_PLAYBACK_ADVANCE;
  const { next, prev, end } = useBookmarkListPlaybackControls();
  const barsVisible = useViewerBarsVisible();
  const step = session.steps[session.index];
  // 設定が届くまでは止めない（流し続ける設定の人の音を、取得待ちの間に止めてしまわないため）
  usePauseOtherMedia(step, loaded === null || loaded.keepPlaying);
  useHoldQueueAdvance(step, session.steps[session.index + 1] ?? null, setting.keepPlaying);
  // 画像・小説の「秒数で次へ」。音声・動画の送りは各ビューアー本体が持つ
  useBookmarkListTimedAdvance({
    rule: advanceRuleOf(step, setting),
    active: step.contentId === contentId,
    stepKey: step.bookmarkId,
    onAdvance: next
  });
  return (
    <BookmarkListPlaybackBand
      listName={session.listName}
      filter={session.filter}
      index={session.index}
      total={session.steps.length}
      nextStep={session.steps[session.index + 1] ?? null}
      onPrev={prev}
      onNext={next}
      onEnd={end}
      top={bandTop(step.kind)}
      visible={barsVisible}
    />
  );
}

/** ContentsReadPage が全種類のビューアーに重ねる連続再生の帯。連続再生していなければ何も出さない */
export function BookmarkListPlaybackLayer({ contentId }: { contentId: number }) {
  const session = useBookmarkListPlayback();
  useEndPlaybackOnLeave();
  if (!session) return null;
  return <ActiveBand session={session} contentId={contentId} />;
}
