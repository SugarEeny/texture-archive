import { useSearchParams } from 'react-router-dom';

export function useInitialPage(): number {
  const [searchParams] = useSearchParams();
  const pageParam = searchParams.get('page');
  if (pageParam !== null) {
    const n = parseInt(pageParam, 10);
    if (!isNaN(n) && n >= 1) return n;
  }
  return 1;
}
