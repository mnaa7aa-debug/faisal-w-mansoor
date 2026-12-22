import type { User } from 'firebase/auth';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface AccountMenuProps {
  user: User | null;
  authReady: boolean;
  isSigningIn: boolean;
  syncStatus: SyncStatus;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function AccountMenu({
  user,
  authReady,
  isSigningIn,
  syncStatus,
  onSignIn,
  onSignOut,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  if (!authReady) {
    return (
      <div
        className="h-9 w-9 shrink-0 rounded-xl bg-surface-subtle animate-pulse"
        aria-hidden="true"
      />
    );
  }

  if (!user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        disabled={isSigningIn}
        className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-55 whitespace-nowrap"
      >
        <LogIn className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
        <span className="hidden sm:inline">{isSigningIn ? 'Signing in...' : 'Sign in'}</span>
      </button>
    );
  }

  const displayName = user.displayName || user.email?.split('@')[0] || 'Account';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div ref={menuRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-surface pl-1.5 pr-2.5 py-1 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle whitespace-nowrap"
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="h-6 w-6 rounded-lg object-cover"
          />
        ) : (
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent-tint text-[11px] font-bold text-accent">
            {initial}
          </span>
        )}
        <span className="hidden max-w-[92px] truncate sm:inline">{displayName}</span>
        {syncStatus === 'syncing' ? (
          <RefreshCw className="h-3 w-3 animate-spin text-accent" aria-hidden="true" />
        ) : syncStatus === 'error' ? (
          <CloudOff className="h-3 w-3 text-warn" aria-hidden="true" />
        ) : (
          <Cloud className="h-3 w-3 text-accent" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-12 z-40 w-60 rounded-2xl border border-line bg-surface p-3 shadow-lg"
        >
          <div className="border-b border-line-soft pb-2.5">
            <p className="truncate text-sm font-semibold text-ink">{displayName}</p>
            {user.email && (
              <p className="mt-0.5 truncate text-xs text-ink-subtle">{user.email}</p>
            )}
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              {syncStatus === 'syncing' ? (
                <>
                  <RefreshCw className="h-3 w-3 animate-spin text-accent" aria-hidden="true" />
                  Syncing to cloud...
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <CloudOff className="h-3 w-3 text-warn" aria-hidden="true" />
                  Saved locally · Cloud unavailable
                </>
              ) : (
                <>
                  <Cloud className="h-3 w-3 text-accent" aria-hidden="true" />
                  Synced across devices
                </>
              )}
            </p>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="mt-2 flex min-h-[42px] w-full items-center gap-2 rounded-xl px-2.5 text-left text-xs font-medium text-ink-muted transition-colors hover:bg-warn-tint hover:text-warn"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
