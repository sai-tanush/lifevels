export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg-subtle px-4 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))] text-text">
      {children}
    </main>
  );
}
