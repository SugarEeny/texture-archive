import type { ContentDetail, ContentDetailFile } from '../types/ui';
import { MAIN_FALLBACK_LABEL } from './variantDisplay';

/**
 * ダウンロードモーダルに並べる対象（本体 + 各バリアント）を組み立てる。
 *
 * サーバー側の選択解析が「root 自身か root の直接の子」しか受け付けないので、
 * ここで作る一覧がそのまま選択可能な範囲と一致する。
 */
export interface DownloadTarget {
  contentId: number;
  /** 行の見出し。本体は `main`（§8.1 の自動採番）、バリアントはラベル（無ければタイトル） */
  label: string;
  files: ContentDetailFile[];
  isMain: boolean;
}

/** fileName が無い行は実体を指せないので落とす（サーバー側の扱いと合わせる） */
function usableFiles(files: ContentDetailFile[]): ContentDetailFile[] {
  return files.filter((f) => !!f.fileName);
}

export function buildDownloadTargets(content: ContentDetail): DownloadTarget[] {
  const targets: DownloadTarget[] = [
    {
      contentId: content.id,
      label: MAIN_FALLBACK_LABEL,
      files: usableFiles(content.files),
      isMain: true
    },
    ...content.childVariants.map((v) => ({
      contentId: v.id,
      label: v.label || v.title,
      files: usableFiles(v.files),
      isMain: false
    }))
  ];
  // 落とすものが無い行を出しても選べないだけなので除く
  return targets.filter((t) => t.files.length > 0);
}
