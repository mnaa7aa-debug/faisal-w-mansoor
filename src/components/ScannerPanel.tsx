import { AlertTriangle, Camera, ImageIcon, RotateCcw, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SAMPLE_FRIDGE_PHOTOS } from '../data/seed';
import type { FridgeScanResult, RetakeReason, SampleFridgePhoto } from '../types/fridge';
import type { PreparedImage } from '../utils/image';
import { CameraCapture } from './CameraCapture';

interface ScannerPanelProps {
  activeScan: FridgeScanResult | null;
  previewUrl: string;
  isScanning: boolean;
  isCameraOpen: boolean;
  scanError: string | null;
  onOpenCamera: () => void;
  onCloseCamera: () => void;
  onTriggerUpload: () => void;
  onCameraCapture: (image: PreparedImage) => void;
  onDropFile: (file: File) => void;
  onRescanActive: () => void;
  onSelectSample: (sample: SampleFridgePhoto) => void;
  onDismissError: () => void;
}

const RETAKE_LABELS: Record<RetakeReason, string> = {
  none: 'Please retake',
  blurry: 'Photo is blurry',
  dark: 'Lighting is too dark',
  empty: 'No food spotted',
  not_fridge: 'Not a fridge photo',
  obstructed: 'View is blocked',
};

export function ScannerPanel({
  activeScan,
  previewUrl,
  isScanning,
  isCameraOpen,
  scanError,
  onOpenCamera,
  onCloseCamera,
  onTriggerUpload,
  onCameraCapture,
  onDropFile,
  onRescanActive,
  onSelectSample,
  onDismissError,
}: ScannerPanelProps) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isScanning) {
      setElapsedMs(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isScanning]);

  const showRetake = !isScanning && !isCameraOpen && activeScan?.status === 'retake';
  const mainImgSrc = previewUrl || activeScan?.imageUrl || '';
  const mainImgKey = mainImgSrc.startsWith('data:')
    ? `data:${activeScan?.id || 'preview'}:${mainImgSrc.length}`
    : mainImgSrc;
  const mainImgBroken = !mainImgSrc || Boolean(failedImages[mainImgKey]);

  return (
    <section
      id="scanner"
      aria-label="Fridge photo scanner"
      className="flex flex-col gap-5 rounded-3xl border border-line bg-surface p-4 sm:p-5"
    >
      <div>
        <h2 className="font-display text-xl font-bold tracking-tight text-ink sm:text-2xl">
          Scan your fridge
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Snap an open shelf to detect what you have in seconds.
        </p>
      </div>

      {/* Camera or Photo Frame */}
      {isCameraOpen ? (
        <CameraCapture
          onCapture={onCameraCapture}
          onClose={onCloseCamera}
          onFallbackUpload={() => {
            onCloseCamera();
            onTriggerUpload();
          }}
        />
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) onDropFile(file);
          }}
          className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-surface-subtle transition-colors ${
            isDragging ? 'ring-2 ring-accent ring-offset-2' : ''
          }`}
        >
          {mainImgBroken ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface-subtle p-6 text-center text-ink-muted">
              <ImageIcon className="h-8 w-8 text-ink-subtle" aria-hidden="true" />
              <p className="text-sm font-medium text-ink">{activeScan?.label || 'Ready to scan'}</p>
              <p className="text-xs text-ink-subtle">
                Take a photo, upload an image, or pick a sample below.
              </p>
            </div>
          ) : (
            <img
              src={mainImgSrc}
              alt={activeScan?.label || 'Selected refrigerator photo'}
              referrerPolicy="no-referrer"
              onError={() => setFailedImages((prev) => ({ ...prev, [mainImgKey]: true }))}
              className={`h-full w-full object-cover transition-[filter,transform] duration-200 ${
                isScanning ? 'brightness-90' : ''
              }`}
            />
          )}

          {isScanning && (
            <div
              className="absolute inset-0 flex flex-col justify-between bg-black/30"
              role="status"
              aria-live="polite"
            >
              <div className="scan-beam h-1 w-full bg-emerald-400/90 shadow-[0_0_24px_rgba(74,222,128,0.85)]" />
              <div className="bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 pb-3.5 pt-8 text-white">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">Reading shelves &amp; labels...</span>
                  <span className="font-mono text-xs tabular-nums text-white/85">
                    {(elapsedMs / 1000).toFixed(1)}s
                  </span>
                </div>
              </div>
            </div>
          )}

          {!isScanning && !mainImgBroken && activeScan && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-4 pb-3 pt-10 text-white">
              <p className="truncate text-xs font-medium text-white/95">
                {activeScan.label}
                {activeScan.latencyMs > 0 && (
                  <>
                    <span className="mx-1.5 text-white/60" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-white/85">
                      {(activeScan.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </>
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Error banner */}
      {scanError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-2xl bg-warn-tint px-4 py-3 text-sm text-warn"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="leading-snug">{scanError}</p>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 text-xs font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Retake prompt */}
      {showRetake && activeScan && (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-2xl border border-warn/25 bg-warn-tint p-4 text-ink"
        >
          <div className="flex items-center gap-2 text-warn">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold">
              {RETAKE_LABELS[activeScan.retakeReason] || 'Please retake photo'}
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-ink-muted">{activeScan.retakeMessage}</p>
          {activeScan.retakeTips.length > 0 && (
            <ul className="space-y-1 pl-4 text-xs leading-relaxed text-ink-muted list-disc">
              {activeScan.retakeTips.map((tip, i) => (
                <li key={i}>{tip}</li>
              ))}
            </ul>
          )}
          <div className="pt-1">
            <button
              type="button"
              onClick={onOpenCamera}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-warn px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Retake photo
            </button>
          </div>
        </div>
      )}

      {/* Primary Controls */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenCamera}
          disabled={isScanning}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-accent-hover active:scale-[0.98] disabled:opacity-55 whitespace-nowrap"
        >
          <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
          Take photo
        </button>
        <button
          type="button"
          onClick={onTriggerUpload}
          disabled={isScanning}
          className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line bg-canvas px-4 py-3 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle active:scale-[0.98] disabled:opacity-55 whitespace-nowrap"
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          Upload photo
        </button>
      </div>

      {activeScan && !isCameraOpen && (
        <button
          type="button"
          onClick={onRescanActive}
          disabled={isScanning || !mainImgSrc}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-surface-subtle px-4 py-2.5 text-sm font-medium text-ink transition-opacity hover:opacity-90 active:scale-[0.99] disabled:opacity-50 whitespace-nowrap"
        >
          <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
          {activeScan.isPreloaded ? 'Run live scan on this photo' : 'Rescan current photo'}
        </button>
      )}

      {/* Sample Fridge Selector */}
      <div className="border-t border-line-soft pt-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <h2 className="text-xs font-medium text-ink-muted">Try a sample fridge</h2>
          <span className="text-xs text-ink-subtle">Runs live scan</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {SAMPLE_FRIDGE_PHOTOS.map((sample) => {
            const isSelected = activeScan?.imageUrl === sample.imageUrl;
            const broken = Boolean(failedImages[sample.imageUrl]);
            return (
              <button
                key={sample.id}
                type="button"
                disabled={isScanning}
                onClick={() => onSelectSample(sample)}
                className={`group flex flex-col gap-1.5 rounded-xl p-1 text-left transition-colors disabled:opacity-50 ${
                  isSelected
                    ? 'bg-accent-tint ring-1 ring-accent/50'
                    : 'hover:bg-surface-subtle'
                }`}
              >
                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-surface-subtle">
                  {broken ? (
                    <div className="flex h-full w-full items-center justify-center text-ink-subtle">
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  ) : (
                    <img
                      src={sample.imageUrl}
                      alt={sample.title}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [sample.imageUrl]: true }))}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  )}
                </div>
                <div className="min-w-0 px-0.5 pb-0.5">
                  <p className="truncate text-xs font-medium text-ink">{sample.title}</p>
                  <p className="truncate text-[11px] text-ink-subtle">{sample.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
