import React, { useState } from 'react';
import {
  CloudUpload,
  LogIn,
  LogOut,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { isFirebaseAuthConfigured, logOut, signInWithGoogle } from '../lib/firebase';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '../engine/platformStore';
import type { WorkspaceRole } from '../types/parcel';
import { Badge, Button, NoticeBanner, StatusIndicator } from './ui/DesignSystem';

interface Props {
  open: boolean;
  onClose: () => void;
  user: User | null;
  activeRole: WorkspaceRole;
  workspaceName: string;
  lastCloudSyncUtc?: string | null;
  syncBusy: boolean;
  onSyncPush: () => Promise<void>;
  onSyncPull: () => Promise<void>;
}

export const AuthAccountModal: React.FC<Props> = ({
  open,
  onClose,
  user,
  activeRole,
  workspaceName,
  lastCloudSyncUtc,
  syncBusy,
  onSyncPush,
  onSyncPull,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google sign-in popup was cancelled or blocked by the browser.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    setError(null);
    try {
      await logOut();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-out failed.');
    } finally {
      setBusy(false);
    }
  };

  const perms = ROLE_PERMISSIONS[activeRole] ?? [];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-ms-surface max-w-md w-full p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserIcon className="w-4 h-4 text-ms-brand" />
            <h2 className="text-[14px] font-bold text-ms-ink">Account & PostgreSQL Cloud Sync</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 hover:bg-ms-surface-hover">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && <NoticeBanner tone="error">{error}</NoticeBanner>}

        {user ? (
          <div className="bg-ms-surface-secondary p-3 space-y-2">
            <div className="flex items-center gap-2.5">
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName ?? 'User'} className="w-9 h-9 object-cover" />
              ) : (
                <div className="w-9 h-9 bg-ms-brand text-white flex items-center justify-center font-bold text-sm">
                  {(user.email ?? 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ms-ink truncate">
                  {user.displayName || 'Authenticated Surveyor'}
                </div>
                <div className="text-[11px] font-mono text-ms-muted truncate">{user.email}</div>
              </div>
            </div>
            <div className="flex items-center justify-between text-[11px] pt-1">
              <StatusIndicator status="active" label="Verified Google Identity" />
              <Badge tone="brand">{ROLE_LABELS[activeRole]}</Badge>
            </div>
          </div>
        ) : (
          <div className="bg-ms-surface-secondary p-3 space-y-2 text-[12px]">
            <div className="font-semibold text-ms-ink">Offline-First Local Mode Active</div>
            <p className="text-ms-secondary leading-relaxed">
              Markstone works completely offline without mandatory login and syncs directly to your
              PostgreSQL workspace below.
              {isFirebaseAuthConfigured
                ? ' Sign in with Google to tie cloud sync and audit attribution to your verified identity.'
                : ' Approve Google Sign-In OAuth setup in AI Studio to enable optional Google user accounts.'}
            </p>
            {isFirebaseAuthConfigured && (
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                disabled={busy}
                onClick={() => void handleGoogleSignIn()}
              >
                <LogIn className="w-3.5 h-3.5" />
                {busy ? 'Signing in…' : 'Sign in with Google'}
              </Button>
            )}
          </div>
        )}

        <div className="bg-ms-surface-secondary p-2.5 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-ms-muted">Active Workspace</span>
            <span className="font-semibold text-ms-ink">{workspaceName}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-ms-muted">Last Cloud SQL Sync</span>
            <span className="font-mono text-ms-ink">
              {lastCloudSyncUtc ? lastCloudSyncUtc.replace('T', ' ') : 'Not synced yet'}
            </span>
          </div>
          <div className="pt-1 flex items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              className="flex-1"
              disabled={syncBusy}
              onClick={() => void onSyncPush()}
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {syncBusy ? 'Syncing…' : 'Push to PostgreSQL'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="flex-1"
              disabled={syncBusy}
              onClick={() => void onSyncPull()}
            >
              Pull Snapshot
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-ms-secondary flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-ms-brand" />
            Active Role Permissions ({perms.length})
          </div>
          <div className="flex flex-wrap gap-1">
            {perms.length === 0 ? (
              <span className="text-[11px] text-ms-muted">Read-only Client Portal viewer</span>
            ) : (
              perms.map((p) => (
                <span
                  key={p}
                  className="px-1.5 py-0.5 bg-ms-surface-secondary font-mono text-[10px] text-ms-secondary"
                >
                  {p}
                </span>
              ))
            )}
          </div>
        </div>

        {user && (
          <div className="flex justify-end pt-1">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleSignOut()}>
              <LogOut className="w-3.5 h-3.5 text-ms-error" />
              Sign Out
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
