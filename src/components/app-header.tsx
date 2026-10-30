export function AppHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-2xl items-center px-4">
        <h1 className="text-lg font-semibold">TaskAgent</h1>
      </div>
    </header>
  );
}
