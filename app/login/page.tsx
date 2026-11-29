import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Vornqis" };

export default async function LoginPage() {
  if (await userFromCookies()) redirect("/");
  return (
    <main className="route-enter flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2 text-base font-semibold tracking-tight">
          <span className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-foreground/30 text-[10.5px] font-semibold tracking-wider">VQ</span>
          Vornqis
        </div>
        <div className="ui-card rounded-lg border bg-card p-6 shadow-sm">
          <h1 className="text-[14px] font-semibold">Sign in</h1>
          <p className="mb-5 mt-0.5 text-[12px] text-muted-foreground">Fieldwork dashboard and live respondent monitoring.</p>
          <LoginForm />
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">Access is by invitation. Ask your administrator for an account.</p>
      </div>
    </main>
  );
}
