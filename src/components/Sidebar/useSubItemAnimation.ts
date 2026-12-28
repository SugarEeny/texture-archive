import { useEffect, useState } from 'react';

export function useSubItemAnimation(shouldShow: boolean): { rendered: boolean; visible: boolean } {
  const [rendered, setRendered] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (shouldShow) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- マウント/アンマウントアニメーションの状態機械
      setRendered(true);
      const id = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(id);
    } else {
      setVisible(false);
      const t = setTimeout(() => setRendered(false), 200);
      return () => clearTimeout(t);
    }
  }, [shouldShow]);

  return { rendered, visible };
}
