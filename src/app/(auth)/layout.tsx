export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg-subtle px-4 py-10 text-text">
      {children}
    </main>
  );
}
