/** アップロード設定を表示できない間の文（読み込み中・失敗） */
export function UploadSettingsStatus({ loading }: { loading: boolean }) {
  return (
    <p className='text-sm text-muted-foreground'>
      {loading ? '読み込み中...' : 'アップロード設定の読み込みに失敗しました'}
    </p>
  );
}
