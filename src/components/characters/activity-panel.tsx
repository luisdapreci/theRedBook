"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ATTRIBUTES, SKILLS_BY_ATTRIBUTE, type SkillId } from "@/rules/constants";
import type { Character } from "@/rules/character";
import { councilDice, coversRole, journeyMode, journeySkill, journeyMiles, hobbitEventCount } from "@/rules/activities";
import type { RollIntent } from "./roll-dialog";
import type { ActiveActivities } from "./use-encounter";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";
const ALL_SKILLS = ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a]);

/** The hero's part in a live journey, council or skill endeavour. */
export function ActivityPanel({ characterId, character, activities, openRoll }: { characterId?: string; character: Character; activities: ActiveActivities | null; openRoll: (i: RollIntent) => void }) {
  const t = useTranslations("activities");
  const tt = useTranslations("terms");
  const [councilSkill, setCouncilSkill] = useState<SkillId>("courtesy");
  const [endeavourSkill, setEndeavourSkill] = useState<SkillId>("athletics");
  const journey = activities?.data.journey;
  const council = activities?.data.council;
  const endeavour = activities?.data.endeavour;
  const mode = journey ? journeyMode(journey) : "core";
  const eventSkill = journey ? journeySkill(journey) : null;
  const ownResult = mode === "hobbit" ? journey?.event?.rolls?.[characterId ?? ""] : journey?.event?.result;
  const participant = Boolean(characterId && journey?.travellers.includes(characterId));
  if (!journey && !council && !endeavour) return null;
  const role = character.journeyRole;

  return (
    <section className={panel} aria-label={t("title")}>
      <h2 className="font-display text-xl">{t("title")}</h2>

      {journey && (
        <div className="mt-2 text-sm">
          <p className="font-semibold">
            {mode === "hobbit" ? t("journey.walkProgress", { miles: journeyMiles(journey), done: journey.log.length, total: hobbitEventCount(journey) }) : t("journey.route", { from: journey.from || "?", to: journey.to || "?", position: journey.position, hexes: journey.hexes })}
          </p>
          {journey.phase === "march" && (
            <p className="mt-1 flex flex-wrap items-center gap-2">
              {(mode === "strider" ? participant : role === "guide") ? (
                <button
                  type="button"
                  className={primary}
                  onClick={() =>
                    openRoll({
                      request: { kind: "skill", skill: "travel" },
                      purpose: { kind: "activity", step: "march" },
                      label: t("journey.marching"),
                      // Moria p. 37: TRAVEL loses (1d) in the Deeps and the Mines.
                      defaults: { journeying: true, situation: mode === "moria" && journey.moria === "deep" ? -1 : undefined },
                    })
                  }
                >
                  {t("journey.marching")}
                </button>
              ) : (
                t("journey.waitingGuide")
              )}
            </p>
          )}
          {journey.phase === "event" && !journey.event && <p className="mt-1">{t("journey.eventComing")}</p>}
          {journey.event && (
            <div className="mt-1">
              <p>
                {t(`journey.events.${journey.event.kind}`)} ({eventSkill ? tt(`skills.${eventSkill}`) : t("journey.noteworthy")})
              </p>
              {journey.event.prompt && <p>{journey.event.prompt}</p>}
              {ownResult ? (
                <p className={ownResult.passed ? "text-green-800" : "text-blood"}>{t(ownResult.passed ? "passed" : "failed")}</p>
              ) : eventSkill && (mode === "strider" || mode === "hobbit" ? participant : coversRole(character, journey.event.role) && (!journey.event.targetId || journey.event.targetId === characterId)) ? (
                <button
                  type="button"
                  className={`${primary} mt-1`}
                  onClick={() =>
                    openRoll({
                      request: { kind: "skill", skill: eventSkill },
                      purpose: { kind: "activity", step: "event" },
                      label: t(`journey.events.${journey.event!.kind}`),
                      defaults: { journeying: true, terrain: mode === "hobbit" ? undefined : journey.event!.terrain === "road" ? 1 : journey.event!.terrain === "hard" ? -1 : undefined },
                    })
                  }
                >
                  {t("journey.faceEvent", { skill: tt(`skills.${eventSkill}`) })}
                </button>
              ) : (
                <p className="text-ink/60">{t(eventSkill ? "journey.notYourRole" : "journey.noteworthy")}</p>
              )}
            </div>
          )}
          {journey.phase === "arrived" && <p className="mt-1">{t(mode === "hobbit" ? "journey.walkArrived" : "journey.arrived")}</p>}
        </div>
      )}

      {council && (
        <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
          <p className="font-semibold">
            {t("council.title")}
            {council.goal && `: ${council.goal}`}
          </p>
          <p>
            {council.introduction
              ? t("council.progress", { successes: council.successes, resistance: council.resistance, attempts: council.attempts, limit: council.timeLimit })
              : t("council.needsIntroduction")}
            {" · "}
            {t(`council.attitudes.${council.attitude}`)}
          </p>
          {council.outcome ? (
            <p className="font-semibold text-blood">{t(`council.outcomes.${council.outcome}`)}</p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <SearchableSelect className={input} value={councilSkill} onChange={(e) => setCouncilSkill(e.target.value as SkillId)} aria-label={t("skill")}>
                {ALL_SKILLS.map((s) => (
                  <option key={s} value={s}>
                    {tt(`skills.${s}`)}
                  </option>
                ))}
              </SearchableSelect>
              <button
                type="button"
                className={primary}
                onClick={() =>
                  openRoll({
                    request: { kind: "skill", skill: councilSkill },
                    purpose: { kind: "activity", step: "council" },
                    label: t(council.introduction ? "council.interaction" : "council.introduction"),
                    defaults: { attitude: councilDice(council, character) || undefined, council: true },
                  })
                }
              >
                {t(council.introduction ? "council.interaction" : "council.introduction")}
              </button>
            </div>
          )}
          {!council.introduction && <p className="text-xs text-ink/60">{t("council.introHelp")}</p>}
        </div>
      )}

      {endeavour && (
        <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
          <p className="font-semibold">
            {t("endeavour.title")}
            {endeavour.goal && `: ${endeavour.goal}`}
          </p>
          <p>
            {t("endeavour.progress", { successes: endeavour.successes, resistance: endeavour.resistance, attempts: endeavour.attempts })}
            {endeavour.timeLimit !== null && ` / ${endeavour.timeLimit}`} · {t(`endeavour.risks.${endeavour.risk}`)}
          </p>
          {endeavour.outcome ? (
            <p className="font-semibold text-blood">{t(`endeavour.outcomes.${endeavour.outcome}`)}</p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <SearchableSelect className={input} value={endeavourSkill} onChange={(e) => setEndeavourSkill(e.target.value as SkillId)} aria-label={t("skill")}>
                {ALL_SKILLS.map((s) => (
                  <option key={s} value={s}>
                    {tt(`skills.${s}`)}
                  </option>
                ))}
              </SearchableSelect>
              <button
                type="button"
                className={primary}
                onClick={() => openRoll({ request: { kind: "skill", skill: endeavourSkill }, purpose: { kind: "activity", step: "endeavour" }, label: t("endeavour.title") })}
              >
                {t("endeavour.roll")}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
