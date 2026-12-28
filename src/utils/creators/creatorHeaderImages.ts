import { creatorCoverUrl } from '../bannerImage';
import { entityIconUrl } from '../entityIconUrl';

/** 見出しの画像の出所。出所のタグ（マスタ / 届いた）に使う */
export type CreatorHeaderImageSource = 'master' | 'received';

export interface CreatorHeaderImage {
  url: string;
  source: CreatorHeaderImageSource;
}

export interface CreatorHeaderImages {
  icon: CreatorHeaderImage | null;
  cover: CreatorHeaderImage | null;
}

interface Input {
  /** 選択中のマスタのクリエイター。対応が無ければ null */
  master: { id: number; iconPath: string | null; coverPath: string | null } | null;
  /** 届いたプロフィールの画像の配信 URL。プロフィールが無ければ null */
  received: { iconUrl: string | null; coverUrl: string | null } | null;
}

function pick(masterUrl: string | null, receivedUrl: string | null): CreatorHeaderImage | null {
  if (masterUrl !== null) return { url: masterUrl, source: 'master' };
  if (receivedUrl !== null) return { url: receivedUrl, source: 'received' };
  return null;
}

/**
 * クリエイターの取り込みの詳細の見出しに出すアイコン・カバー（承認済み案 B）。
 * マスタに画像があればマスタ、無ければ届いた画像、どちらも無ければ null。アイコンとカバーは別々に決める。
 */
export function pickCreatorHeaderImages({ master, received }: Input): CreatorHeaderImages {
  const masterIcon = master ? entityIconUrl('creators', master.id, master.iconPath) : null;
  const masterCover = master ? creatorCoverUrl(master) : null;
  return {
    icon: pick(masterIcon, received?.iconUrl ?? null),
    cover: pick(masterCover, received?.coverUrl ?? null)
  };
}
