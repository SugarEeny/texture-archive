/**
 * 責務: OS のメディアコントロール（MediaSession）の唯一の書き手として、
 *       動画セッション / 音声キューのどちらが所有するかを決めてメタデータを公開する。
 *       所有者の判定は**キューの currentDevice が単一の情報源**（セッションの有無ではない）。
 * 利用元: AppLayout（PersistentAudioProvider の内側に 1 つだけマウントする）
 * 依存: VideoSessionContext / AudioQueueContext（どちらも低頻度側）/ useMediaSession
 */
import { useVideoSession } from '../contexts/PersistentVideoContext';
import { useAudioQueue } from '../contexts/PersistentAudioContext';
import { useMediaSession, type MediaSessionSpec } from '../hooks/useMediaSession';
import { audioTrackTitle, audioTrackArtist } from '../utils/audioTrackLabel';

export function MediaSessionBridge() {
  const vs = useVideoSession();
  const q = useAudioQueue();
  const session = vs.session;
  const item = q.currentItem;
  const queueDriven = session?.queueDriven === true;
  // **鳴っている装置を決めるのはキュー**（currentDevice）。キュー駆動のセッションは
  // 次が音声でも畳まれず残るため、「セッションがあるか」で決めると音声が鳴っている間
  // OS には前の動画のタイトルが出たままになる
  const videoOwns = session != null && !(queueDriven && q.currentDevice === 'audio');

  let spec: MediaSessionSpec | null = null;
  if (session && videoOwns) {
    // 複数ファイル作品のファイル送りをトラック送りとして OS へ出す
    // （ミニプレイヤーの前へ/次へと同じ「セッションを開き直す」動作）
    const openAt = (fileIndex: number) => () =>
      vs.openSession({ ...session, fileIndex, startAtMs: undefined, skipResume: false });
    spec = {
      key: `video:${session.contentId}:${session.fileIndex}`,
      title: session.title,
      artworkUrl: session.thumbnailUrl,
      elementRef: vs.videoRef,
      // キュー駆動中の曲送りはキューの前後（ファイル送りではなく列の前後を送る）
      onPrev: queueDriven ? q.prev : session.fileIndex > 0 ? openAt(session.fileIndex - 1) : null,
      onNext: queueDriven
        ? q.next
        : session.fileIndex < session.fileCount - 1
          ? openAt(session.fileIndex + 1)
          : null
    };
  } else if (item) {
    spec = {
      key: `audio:${item.contentId}:${item.fileIndex}`,
      title: audioTrackTitle(item),
      // タグが無ければ作品名で埋める（OS 側の欄を空にしない）
      artist: audioTrackArtist(item) ?? item.contentTitle,
      album: item.albumName ?? item.contentTitle,
      artworkUrl: item.thumbnailUrl,
      elementRef: q.audioRef,
      onPrev: q.prev,
      onNext: q.next
    };
  }

  useMediaSession(spec);
  return null;
}
