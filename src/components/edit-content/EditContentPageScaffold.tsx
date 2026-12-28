import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { useProcessingStatus } from '../../hooks/useProcessingStatus';

interface ScaffoldFormLike {
  isLoading: boolean;
  loadError: string | null;
  content: unknown;
  masterData: unknown;
}

interface EditContentPageScaffoldProps<F extends ScaffoldFormLike> {
  id: number;
  form: F;
  renderShell: (form: F) => ReactNode;
}

export function EditContentPageScaffold<F extends ScaffoldFormLike>({
  id,
  form,
  renderShell
}: EditContentPageScaffoldProps<F>) {
  const processingInfo = useProcessingStatus(id);
  if (processingInfo) return <Navigate to={`/contents/${id}`} replace />;
  if (form.isLoading)
    return (
      <div className='flex items-center justify-center py-24'>
        <BrandSpinner size={32} className='text-muted-foreground' />
      </div>
    );
  if (form.loadError || !form.content || !form.masterData)
    return (
      <div className='flex flex-col items-center justify-center py-24 gap-3 text-destructive'>
        <AlertCircle className='size-8' />
        <p className='text-sm'>{form.loadError ?? '作品が見つかりません'}</p>
      </div>
    );
  return <>{renderShell(form)}</>;
}
