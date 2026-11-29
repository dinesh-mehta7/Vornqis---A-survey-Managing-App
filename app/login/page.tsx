import { redirect } from "next/navigation";
import Image from "next/image";
import { userFromCookies } from "@/lib/server/auth";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · VORNQIS" };

export default async function LoginPage() {
  if (await userFromCookies()) redirect("/");
  return (
    <main className="route-enter flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5 text-[15px] font-semibold tracking-[0.12em]">
          <span className="flex h-8 w-9 items-center justify-center rounded-[4px] bg-[#001b43]">
            <Image src="/vornqis-mark.png" alt="" width={34} height={27} className="h-[27px] w-[34px] object-contain" priority />
          </span>
          VORNQIS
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
