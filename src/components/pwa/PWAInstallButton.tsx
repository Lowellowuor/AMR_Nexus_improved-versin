import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { Button, Modal } from '@/src/design-system/primitives';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  if (isInstalled || !canInstall) {
    return null;
  }

  const handleClick = async () => {
    const res = await promptInstall();
    if (res === 'ios-instructions') {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => void handleClick()}
        leftIcon={<Download className="h-3.5 w-3.5" aria-hidden={true} />}
        title="Install AMR Nexus for offline field capture"
      >
        {compact ? 'Install' : 'Install App'}
      </Button>

      <Modal
        isOpen={iosModalOpen}
        onClose={() => setIosModalOpen(false)}
        title="Install AMR Nexus on iOS"
        description="Add AMR Nexus to your home screen for offline livestock & environmental field capture."
        footer={
          <Button variant="primary" size="sm" onClick={() => setIosModalOpen(false)}>
            Got it
          </Button>
        }
      >
        <ol className="space-y-2 text-xs text-[var(--text-secondary)] list-decimal pl-4">
          <li>
            Tap the <Share className="inline h-3.5 w-3.5 mx-0.5 text-[var(--accent-teal-text)]" aria-hidden="true" />{' '}
            <strong>Share</strong> button in Safari&apos;s toolbar.
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Tap <strong>Add</strong> to launch AMR Nexus full-screen with offline isolate queueing.
          </li>
        </ol>
      </Modal>
    </>
  );
}
