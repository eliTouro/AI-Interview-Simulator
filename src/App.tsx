import { MotionConfig } from 'motion/react';
import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import { Layout } from './components/Layout';
import { PageLoader } from './components/ui';
import { SessionProvider, isStaffRole, useSession } from './lib/session';
import { ToastProvider } from './lib/toast';
import { Landing } from './pages/Landing';
import { NotFound } from './pages/NotFound';
import { SignInPage } from './pages/SignInPage';
import { Welcome } from './pages/Welcome';

const Setup = lazy(() => import('./pages/Setup'));
const InterviewPage = lazy(() => import('./pages/Interview'));
const ReportPage = lazy(() => import('./pages/Report'));
const HistoryPage = lazy(() => import('./pages/History'));
const TeamPage = lazy(() => import('./pages/Team'));
const Help = lazy(() => import('./pages/Help'));

/** Signed-out users see the sign-in page at any protected address (A1, check 1). */
function Protected({ children, staff = false, focus = false }: { children: ReactNode; staff?: boolean; focus?: boolean }) {
  const { loading, me } = useSession();
  if (loading) return <Layout><PageLoader /></Layout>;
  if (!me) return <Layout><SignInPage /></Layout>;
  if (!me.user.noticeAcceptedAt) return <Layout><Welcome /></Layout>;
  if (staff && !isStaffRole(me.user.role)) return <Layout><NotFound /></Layout>;
  return (
    <Layout focus={focus}>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </Layout>
  );
}

function Public({ children }: { children: ReactNode }) {
  return (
    <Layout>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </Layout>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    const chunk = /Loading chunk|dynamically imported module|Importing a module script/i.test(this.state.error.message);
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-semibold">{chunk ? 'A new version is available' : 'Something went wrong'}</h1>
        <p className="text-muted">
          {chunk
            ? 'The site was updated while you had it open. Reload to continue.'
            : 'The page hit an unexpected error. Your saved interviews are safe. Reloading usually fixes it.'}
        </p>
        <button className="h-11 rounded-xl bg-accent px-5 font-medium text-accent-fg" onClick={() => location.reload()}>
          Reload page
        </button>
      </div>
    );
  }
}

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'AI behavioral interview practice'],
  [/^\/setup/, 'Set up an interview'],
  [/^\/interview\//, 'Interview in progress'],
  [/^\/interviews\//, 'Interview report'],
  [/^\/history/, 'History'],
  [/^\/team\/interviews\//, 'Team view · Interview'],
  [/^\/team/, 'Team view'],
  [/^\/help/, 'How it works'],
];

function RouteKeyed({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const first = useRef(true);
  useEffect(() => {
    const t = TITLES.find(([re]) => re.test(loc.pathname))?.[1] ?? 'Page not found';
    document.title = `${t} · Interview Practice`;
    // Move focus to the new page for keyboard and screen-reader users (not on first load).
    if (first.current) first.current = false;
    else if (!loc.hash) document.getElementById('main')?.focus({ preventScroll: true });
  }, [loc.pathname, loc.hash]);
  return <div key={loc.pathname}>{children}</div>;
}

export function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
      <ToastProvider>
        <SessionProvider>
          <BrowserRouter>
            <RouteKeyed>
              <Routes>
                <Route path="/" element={<Public><Landing /></Public>} />
                <Route path="/help" element={<Protected><Help /></Protected>} />
                <Route path="/setup" element={<Protected><Setup /></Protected>} />
                <Route path="/interview/:id" element={<Protected focus><InterviewPage /></Protected>} />
                <Route path="/interviews/:id" element={<Protected><ReportPage /></Protected>} />
                <Route path="/history" element={<Protected><HistoryPage /></Protected>} />
                <Route path="/team" element={<Protected staff><TeamPage /></Protected>} />
                <Route path="/team/interviews/:id" element={<Protected staff><ReportPage /></Protected>} />
                <Route path="*" element={<Public><NotFound /></Public>} />
              </Routes>
            </RouteKeyed>
          </BrowserRouter>
        </SessionProvider>
      </ToastProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
