import { useEffect, useState } from 'react';

/**
 * 責務: File から表示用の object URL を作り、切替・アンマウントで revoke する。
 * 利用元: FileListRowThumb（行のサムネ）/ PreviewPane（プレビュー）
 * 注意: 返す URL は引数の file に対応するものだけ（切替直後の 1 描画は前の URL を返さず null）。
 *       file が null なら何も作らない。
 */
export function useObjectUrl(file: File | null): string | null {
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ObjectURL ライフサイクルと表示状態の同期
    setMade({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return file && made?.file === file ? made.url : null;
}
