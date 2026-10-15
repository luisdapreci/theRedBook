"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useTranslations } from "next-intl";
import type { Saruman } from "@/content/schemas";
import type { CampaignState } from "@/lib/campaign";
import { SKILLS, type SkillId } from "@/rules/constants";
import { Chip } from "@/components/ui/choice";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

/** Hands of the White Wizard for the Loremaster: Saruman's Shadow, the Ruin of Isengard and the Voice of Wisdom. */
export function SarumanPanel({ state, patchState, saruman }: { state: CampaignState; patchState: (p: Partial<CampaignState>) => void; saruman: Saruman }) {
  const t = useTranslations("saruman");
  const ts = useTranslations("terms.skills");
  const patron = state.patrons.includes("saruman");
  const tracking = state.sarumanPace > 0;
  const shadow = state.sarumanShadow;
  const addShadow = (n: number) => patchState({ sarumanShadow: Math.max(0, Math.min(99, shadow + n)) });
  const reached = saruman.stages.filter((s) => s.at <= shadow);
  const next = saruman.stages.find((s) => s.at > shadow);
  const toggleSkill = (s: SkillId) =>
    patchState({ voiceSkills: state.voiceSkills.includes(s) ? state.voiceSkills.filter((x) => x !== s) : [...state.voiceSkills, s].slice(0, 3) });

  return (
    <details className={panel} open={tracking || patron}>
      <summary className="cursor-pointer font-display text-xl">{t("title")}</summary>

      {patron && (
        <div className="mt-2 text-sm">
          <p className="font-semibold">{t("voice")}</p>
          <p className="text-xs text-ink/60">{t("voiceHelp")}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {SKILLS.map((s) => (
              <Chip key={s} selected={state.voiceSkills.includes(s)} disabled={!state.voiceSkills.includes(s) && state.voiceSkills.length >= 3} onClick={() => toggleSkill(s)}>
                {ts(s)}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-2 text-sm">
        <label className="flex items-center gap-1">
          {t("pace")}
          <SearchableSelect className={input} value={state.sarumanPace} onChange={(e) => patchState({ sarumanPace: Number(e.target.value) })}>
            {[0, 3, 2, 1].map((p) => (
              <option key={p} value={p}>
                {t(`paces.${p}` as never)}
              </option>
            ))}
          </SearchableSelect>
        </label>
        {tracking && (
          <>
            <span className="font-display text-lg text-blood">{t("shadow", { shadow })}</span>
            <button type="button" className={btn} onClick={() => addShadow(-1)} aria-label={t("minus")}>
              −1
            </button>
            <button type="button" className={btn} onClick={() => addShadow(1)} aria-label={t("plus")}>
              +1
            </button>
            <button type="button" className={btn} onClick={() => addShadow(state.sarumanPace)}>
              {t("adventureEnds", { pace: state.sarumanPace })}
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-ink/60">{t("paceHelp")}</p>

      {tracking && (
        <>
          <div className="mt-2 text-sm">
            <p className="font-semibold">{t("ruin")}</p>
            {reached.length === 0 && <p className="text-ink/60">{t("noneYet")}</p>}
            <ol className="mt-1 flex flex-col gap-0.5">
              {reached.map((s) => (
                <li key={s.at}>
                  <strong>
                    {s.at}+ {s.name}:
                  </strong>{" "}
                  {s.text}
                </li>
              ))}
            </ol>
            {next && <p className="mt-1 text-ink/60">{t("next", { at: next.at, name: next.name })}</p>}
            <p className="mt-1 text-xs text-ink/60">{t("endings")}</p>
          </div>

          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-ink/70">{t("tallies")}</summary>
            {saruman.tallies.map((a) => (
              <div key={a.adventure} className="mt-1">
                <p className="font-semibold">{a.adventure}</p>
                <ul className="flex flex-col gap-0.5">
                  {a.items.map((item) => (
                    <li key={item.text} className="flex flex-wrap items-center gap-2">
                      <span>{item.text}</span>
                      <button type="button" className={btn} onClick={() => addShadow(item.points)}>
                        +{item.points}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="mt-1 text-xs text-ink/60">{t("source", { page: saruman.source.page })}</p>
          </details>
        </>
      )}
    </details>
  );
}
