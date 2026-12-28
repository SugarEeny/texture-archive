import { buildAudioFileUrl, type AudioQueueItem } from '../utils/audioQueue';
import { buildViewerUrl } from '../utils/viewerUrl';
import { viewerContentId } from '../utils/routePredicates';
import { loadDefaultQuality } from '../hooks/viewer/useVideoDefaultQuality';
import type { VideoSession } from './PersistentVideoContext';

/**
 * 責務: キューの現在アイテムを**どの再生装置へ流すか**と**現在地を追わせるか**を1箇所で決める。
 * 利用元: PersistentAudioProvider（src 貼替 / 追従遷移）/ usePlayQueueElementEvents（可用性判定の分岐）
 * 依存: audioQueue の buildAudioFileUrl / viewerUrl / routePredicates / useVideoDefaultQuality
 * 注意:
 *   - **分岐をここ1箇所に閉じ込めるのが目的**。装置ごとの判定が Provider・イベント
 *     ハンドラ・可用性判定へ散ると、装置を1つ足すたびに全部を書き直すことになる。
 *   - kind='video' でも `<audio>` には絶対に触らない — 音声エンドポイントを叩くと
 *     動画作品には音声ファイルが無いので 404 になり、isAudioTrackGone が真を返して
 *     dropContents がその作品のトラックを丸ごとキューから消す（型エラーは一切出ない）。
 *   - **動画セッションを開くのは「ビューアー外」の時だけ**。ビューアーに滞在している間は
 *     ビューアー側（useVideoViewerOrchestrator）が URL を単一の情報源として開くので、
 *     ここでも開くと同じ作品を二重に開いて再生位置が飛ぶ。
 */
export type PlayQueueTarget =
  /** 再生するものが無い。`<audio>` の src を外す */
  | { device: 'none' }
  /**
   * 指し先が見つからない項目（欠番）。**どの装置にも触らない**。
   * src を貼ると 404 になり、isAudioTrackGone → dropContents で
   * その作品の他のトラックまでキューから消える。前進は index を選ぶ側
   * （useAudioQueueOps の findPlayableIndex）が飛ばすのでここでは何もしない
   */
  | { device: 'skip' }
  /** `<audio>` に貼る */
  | { device: 'audio'; src: string }
  /** `<video>` に流す。開き方（ビューアー任せ / キューが直接開く）は呼び出し側が決める */
  | { device: 'video' };

export function resolvePlayQueueTarget(item: AudioQueueItem | null): PlayQueueTarget {
  if (!item) return { device: 'none' };
  if (item.missing) return { device: 'skip' };
  if (item.kind === 'video') return { device: 'video' };
  return { device: 'audio', src: buildAudioFileUrl(item.contentId, item.fileIndex, item.version) };
}

/**
 * その項目に対して「音声ファイルの 404 確認」をしてよいか。
 *
 * 動画項目に対して確認すると `/api/contents/:id/audio/file` を叩くことになり、
 * 動画作品には音声ファイルが無いので必ず 404 → 実在する作品のトラックが
 * キューから消える。**型は通るので typecheck では検出できない**。
 */
export function canProbeAudioAvailability(item: AudioQueueItem): boolean {
  return item.kind === 'audio' && !item.missing;
}

/**
 * キューが前進したとき、現在地を追わせるべき URL。追わせないなら null。
 *
 * **判定は kind に依存しない**（D6）。プレイリストは作品を跨ぐのが常態で、
 * 音声だけ据え置くと「前の作品の画面で別の作品が鳴っている」状態になる。
 *
 * 追うのは**再生中アイテムのビューアーに滞在している時だけ**。一覧やダッシュボードを
 * 見ている最中に勝手に画面が飛ぶのは、利用者が自分で選んだ現在地を奪うことになる。
 */
export function resolveQueueFollowUrl(
  item: AudioQueueItem,
  pathname: string,
  prev: AudioQueueItem | null
): string | null {
  if (!prev || item.missing) return null;
  if (viewerContentId(pathname) !== prev.contentId) return null;
  // キュー前進は常に頭出し（?restart=1 → ビューアーが skipResume で開く）
  const to = () => buildViewerUrl(item.contentId, { file: item.fileIndex, restart: true });
  if (item.contentId !== prev.contentId) return to();
  /**
   * 同一作品内のファイル送りは**動画だけ** URL を動かす。
   *
   * 動画ビューアーのセッションは URL（?file=）から開かれるので、URL が動かないと
   * キューだけ次のファイルへ進んで**何も鳴らないまま止まる**。音声ビューアーは
   * キューが直接 `<audio>` を駆動するので URL を動かす必要がなく、動かすと
   * 曲送りのたびに履歴が書き換わる。
   */
  if (item.kind === 'video' && item.fileIndex !== prev.fileIndex) return to();
  return null;
}

/**
 * ビューアー外でキューが直接開く動画セッション。
 *
 * `fileCount` は**キューからは分からない**（項目は1トラック分しか持たない）ので
 * 「今のファイルまでは在る」ことだけを表す値を入れる。ファイル送りの UI が出るのは
 * ビューアーの中だけで、そこでは URL 起点の正しい値で開き直される。
 */
export function buildQueueVideoSession(item: AudioQueueItem): VideoSession {
  return {
    contentId: item.contentId,
    title: item.contentTitle,
    thumbnailUrl: item.thumbnailUrl,
    fileCount: item.fileIndex + 1,
    fileIndex: item.fileIndex,
    quality: loadDefaultQuality(),
    version: item.version,
    // 進捗100%の作品へ前進すると末尾シーク→即 ended→次へ、を連鎖する
    skipResume: true,
    queueDriven: true
  };
}
