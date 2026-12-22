import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Entrar — Performance de Marketing · FOCUS Hub" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-silver-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-silver-200 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">FOCUS Hub</p>
        <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">Performance de Marketing</h1>
        <p className="mt-1 text-[13px] text-ink-muted">Meta Ads + GoHighLevel · Q1 2027</p>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
