import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { Button } from './ui';

let gisPromise: Promise<void> | null = null;
function loadGis() {
  gisPromise ??= new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisPromise = null;
      reject(new Error('gis'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

/** The one sign-in button (spec: Google sign-in is the only way in). */
export function GoogleSignIn({ size = 'large' }: { size?: 'large' | 'medium' }) {
  const { config, configError, refresh } = useSession();
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const clientId = config?.googleClientId;
    if (!clientId || !ref.current) return;
    let cancelled = false;
    loadGis()
      .then(() => {
        if (cancelled || !ref.current || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (resp: { credential: string }) => {
            setBusy(true);
            setError(null);
            try {
              await api.signInGoogle(resp.credential);
              await refresh();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Sign-in failed. Please try again.');
            } finally {
              setBusy(false);
            }
          },
          ux_mode: 'popup',
          itp_support: true,
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: 'standard',
          theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline',
          size,
          shape: 'pill',
          text: 'continue_with',
          logo_alignment: 'left',
          width: 280,
        });
      })
      .catch(() => setError('Google sign-in could not load. Check your connection or turn off blockers for this site, then reload.'));
    return () => {
      cancelled = true;
    };
  }, [config?.googleClientId, refresh, size]);

  if (configError) return <SignInError text={`Can't reach the server: ${configError}`} />;
  if (!config) return <div className="h-11 w-[280px] animate-pulse rounded-full bg-surface-2" />;

  return (
    <div className="flex flex-col items-start gap-3">
      {config.googleClientId ? (
        <div className={`min-h-11 ${busy ? 'pointer-events-none opacity-60' : ''}`} ref={ref} aria-busy={busy} />
      ) : (
        !config.devAuth && <SignInError text="Google sign-in isn't configured on this server yet. The site owner needs to set GOOGLE_CLIENT_ID." />
      )}
      {busy && <p className="text-sm text-muted">Signing you in…</p>}
      {error && <SignInError text={error} />}
      {config.devAuth && <DevSignIn />}
    </div>
  );
}

function SignInError({ text }: { text: string }) {
  return (
    <p className="flex max-w-sm items-start gap-2 text-sm text-bad" role="alert">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {text}
    </p>
  );
}

/** Local development only (the server refuses it in production). */
function DevSignIn() {
  const { refresh } = useSession();
  const [email, setEmail] = useState('student@example.com');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex w-full max-w-sm flex-col gap-2 rounded-xl border border-dashed border-warn/50 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.signInDev(email, email.split('@')[0]);
          await refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="text-xs font-medium text-warn" htmlFor="dev-email">
        Local dev sign-in (not available on the live site)
      </label>
      <div className="flex gap-2">
        <input
          id="dev-email"
          data-testid="dev-email"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface-2 px-3 text-sm"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button size="sm" variant="secondary" loading={busy} type="submit" data-testid="dev-signin">
          Sign in
        </Button>
      </div>
    </form>
  );
}
