"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";

export type LoginState = { status: "idle" | "sent" | "invalid" };
export type GoogleLoginState = { status: "idle" | "error" };

export async function signInWithGoogle(_prev: GoogleLoginState, formData: FormData): Promise<GoogleLoginState> {
  let url: string;
  try {
    const origin = (await headers()).get("origin") ?? await siteOrigin();
    const callback = new URL("/auth/callback", origin);
    callback.searchParams.set("next", safeNextPath(String(formData.get("next") ?? "/")));
    callback.searchParams.set("provider", "google");
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callback.toString(),
        skipBrowserRedirect: true,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error || !data.url) return { status: "error" };
    url = data.url;
  } catch {
    return { status: "error" };
  }
  redirect(url);
}

const emailSchema = z.email().max(254);

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!email.success) return { status: "invalid" };

  const next = safeNextPath(String(formData.get("next") ?? "/"));
  const redirectTo = new URL("/auth/callback", await siteOrigin());
  redirectTo.searchParams.set("next", next);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { shouldCreateUser: false, emailRedirectTo: redirectTo.toString() },
  });
  if (error) console.error("signInWithOtp failed:", error.message);

  // Same response whether or not the address is invited, so membership can't be probed.
  return { status: "sent" };
}
