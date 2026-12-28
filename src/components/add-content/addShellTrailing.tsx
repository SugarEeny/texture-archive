import type { ReactNode } from 'react';
import { ShellFilesButton } from '../content-shell/ShellFilesButton';
import { ShellMetadataButton } from './ShellMetadataButton';

/**
 * タブ行の「+」の右に置く要素。PC は取り込みの口（開ける時だけ）、SP は「ファイル」。
 * SP の取り込みの口はファイルのシートの見出しの行へ移る（ここには出さない）
 */
export function addShellTrailing({
  narrow,
  onShowFiles,
  onOpenMetadata
}: {
  narrow: boolean;
  onShowFiles: () => void;
  /** 開けない時（記事タブ中・取り込む物が無い）は undefined */
  onOpenMetadata?: () => void;
}): ReactNode {
  if (narrow) return <ShellFilesButton onClick={onShowFiles} />;
  return onOpenMetadata ? <ShellMetadataButton onClick={onOpenMetadata} /> : undefined;
}
