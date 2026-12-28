import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from 'next-themes';
import './index.css';
import { router } from './router';
import { AuthProvider } from './contexts/AuthProvider';
import { AuthGate } from './components/AuthGate';
import { MasterDataProvider } from './contexts/MasterDataContext';
import { TagDataProvider } from './contexts/TagDataProvider';
import { UploadQueueProvider } from './contexts/UploadQueueProvider';
import { BackgroundTaskProvider } from './contexts/BackgroundTaskProvider';
import { AddFormCarryoverProvider } from './contexts/AddFormCarryoverProvider';
import { applyColorPalette } from './hooks/useColorPalette';
import { applyMarqueeSetting } from './hooks/useMarqueeSetting';

// 配色（.mono）は next-themes の外にある軸なので、初回描画でアクセント色がちらつかないよう描画前に当てる
applyColorPalette();
// 長い名前を流さない設定（.no-marquee）も、開いた瞬間に一度だけ流れないよう描画前に当てる
applyMarqueeSetting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider attribute='class' defaultTheme='system' enableSystem>
      <AuthProvider>
        <AuthGate>
          <MasterDataProvider>
            <TagDataProvider>
              <UploadQueueProvider>
                <BackgroundTaskProvider>
                  <AddFormCarryoverProvider>
                    <RouterProvider router={router} />
                  </AddFormCarryoverProvider>
                </BackgroundTaskProvider>
              </UploadQueueProvider>
            </TagDataProvider>
          </MasterDataProvider>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>
);
