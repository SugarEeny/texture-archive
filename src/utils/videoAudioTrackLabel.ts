// 動画の音声トラック表示ラベル。ビューアーの音声トラックメニューはここを通す。
// `src/utils/audioTrackLabel.ts`（音楽作品の「曲」用）とは無関係。混同しないこと。

import type { VideoAudioTrack } from '../types/video';

/** モジュールレベルで遅延生成し使い回す（呼ぶたびに new しない） */
let cachedDisplayNames: Intl.DisplayNames | null | undefined;

function getLanguageDisplayNames(): Intl.DisplayNames | null {
  if (cachedDisplayNames !== undefined) return cachedDisplayNames;
  if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') {
    cachedDisplayNames = null;
    return cachedDisplayNames;
  }
  cachedDisplayNames = new Intl.DisplayNames(['ja'], { type: 'language' });
  return cachedDisplayNames;
}

/**
 * ISO 言語タグ → 日本語の言語名。
 * `Intl.DisplayNames#of` は `und` を `'root'` として解決してしまうため素通しにせず null にする。
 * private-use（qaa 等）は入力がそのまま返るためこれも null 扱い。
 * 構造的に不正なタグは RangeError を投げるため try/catch で吸収する。
 */
export function videoAudioLanguageName(tag: string | null): string | null {
  if (!tag) return null;
  const trimmed = tag.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'und') return null;

  const displayNames = getLanguageDisplayNames();
  if (!displayNames) return null;

  try {
    const name = displayNames.of(trimmed);
    if (!name || name === trimmed) return null;
    return name;
  } catch {
    return null;
  }
}

const CHANNEL_LABELS: Readonly<Record<number, string>> = {
  1: 'モノラル',
  2: 'ステレオ',
  6: '5.1ch',
  8: '7.1ch'
};

/**
 * チャンネル数の表示ラベル。マッピングに無い数は「Nch」で表す。
 * ffprobe は不明なチャンネル数を 0 で返すことがあるため、0 以下は「分からない」として null。
 */
export function videoAudioChannelLabel(channels: number | null): string | null {
  if (channels === null || channels <= 0) return null;
  return CHANNEL_LABELS[channels] ?? `${channels}ch`;
}

/**
 * 音声トラック 1 本の表示ラベル。
 * 言語名 + タイトル → 「日本語 · コメンタリー」/ 言語名のみ → 「日本語」/
 * タイトルのみ → 「コメンタリー」/ どちらも無ければ「トラック N」（N = index + 1）。
 */
export function videoAudioTrackLabel(track: VideoAudioTrack): string {
  const language = videoAudioLanguageName(track.language);
  const title = track.title?.trim() || null;

  if (language && title) return `${language} · ${title}`;
  if (language) return language;
  if (title) return title;
  return `トラック ${track.index + 1}`;
}

/**
 * 音声トラック一覧の表示ラベル（tracks と同じ並び）。メニューはこちらを使う。
 * 言語違いだけでなく「声あり / 声なし」のように同じ言語のトラックが並ぶ作品があり、トラック名が
 * ファイルに入っていないと同じラベルが並んで選び分けられない。重複したラベルにだけトラックの位置
 * （index + 1）を付ける。「トラック N」と同じ数え方なので、番号は常にトラックの位置を指す。
 */
export function videoAudioTrackLabels(tracks: VideoAudioTrack[]): string[] {
  const labels = tracks.map(videoAudioTrackLabel);
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return labels.map((label, i) =>
    (counts.get(label) ?? 0) > 1 ? `${label} ${tracks[i].index + 1}` : label
  );
}
