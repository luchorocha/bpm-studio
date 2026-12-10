import { useEffect, useState } from 'react';
import { serviceWorkerController, type SwUpdateState } from '../../pwa/serviceWorkerClient';
import { StatusBanner } from './StatusBanner';

interface PwaUpdateBannerProps {
  isAudioActive: boolean;
}

export function PwaUpdateBanner({ isAudioActive }: PwaUpdateBannerProps) {
  const [swState, setSwState] = useState<SwUpdateState>(() =>
    serviceWorkerController.getSnapshot(),
  );

  useEffect(() => {
    return serviceWorkerController.subscribe(setSwState);
  }, []);

  if (swState.needRefresh) {
    return (
      <StatusBanner
        variant="info"
        action={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={isAudioActive}
            title={
              isAudioActive
                ? 'Stop active audio playback or detection before updating'
                : 'Reload to apply the new version'
            }
            onClick={() => {
              void swState.applyUpdate();
            }}
          >
            {isAudioActive ? 'Stop audio to update' : 'Update now'}
          </button>
        }
      >
        <strong>Update available.</strong>{' '}
        {isAudioActive
          ? 'Your active audio session is protected; stop playback or detection when ready to reload.'
          : 'A newer offline-cached version of BPM Studio is ready to activate.'}
      </StatusBanner>
    );
  }

  if (swState.offlineReady) {
    return (
      <StatusBanner
        variant="success"
        action={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => serviceWorkerController.dismissOfflineReady()}
          >
            Dismiss
          </button>
        }
      >
        <strong>Offline ready.</strong> BPM Studio is cached and ready to use without an internet connection.
      </StatusBanner>
    );
  }

  return null;
}
