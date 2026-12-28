// プレイリストの型は server 側を唯一の正とし、type-only で再 export する
// （src/types/dashboard.ts / viewer.ts / customView.ts と同じ取り決め）。
// 手で写すと片方だけフィールドを増やしても typecheck が通り、実機で undefined 参照になる。
//
// 置き場所を src/services/api/types.ts にしないのは、あちらが実効277行/上限300行で
// 余裕が無いため（`npm run lint:lines` が赤になる）。
export type {
  PlaylistDto,
  PlaylistItemDto,
  PlaylistItemInput,
  PlayQueueTrackDto
} from '../../server/helpers/playlist/schema';
export { MAX_QUEUE_TRACKS } from '../../server/helpers/playlist/schema';

import type { PlaylistDto, PlaylistItemDto } from '../../server/helpers/playlist/schema';
import type { Content } from './ui';

/**
 * プレイリスト詳細。**items（並び）と contents（作品情報）を分けて持つ**。
 * 同じアルバムの30トラックが入っていても作品は1件なので、contentId で重複排除した
 * 作品配列を別に持ち、クライアントが Map を組んで突き合わせる。
 */
export interface PlaylistDetail extends PlaylistDto {
  items: PlaylistItemDto[];
  /** 閲覧者の権限で解決済み。制限作品や論理削除済みの作品はここに現れない（items には残る） */
  contents: Content[];
}

/** メタの部分更新。作成直後は常に非共有なので isShared はここにだけある */
export interface PlaylistPatch {
  name?: string;
  icon?: string;
  isShared?: boolean;
}
