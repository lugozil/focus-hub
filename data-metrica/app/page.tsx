import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-silver-50">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-silver-300 border-t-ink" aria-label="Cargando" role="status" />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard />
    </Suspense>
  );
}
