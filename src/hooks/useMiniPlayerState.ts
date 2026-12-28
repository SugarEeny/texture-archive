/**
 * 責務: ミニプレイヤーに表示する再生状態を音声キュー / 動画 PiP セッションから正規化して返す。
 * 利用元: MiniPlayer / AppHeaderCenter / AppLayout（アクティブ判定）
 * 依存: AudioQueueContext・AudioPlayerContext / VideoSessionContext・VideoPlayerContext
 *       （いずれも nullable 消費）
 * 注意: Provider 外（単体テスト等）でも throw せず null を返す。
 *       **どちらを出すかはキューの currentDevice が決める**。キューが動画を鳴らしている間は
 *       PiP でなくてもミニプレイヤーを出す（ビューアーを離れても音だけで続くモードがあり、
 *       PiP を条件にすると停止・曲送りの手段が画面から消える）。キューと無関係な単発の
 *       動画セッションは PiP 有効時か、ビューアー外で音声のみで続けている時（session.audioOnly。
 *       離脱時の挙動 'audio'）が対象。
 *       音声の「終了」は pause + clearQueue、動画の「終了」は pip.exit + closeSession
 *       （キュー駆動なら列ごと畳む）。
 */
import { useContext } from 'react';
import { VideoSessionContext, VideoPlayerContext } from '../contexts/PersistentVideoContext';
import { AudioQueueContext, AudioPlayerContext } from '../contexts/PersistentAudioContext';
import { audioTrackTitle, audioTrackArtist } from '../utils/audioTrackLabel';

export interface MiniPlayerState {
  mode: 'audio' | 'video';
  title: string;
  /** 音声のみ: トラックのアーティスト（無ければ null）。動画は常に null */
  subtitle: string | null;
  thumbnailUrl: string | null;
  playing: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  /** 再生中トラックのビューアー URL（?file= 付き。サムネ/タイトルクリックの遷移先） */
  viewerUrl: string;
  currentTime: number;
  duration: number;
  seek: (sec: number) => void;
  togglePlay: () => void;
  prev: () => void;
  next: () => void;
  /** 再生を停止しキュー/セッションを破棄する */
  stop: () => void;
}

/**
 * ミニプレイヤーの対象が音声/動画どちらか、非アクティブなら null を返す軽量版。
 * timeupdate で高頻度更新される AudioPlayerContext / VideoPlayerContext を購読しないため、
 * レイアウト層（AppLayout / AppHeaderCenter）のアクティブ判定・既定表示の分岐はこちらを使う。
 * 優先順位は useMiniPlayerState と同じ（動画 PiP > 音声キュー）。
 */
export function useMiniPlayerMode(): 'audio' | 'video' | null {
  const vs = useContext(VideoSessionContext);
  const q = useContext(AudioQueueContext);
  const s = vs?.session;
  // 音声のみの印（離脱時の挙動 'audio'）の単発セッションも、停止手段がミニプレイヤーにしかないので出す
  if (vs && s != null && (vs.pip.active || q?.currentDevice === 'video' || s.audioOnly)) {
    return 'video';
  }
  if (q?.currentItem != null) return 'audio';
  return null;
}

/**
 * ミニプレイヤーを**既定で見せる**べきか（一覧ヘッダーは検索欄と場所を取り合う）。
 *
 * PiP は別窓に停止・シークが出ているので検索欄を優先してよい。
 * **音声のみモードにはその窓が無く、停止手段がミニプレイヤーにしかない**ので優先する。
 */
export function useMiniPlayerPrefersMini(): boolean {
  const vs = useContext(VideoSessionContext);
  const mode = useMiniPlayerMode();
  if (mode === 'audio') return true;
  return mode === 'video' && !vs?.pip.active;
}

/**
 * ミニプレイヤーを表示すべきかだけを返す軽量版。
 * レイアウト層（AppLayout）のアクティブ判定はこちらを使う。
 */
export function useMiniPlayerActive(): boolean {
  return useMiniPlayerMode() !== null;
}

export function useMiniPlayerState(): MiniPlayerState | null {
  const vs = useContext(VideoSessionContext);
  const vp = useContext(VideoPlayerContext);
  const q = useContext(AudioQueueContext);
  const p = useContext(AudioPlayerContext);

  const session = vs?.session ?? null;
  const queueDrivesVideo = session != null && q?.currentDevice === 'video';
  const audioOnlySession = session?.audioOnly === true;
  if (vs && vp && session && (vs.pip.active || queueDrivesVideo || audioOnlySession)) {
    const openAt = (fileIndex: number) =>
      vs.openSession({ ...session, fileIndex, startAtMs: undefined, skipResume: false });
    const inQueue = queueDrivesVideo && q != null;
    return {
      mode: 'video',
      title: session.title,
      // 映像が見えていないことを利用者に示す（PiP なら映像が出ているので出さない）
      subtitle: (queueDrivesVideo || audioOnlySession) && !vs.pip.active ? '音声のみ' : null,
      thumbnailUrl: session.thumbnailUrl,
      playing: vp.c.playing,
      // キュー駆動なら前後は「列の前後」（同じ作品のファイル送りではない）
      hasPrev: inQueue ? q.currentIndex > 0 : session.fileIndex > 0,
      hasNext: inQueue
        ? q.currentIndex < q.queue.length - 1
        : session.fileIndex < session.fileCount - 1,
      viewerUrl: `/contents/${session.contentId}/view?file=${session.fileIndex}`,
      currentTime: vp.c.currentTime,
      duration: vp.c.duration,
      seek: vp.c.seek,
      togglePlay: vp.c.togglePlay,
      prev: inQueue ? q.prev : () => openAt(session.fileIndex - 1),
      next: inQueue ? q.next : () => openAt(session.fileIndex + 1),
      stop: () => {
        void vs.pip.exit();
        vs.closeSession();
        // 列ごと畳む（畳まないと次の項目が勝手に開き直る）
        if (inQueue) q.clearQueue();
      }
    };
  }

  if (q?.currentItem && p) {
    const item = q.currentItem;
    return {
      mode: 'audio',
      title: audioTrackTitle(item),
      subtitle: audioTrackArtist(item),
      thumbnailUrl: item.thumbnailUrl,
      playing: p.c.playing,
      hasPrev: q.currentIndex > 0,
      hasNext: q.currentIndex < q.queue.length - 1,
      viewerUrl: `/contents/${item.contentId}/view?file=${item.fileIndex}`,
      currentTime: p.c.currentTime,
      duration: p.c.duration > 0 ? p.c.duration : (item.durationMs ?? 0) / 1000,
      seek: p.c.seek,
      togglePlay: p.c.togglePlay,
      prev: q.prev,
      next: q.next,
      stop: () => {
        p.audioRef.current?.pause();
        q.clearQueue();
      }
    };
  }

  return null;
}
