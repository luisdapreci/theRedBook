"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useRollMode, type RollMode } from "@/lib/use-roll-mode";
import { enterTest, EYE, GANDALF, rollTest, validFaces, type AskDice, type DiceFaces, type DiceRequest, type RollOptions, type RollResult } from "@/rules/dice";
import { FeatDie } from "./die-face";

class Cancelled extends Error {}
type Pending = { id: number; context: string | undefined; request: DiceRequest; resolve: (faces: DiceFaces) => void; reject: (error: Error) => void };

export function useRollInput(context: unknown = null) {
  const t = useTranslations("dice");
  const preference = useRollMode();
  const [override, setOverride] = useState<RollMode | null>(null);
  const mode = override ?? preference.mode;
  const [draft, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState(false);
  const active = useRef<{ cancelled: boolean; pending?: Pending } | null>(null);
  const sequence = useRef(0);
  const contextKey = JSON.stringify(context);
  const pending = draft?.context === contextKey ? draft : null;
  const cancel = () => {
    if (active.current) {
      active.current.cancelled = true;
      active.current.pending?.reject(new Cancelled());
      active.current = null;
    }
    setPending(null);
  };
  useEffect(() => () => {
    if (active.current) {
      active.current.cancelled = true;
      active.current.pending?.reject(new Cancelled());
      active.current = null;
    }
  }, [contextKey]);

  const run = <T,>(automatic: () => T, physical: (ask: AskDice) => Promise<T>, complete: (value: T, mode: RollMode) => void, selectedMode = mode) => {
    if (active.current) return;
    setPending(null);
    setError(false);
    if (selectedMode === "automatic") {
      complete(automatic(), selectedMode);
      setOverride(null);
      return;
    }
    const session = { cancelled: false, pending: undefined as Pending | undefined };
    active.current = session;
    const ask: AskDice = (request) => {
      if (session.cancelled) return Promise.reject(new Cancelled());
      return new Promise((resolve, reject) => {
        const step = { id: ++sequence.current, context: contextKey, request, resolve, reject };
        session.pending = step;
        setPending(step);
      });
    };
    void physical(ask).then((value) => {
      if (session.cancelled) return;
      active.current = null;
      setPending(null);
      complete(value, "physical");
      setOverride(null);
    }).catch((cause: unknown) => {
      if (cause instanceof Cancelled) return;
      console.error("Physical dice calculation failed", cause);
      active.current = null;
      setPending(null);
      setError(true);
    });
  };

  const controls = (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label className="flex items-center gap-2">
        {t("input.mode")}
        <SearchableSelect aria-label={t("input.mode")} value={mode} disabled={Boolean(pending)} onChange={(event) => setOverride(event.target.value === "physical" ? "physical" : "automatic")} className="h-10 rounded border border-ink/30 bg-parchment-light px-2">
          <option value="automatic">{t("input.automatic")}</option>
          <option value="physical">{t("input.physical")}</option>
        </SearchableSelect>
      </label>
      <button type="button" disabled={Boolean(pending)} className="text-xs underline disabled:opacity-40" onClick={() => { preference.remember(mode); setOverride(null); }}>{t("input.remember")}</button>
      {preference.unavailable && <p role="status" className="w-full text-blood">{t("input.storage")}</p>}
      {error && <p role="alert" className="w-full text-blood">{t("input.error")}</p>}
      {draft && draft.context !== contextKey && <p role="alert" className="w-full text-blood">{t("input.changed")}</p>}
    </div>
  );
  return {
    mode, controls, run,
    test: (options: RollOptions, complete: (result: RollResult, mode: RollMode) => void, selectedMode = mode) => run(() => rollTest(options), (ask) => enterTest(options, ask), complete, selectedMode),
    dialog: pending && <FaceEntry key={pending.id} request={pending.request} onCancel={cancel} onConfirm={(faces) => {
      if (!active.current || active.current.cancelled || active.current.pending !== pending) { cancel(); return; }
      active.current.pending = undefined;
      setPending(null);
      pending.resolve(faces);
    }} />,
  };
}

function FaceEntry({ request, onCancel, onConfirm }: { request: DiceRequest; onCancel: () => void; onConfirm: (faces: DiceFaces) => void }) {
  const t = useTranslations("dice");
  const tc = useTranslations("confirmation");
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const settled = useRef(false);
  const [feat, setFeat] = useState<string[]>(Array(request.feat ?? 0).fill(""));
  const [success, setSuccess] = useState<string[]>(Array(request.success ?? 0).fill(""));
  const valid = feat.every(Boolean) && success.every(Boolean)
    && validFaces(feat.map(Number), request.feat ?? 0, 12) && validFaces(success.map(Number), request.success ?? 0, 6);
  useEffect(() => {
    const node = dialog.current!;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      node.close();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const finish = (confirm: boolean) => {
    if (settled.current || (confirm && !valid)) return;
    settled.current = true;
    if (confirm) onConfirm({ featDice: request.fixedFeat ? [request.fixedFeat] : feat.map(Number), successDice: success.map(Number) });
    else onCancel();
  };
  return createPortal(
    <dialog ref={dialog} aria-labelledby={id} aria-describedby={`${id}-help`} aria-modal="true"
      onCancel={(event) => { event.preventDefault(); finish(false); }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(false); } }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-gold bg-parchment p-4 text-ink shadow-xl backdrop:bg-ink/50">
      <h2 id={id} className="font-display text-xl text-blood">{t("input.physical")}</h2>
      <p id={`${id}-help`} className="my-2 text-sm">{t("input.help")}</p>
      {request.label && <p className="font-semibold">{request.label}</p>}
      {request.duplicate && <p role="status" className="text-sm text-blood">{t("input.duplicate")}</p>}
      {request.fixedFeat && <p className="flex items-center gap-2 text-sm">{t("input.fixed")} <FeatDie face={request.fixedFeat} /></p>}
      <table className="my-3 w-full text-sm">
        <caption className="sr-only">{t("input.faces")}</caption>
        <tbody>
          {([["feat", feat, setFeat, 12], ["success", success, setSuccess, 6]] as const).flatMap(([kind, values, set, sides]) => values.map((value, index) => (
            <tr key={`${kind}${index}`}>
              <th scope="row" className="py-1 pr-3 text-left"><label htmlFor={`${id}-${kind}-${index}`}>{t(`input.${kind}`, { n: index + 1 })}</label></th>
              <td className="py-1"><SearchableSelect id={`${id}-${kind}-${index}`} value={value} onChange={(event) => set(values.map((old, i) => i === index ? event.target.value : old))} className="h-11 w-full rounded border border-ink/30 bg-white/70 px-2">
                <option value="">{t("input.choose")}</option>
                {Array.from({ length: sides }, (_, i) => i + 1).map((face) => <option key={face} value={face}>
                  {kind === "feat" && face === EYE ? t("eye") : kind === "feat" && face === GANDALF ? t("gandalf") : kind === "success" && face === 6 ? `6 - ${t("successIcon")}` : face}
                </option>)}
              </SearchableSelect></td>
            </tr>
          )))}
        </tbody>
      </table>
      {!valid && <p role="status" className="text-sm text-blood">{t("input.required")}</p>}
      <div className="mt-4 flex justify-end gap-3">
        <button type="button" className="min-h-11 rounded border border-ink/30 px-4" onClick={() => finish(false)}>{tc("cancel")}</button>
        <button type="button" disabled={!valid} className="min-h-11 rounded bg-blood px-4 text-parchment disabled:opacity-40" onClick={() => finish(true)}>{t("input.calculate")}</button>
      </div>
    </dialog>, document.body,
  );
}
