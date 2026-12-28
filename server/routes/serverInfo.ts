import { Router } from 'express';
import { getCachedVideoCapabilities } from '../helpers/video/videoCapabilities';

/** サーバ能力（利用可能な動画コーデック / HW アクセラレーション）を公開する */
export function createServerInfoRouter() {
  const router = Router();

  router.get('/server-info', (_req, res) => {
    const caps = getCachedVideoCapabilities();
    res.json({ videoCodecs: caps.codecs, hwAccel: caps.hwAccel });
  });

  return router;
}
