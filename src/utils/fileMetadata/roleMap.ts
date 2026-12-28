// 各フォーマットの役割表記を texture-archive の CreatorType id へ寄せる既定マッピング。
// 取り込みダイアログ側で行ごとに変更できるため、ここは「妥当な初期値」を返せばよい。

import type { MetadataSource } from './types';

const DEFAULT_ROLE = 'author';

// CreatorType の id は prisma/seed.ts が正（author / scenario / illust / voice / music）
const COMIC_INFO_ROLES: Record<string, string> = {
  writer: 'author',
  penciller: 'illust',
  inker: 'illust',
  colorist: 'illust',
  coverartist: 'illust'
};

/** epub の opf:role は MARC relator コード */
const EPUB_ROLES: Record<string, string> = {
  aut: 'author',
  ill: 'illust'
};

const AUDIO_ROLES: Record<string, string> = {
  composer: 'music',
  lyricist: 'scenario'
};

/** artist / albumartist は作品形式によって指すものが変わる */
const AUDIO_PERFORMER_ROLES = new Set(['artist', 'albumartist']);

function audioPerformerRole(contentTypeId: string | undefined): string {
  if (contentTypeId === 'voice') return 'voice';
  if (contentTypeId === 'audio') return 'music';
  return DEFAULT_ROLE;
}

export function mapRole(source: MetadataSource, rawRole: string, contentTypeId?: string): string {
  const key = rawRole.trim().toLowerCase();
  if (source === 'comicinfo') return COMIC_INFO_ROLES[key] ?? DEFAULT_ROLE;
  if (source === 'epub') return EPUB_ROLES[key] ?? DEFAULT_ROLE;
  if (AUDIO_PERFORMER_ROLES.has(key)) return audioPerformerRole(contentTypeId);
  return AUDIO_ROLES[key] ?? DEFAULT_ROLE;
}
