"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/safe-redirect";

/** Completes sign-in for Supabase default email links, which put the session in the URL hash. */
export function HashSessionHandler({ next }: { next: string }) {
  const t = useTranslations("login");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    const hasError = hash.has("error") || hash.has("error_description");
    if (!accessToken && !hasError) return;

    history.replaceState(null, "", window.location.pathname + window.location.search);
    const signedIn =
      accessToken && refreshToken
        ? createClient()
            .auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
            .then(({ error }) => !error)
        : Promise.resolve(false);
    signedIn.then((ok) => (ok ? window.location.replace(safeNextPath(next)) : setFailed(true)));
  }, [next]);

  return failed ? (
    <p role="alert" className="mb-3 text-sm text-blood">
      {t("linkError")}
    </p>
  ) : null;
}
