import { useEffect, useEffectEvent, useState } from 'react';
import { api } from '../services/api';
import type { TagProfile } from '../services/api';
// クラス（instanceof）なので型ではなく値として、モックされない実体のモジュールから取る
import { TagRedirectedError, type TagRedirect } from '../services/api/tagCatalogApi';

/**
 * タグ個別ページのプロフィール取得。404 等の失敗は notFound（呼び出し側が「見つかりません」を出す）。
 * 統合・分割で消えたタグなら redirect に引き継ぎ先が入る（notFound も立つ）
 */
export function useTagProfile(id: number) {
  const [profile, setProfile] = useState<TagProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [redirect, setRedirect] = useState<TagRedirect | null>(null);

  const load = useEffectEvent(async (targetId: number) => {
    setIsLoading(true);
    setNotFound(false);
    setRedirect(null);
    try {
      setProfile(await api.getTagProfile(targetId));
    } catch (e) {
      setProfile(null);
      setNotFound(true);
      if (e instanceof TagRedirectedError) setRedirect(e.redirect);
    } finally {
      setIsLoading(false);
    }
  });

  useEffect(() => {
    load(id);
  }, [id]);

  return { profile, isLoading, notFound, redirect };
}
