import { redirect } from "next/navigation";
import { getAdmin } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Aviri Control" };

export default async function LoginPage() {
  if (await getAdmin()) redirect("/");

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-8 shadow-sm">
        <div className="mb-6">
          <div className="text-xs font-medium uppercase tracking-wider text-text-3">Aviritech</div>
          <h1 className="mt-1 text-xl font-semibold">Aviri Control</h1>
          <p className="mt-1 text-sm text-text-2">Super admin sign-in</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
