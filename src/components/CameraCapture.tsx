import { Camera, RefreshCw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { prepareVideoFrameForScan, type PreparedImage } from '../utils/image';

interface CameraCaptureProps {
  onCapture: (image: PreparedImage) => void;
  onClose: () => void;
  onFallbackUpload: () => void;
}

export function CameraCapture({ onCapture, onClose, onFallbackUpload }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);

  useEffect(() => {
    let active = true;
    setError(null);
    setIsReady(false);

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (active) {
          setError('Live camera preview is not available in this browser. Upload a photo instead.');
        }
        return;
      }

      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          if (active) setIsReady(true);
        }
      } catch (err) {
        if (!active) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError('Camera access was blocked. Allow camera access or upload a photo from your device.');
        } else {
          setError('No camera was detected on this device. You can upload a photo instead.');
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleShutter = async () => {
    const video = videoRef.current;
    if (!video || !isReady || isCapturing) return;
    setIsCapturing(true);
    try {
      const prepared = await prepareVideoFrameForScan(video);
      onCapture(prepared);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not take photo. Please try again.');
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Live camera viewfinder"
      className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#111513] text-white"
    >
      {error ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
          <Camera className="h-8 w-8 text-white/60" aria-hidden="true" />
          <p className="max-w-xs text-sm leading-relaxed text-white/90">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onFallbackUpload}
              className="min-h-[44px] rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap"
            >
              Choose photo
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/20 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-full w-full object-cover"
          />

          {/* Subtle framing corner guides */}
          <div className="pointer-events-none absolute inset-5 sm:inset-7">
            <span className="absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 border-white/75" />
            <span className="absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 border-white/75" />
            <span className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-white/75" />
            <span className="absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 border-white/75" />
          </div>

          <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/60 to-transparent p-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close camera"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
            >
              <X className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              aria-label="Switch camera"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-gradient-to-t from-black/75 via-black/35 to-transparent pb-4 pt-8">
            <button
              type="button"
              onClick={handleShutter}
              disabled={!isReady || isCapturing}
              aria-label="Capture fridge photo"
              className="flex h-16 w-16 items-center justify-center rounded-full border-[3px] border-white bg-white/20 p-1 backdrop-blur-sm transition-transform active:scale-95 disabled:opacity-50"
            >
              <span className="h-full w-full rounded-full bg-white" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
