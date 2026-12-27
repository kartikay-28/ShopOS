import { Link, Outlet } from 'react-router';

export function PublicLayout() {
  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex min-h-11 items-center gap-2 text-lg font-bold text-ink">
            <img src="/favicon.svg" alt="" className="size-8 rounded-control" />
            <span>ShopOS</span>
          </Link>
          <nav className="flex items-center gap-2" aria-label="Account">
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center rounded-control border border-border-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-muted"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className="hidden min-h-11 items-center rounded-control bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover sm:inline-flex"
            >
              Create shop
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:py-10">
        <Outlet />
      </main>
    </div>
  );
}
