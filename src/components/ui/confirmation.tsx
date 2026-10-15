"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

function Confirmation({
  message,
  disabled,
  onConfirm,
  onCancel,
}: {
  message: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("confirmation");
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current!;
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    cancelRef.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  const finish = (confirmed: boolean) => {
    if (settled.current || (confirmed && disabled)) return;
    settled.current = true;
    dialogRef.current?.close();
    if (confirmed) onConfirm();
    else onCancel();
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      onCancel={(event) => {
        event.preventDefault();
        finish(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        }
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-gold/60 bg-parchment p-5 text-ink shadow-xl backdrop:bg-ink/50 sm:p-6"
    >
      <h2 id={titleId} className="font-display text-xl text-blood">{t("title")}</h2>
      <p id={messageId} className="mt-3 whitespace-pre-wrap break-words">{message}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button ref={cancelRef} type="button" onClick={() => finish(false)} className="min-h-11 rounded-md border border-ink/30 px-4 py-2 hover:border-blood focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood">
          {t("cancel")}
        </button>
        <button type="button" disabled={disabled} onClick={() => finish(true)} className="min-h-11 rounded-md bg-blood px-4 py-2 font-display text-parchment hover:bg-blood-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood disabled:opacity-40">
          {t("confirm")}
        </button>
      </div>
    </dialog>,
    document.body,
  );
}

export function ConfirmButton({
  message,
  onConfirm,
  children,
  ...props
}: Omit<ComponentProps<"button">, "onClick" | "type"> & {
  type?: "button";
  message: string;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button {...props} type="button" onClick={() => setOpen(true)}>{children}</button>
      {open && (
        <Confirmation
          message={message}
          disabled={props.disabled}
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false);
            onConfirm();
          }}
        />
      )}
    </>
  );
}

export function ConfirmForm({
  message,
  children,
  ...props
}: Omit<ComponentProps<"form">, "onSubmit" | "ref"> & { message: string }) {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const submitter = useRef<HTMLElement | null>(null);
  const approved = useRef(false);
  return (
    <>
      <form
        {...props}
        ref={formRef}
        onSubmit={(event) => {
          if (approved.current) return;
          event.preventDefault();
          submitter.current = (event.nativeEvent as SubmitEvent).submitter;
          setOpen(true);
        }}
      >
        {children}
      </form>
      {open && (
        <Confirmation
          message={message}
          onCancel={() => setOpen(false)}
          onConfirm={() => {
            setOpen(false);
            approved.current = true;
            try {
              formRef.current?.requestSubmit(submitter.current ?? undefined);
            } finally {
              approved.current = false;
            }
          }}
        />
      )}
    </>
  );
}
