import { redirect } from "next/navigation";
import { userFromCookies } from "@/lib/server/auth";
import { LoginScreen } from "./login-screen";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · VORNQIS" };

export default async function LoginPage() {
  if (await userFromCookies()) redirect("/");
  return <LoginScreen />;
}
