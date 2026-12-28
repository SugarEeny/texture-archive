import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { UnifiedModal } from '../UnifiedModal';
import { Button } from '../ui/button';
import { NavItem } from './NavItem';

export function LogoutNavItem() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);

  const handleConfirm = async () => {
    await logout();
    setOpen(false);
  };

  return (
    <>
      <NavItem icon={<LogOut size={16} />} label='ログアウト' onClick={() => setOpen(true)} />
      <UnifiedModal
        open={open}
        onOpenChange={setOpen}
        closeOnBackdropClick={false}
        className='w-full sm:max-w-sm p-6 space-y-4'
      >
        <div role='alertdialog' aria-modal='true'>
          <h2 className='text-base font-semibold'>ログアウトしますか？</h2>
          <p className='text-sm text-muted-foreground mt-2'>
            ログアウトするとログイン画面に戻ります。
          </p>
          <div className='flex justify-end gap-2 mt-4'>
            <Button variant='outline' onClick={() => setOpen(false)}>
              キャンセル
            </Button>
            <Button variant='destructive' onClick={handleConfirm}>
              ログアウトする
            </Button>
          </div>
        </div>
      </UnifiedModal>
    </>
  );
}
