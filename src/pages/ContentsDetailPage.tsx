import { Navigate, useParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { useContentDetail } from '../hooks/useContentDetail';
import { useUploadDoneReloadKey } from '../hooks/useUploadDoneReloadKey';
import { useSyncSidebarTitle } from '../hooks/useSyncSidebarTitle';
import { ContentDetailBody } from '../components/content-detail/ContentDetailBody';

export default function ContentsDetailPage() {
  const { id } = useParams<{ id: string }>();
  const contentId = id ? Number(id) : undefined;
  // 処理中に開いた詳細を、自分のアップロードの完了で読み直す（ファイル / 読むボタンが開く）
  const reloadKey = useUploadDoneReloadKey(contentId);
  const { content, isLoading, error } = useContentDetail(contentId, reloadKey);
  useSyncSidebarTitle(content?.id, content?.title);

  if (isLoading) {
    return (
      <div className='flex items-center justify-center py-24' data-testid='loading-spinner'>
        <BrandSpinner size={32} className='text-muted-foreground' />
      </div>
    );
  }

  // バリアントの詳細ページは親への導線も編集ボタンも無い行き止まりになるので、
  // 親へ寄せて ?variant= でどれを見ているかを持たせる
  if (content?.parentContent) {
    return <Navigate to={`/contents/${content.parentContent.id}?variant=${content.id}`} replace />;
  }

  if (error || !content) {
    return (
      <div className='flex flex-col items-center justify-center py-24 gap-3 text-destructive'>
        <AlertCircle className='size-8' />
        <p className='text-sm'>{error || '作品が見つかりません'}</p>
      </div>
    );
  }

  return <ContentDetailBody content={content} />;
}
