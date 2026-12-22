import { ImageIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FridgeScanResult } from '../types/fridge';
import { formatRelativeTime } from '../utils/storage';

interface ScanHistoryProps {
  scans: FridgeScanResult[];
  activeScanId: string;
  onSelectScan: (scanId: string) => void;
  onDeleteScan: (scanId: string) => void;
  onClearHistory: () => void;
}

export function ScanHistory({
  scans,
  activeScanId,
  onSelectScan,
  onDeleteScan,
  onClearHistory,
}: ScanHistoryProps) {
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  if (scans.length === 0) return null;

  return (
    <section
      id="history"
      aria-label="Recent scans"
      className="border-t border-line pt-8"
    >
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-subtle">
            Activity
          </p>
          <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-ink">
            Recent scans
          </h2>
          <p className="mt-0.5 text-xs text-ink-subtle">
            Saved in this browser and synced to your account when signed in.
          </p>
        </div>
        {scans.length > 1 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="min-h-[36px] shrink-0 text-xs font-medium text-ink-muted underline underline-offset-2 transition-colors hover:text-warn whitespace-nowrap"
          >
            Reset to example
          </button>
        )}
      </div>

      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {scans.map((scan) => {
          const isActive = scan.id === activeScanId;
          const thumb = scan.thumbnailUrl || scan.imageUrl;
          const isBroken = !thumb || Boolean(brokenThumbs[scan.id]);

          return (
            <li
              key={scan.id}
              className={`group flex items-center gap-3 rounded-2xl border p-2 transition-colors ${
                isActive
                  ? 'border-accent bg-accent-tint/70'
                  : 'border-line bg-surface hover:bg-surface-subtle/60'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectScan(scan.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <div className="h-14 w-16 shrink-0 overflow-hidden rounded-xl bg-surface-subtle">
                  {isBroken ? (
                    <div className="flex h-full w-full items-center justify-center text-ink-subtle">
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                  ) : (
                    <img
                      src={thumb}
                      alt={scan.label}
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenThumbs((prev) => ({ ...prev, [scan.id]: true }))}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{scan.label}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-muted tabular-nums">
                    {scan.status === 'retake'
                      ? 'Retake prompted'
                      : `${scan.ingredients.length} items`}
                    <span className="mx-1.5 opacity-40" aria-hidden="true">
                      ·
                    </span>
                    {scan.isPreloaded ? 'Starter' : formatRelativeTime(scan.scannedAt)}
                  </p>
                </div>
              </button>

              {scans.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteScan(scan.id)}
                  aria-label={`Remove ${scan.label}`}
                  className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-ink-subtle transition-colors hover:bg-warn-tint hover:text-warn"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
