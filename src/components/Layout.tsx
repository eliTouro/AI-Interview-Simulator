import { History, LogOut, Mic, Moon, ShieldCheck, Sun, HelpCircle } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { isStaffRole, useSession } from '../lib/session';
import { Logo } from './visuals';

function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* ignore */
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0a0b10' : '#f6f6f9');
  }, [theme]);
  return [theme, () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))] as const;
}

const navCls = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'
  }`;

export function Layout({ children, focus = false }: { children: ReactNode; focus?: boolean }) {
  const { me, signOut } = useSession();
  const [theme, toggle] = useTheme();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [menu]);
  const accepted = !!me?.user.noticeAcceptedAt;
  const staff = isStaffRole(me?.user.role);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-elev focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="no-print sticky top-0 z-40 border-b border-line bg-bg/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:px-6">
          <Link to="/" className="mr-2 rounded-lg" aria-label="Interview Practice home">
            <Logo />
          </Link>
          {me && accepted && !focus && (
            <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
              <NavLink to="/setup" className={navCls}>
                <Mic className="size-4" /> Practice
              </NavLink>
              <NavLink to="/history" className={navCls}>
                <History className="size-4" /> History
              </NavLink>
              {staff && (
                <NavLink to="/team" className={navCls}>
                  <ShieldCheck className="size-4" /> Team view
                </NavLink>
              )}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-1">
            {!focus &&
              (me ? (
                <NavLink to="/help" className={({ isActive }) => navCls({ isActive }).replace('inline-flex', 'hidden sm:inline-flex')}>
                  <HelpCircle className="size-4" /> How it works
                </NavLink>
              ) : (
                <a href="/#how" className={navCls({ isActive: false }).replace('inline-flex', 'hidden sm:inline-flex')}>
                  <HelpCircle className="size-4" /> How it works
                </a>
              ))}
            <button
              onClick={toggle}
              className="grid size-10 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
            </button>
            {me && (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenu((m) => !m)}
                  className="flex items-center gap-2 rounded-full p-1 pr-1 hover:bg-surface-2 sm:pr-3"
                  aria-haspopup="menu"
                  aria-expanded={menu}
                  aria-label="Account menu"
                >
                  {me.user.picture ? (
                    <img src={me.user.picture} alt="" className="size-8 rounded-full" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="grid size-8 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
                      {me.user.name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden max-w-32 truncate text-sm sm:block">{me.user.name.split(' ')[0]}</span>
                </button>
                {menu && (
                  <div role="menu" className="absolute right-0 mt-2 w-64 rounded-xl border border-line-strong bg-elev p-1.5 shadow-card">
                    <div className="px-3 py-2">
                      <p className="truncate text-sm font-medium">{me.user.name}</p>
                      <p className="truncate text-xs text-muted">{me.user.email}</p>
                      {staff && <p className="mt-1 text-xs font-medium capitalize text-accent">{me.user.role} account</p>}
                    </div>
                    <div className="my-1 h-px bg-line" />
                    {accepted && (
                      <>
                        <MenuLink to="/setup" icon={<Mic className="size-4" />}>Practice</MenuLink>
                        <MenuLink to="/history" icon={<History className="size-4" />}>History</MenuLink>
                        {staff && <MenuLink to="/team" icon={<ShieldCheck className="size-4" />}>Team view</MenuLink>}
                      </>
                    )}
                    <MenuLink to="/help" icon={<HelpCircle className="size-4" />}>How it works</MenuLink>
                    <div className="my-1 h-px bg-line" />
                    <button role="menuitem" onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-fg">
                      <LogOut className="size-4" /> Sign out
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>
      <main id="main" className="flex-1 outline-none" tabIndex={-1}>
        {children}
      </main>
      {!focus && (
        <footer className="no-print border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-faint sm:flex-row sm:items-center sm:justify-between sm:px-6 pb-[calc(2rem+var(--badge-h))]">
            <p>Interview Practice is for rehearsal. It does not replace a real interviewer.</p>
            <div className="flex gap-4">
              {me ? (
                <>
                  <Link to="/help" className="hover:text-fg">How it works</Link>
                  <Link to="/help#privacy" className="hover:text-fg">Privacy</Link>
                  <Link to="/help#faq" className="hover:text-fg">FAQ</Link>
                </>
              ) : (
                <>
                  <a href="/#how" className="hover:text-fg">How it works</a>
                  <a href="/#privacy" className="hover:text-fg">Privacy</a>
                </>
              )}
            </div>
          </div>
        </footer>
      )}
      {me && accepted && !focus && <MobileTabs staff={staff} />}
    </div>
  );
}

function MenuLink({ to, icon, children }: { to: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link role="menuitem" to={to} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-surface-2 hover:text-fg">
      {icon}
      {children}
    </Link>
  );
}

function MobileTabs({ staff }: { staff: boolean }) {
  const cls = ({ isActive }: { isActive: boolean }) =>
    `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? 'text-accent' : 'text-muted'}`;
  return (
    <>
      <div className="h-[calc(4.5rem+var(--badge-h)+env(safe-area-inset-bottom))] md:hidden" aria-hidden />
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-bg/85 pb-[calc(var(--badge-h)+env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden" aria-label="Main">
        <NavLink to="/setup" className={cls}>
          <Mic className="size-5" /> Practice
        </NavLink>
        <NavLink to="/history" className={cls}>
          <History className="size-5" /> History
        </NavLink>
        {staff && (
          <NavLink to="/team" className={cls}>
            <ShieldCheck className="size-5" /> Team
          </NavLink>
        )}
        <NavLink to="/help" className={cls}>
          <HelpCircle className="size-5" /> Help
        </NavLink>
      </nav>
    </>
  );
}
