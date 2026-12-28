/**
 * 責務: ブックマークリストの連続再生中に、視聴位置（進捗）の保存を止めるかの判定。
 * 利用元: useViewerProgress / useVideoProgress / useDocumentProgress / usePlayQueueElementEvents
 * 依存: bookmarkListPlaybackStore（セッション有無）/ bookmarkListPlaybackSettingStore（keepProgress）
 * 注意: 同期の読み取り専用。設定が未取得（null）のときは抑止しない（既定は残す）。
 *       止めるのは進捗（ContentProgress）だけで、統計の視聴記録（view session）には関与しない。
 */
import { getBookmarkListPlaybackSnapshot } from './bookmarkListPlaybackStore';
import { getBookmarkListPlaybackSettingSnapshot } from './bookmarkListPlaybackSettingStore';

export function isProgressWriteSuppressed(): boolean {
  if (getBookmarkListPlaybackSnapshot() === null) return false;
  return getBookmarkListPlaybackSettingSnapshot()?.keepProgress === false;
}
