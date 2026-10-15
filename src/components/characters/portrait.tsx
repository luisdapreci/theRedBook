"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { ConfirmButton } from "@/components/ui/confirmation";

const MAX_SIDE = 480;
const BUCKET = "portraits";

/** Downscale to MAX_SIDE; WebP where the browser can encode it (Safari can't), else JPEG. */
async function encode(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.85));
  const webp = await blob("image/webp");
  if (webp?.type === "image/webp") return webp;
  const jpeg = await blob("image/jpeg");
  if (!jpeg) throw new Error("encode");
  return jpeg;
}

/** The sheet's portrait box: upload, replace or remove the hero's picture (private bucket, signed URLs). */
export function Portrait({ characterId, path, busy, onChange }: { characterId: string; path?: string; busy: boolean; onChange: (path: string | null) => void }) {
  const t = useTranslations("sheet.details");
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "uploading" | "error">("idle");

  useEffect(() => {
    if (!path) return;
    let live = true;
    void createClient()
      .storage.from(BUCKET)
      .createSignedUrl(path, 3600)
      .then(({ data }) => live && setUrl(data?.signedUrl ?? null));
    return () => {
      live = false;
    };
  }, [path]);

  const upload = async (file: File) => {
    setState("uploading");
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("auth");
      const blob = await encode(file);
      const next = `${auth.user.id}/${characterId}-${Date.now()}.${blob.type === "image/webp" ? "webp" : "jpg"}`;
      const { error } = await supabase.storage.from(BUCKET).upload(next, blob, { contentType: blob.type });
      if (error) throw error;
      onChange(next);
      // Best effort: only the uploader can delete their own files.
      if (path) void supabase.storage.from(BUCKET).remove([path]);
      setState("idle");
    } catch {
      setState("error");
    }
  };

  const remove = () => {
    if (!path) return;
    void createClient().storage.from(BUCKET).remove([path]);
    setUrl(null);
    onChange(null);
  };

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy || state === "uploading"}
        className="flex h-32 w-40 items-center justify-center overflow-hidden rounded-sm border-2 border-rubric/70 bg-parchment-light text-xs text-ink/50 hover:border-rubric"
        aria-label={path ? t("changePortrait") : t("addPortrait")}
      >
        {path && url ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed, private URLs
          <img src={url} alt={t("portrait")} className="h-full w-full object-contain" />
        ) : state === "uploading" ? (
          t("uploading")
        ) : (
          t("addPortrait")
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      {state === "error" && <p className="text-xs text-blood">{t("portraitError")}</p>}
      {path && (
        <ConfirmButton type="button" message={t("removePortraitConfirm")} onConfirm={remove} disabled={busy} className="text-xs underline">
          {t("removePortrait")}
        </ConfirmButton>
      )}
    </div>
  );
}
