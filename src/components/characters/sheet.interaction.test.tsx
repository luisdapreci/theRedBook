// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats, type Character } from "@/rules/character";
import { applyOperation } from "@/rules/operations";
import { CharacterSheet } from "./character-sheet";
import { RollDialog } from "./roll-dialog";
import { encounterSchema, newFoe } from "@/rules/combat";
import { PregenPicker } from "./creation-wizard";
import { getPregens, instantiatePregen } from "@/content/pregens";
import { createPregenCharacter } from "@/app/characters/actions";
import { famousItemSchema } from "@/rules/treasure";
import { SupportPanel } from "./support-panel";
import { grantSupport } from "@/app/campaigns/support-actions";
import { generateCharacterPdf } from "@/lib/character-export/pdf";
import { updateCharacterState } from "@/app/characters/actions";
import { CombatPanel } from "./combat-panel";

const content = getCoreContent();
let stored: Character;

vi.mock("@/app/characters/actions", () => ({
  createCharacterAction: vi.fn(),
  createPregenCharacter: vi.fn().mockResolvedValue({ ok: false }),
  updateCharacterState: vi.fn(async () => ({ ok: true })),
  deleteCharacter: vi.fn(),
  awardPoints: vi.fn(),
  advanceCharacter: vi.fn(),
  runCharacterOperation: vi.fn(async (_id: string, op: never) => {
    const out = applyOperation(content, stored, op);
    if ("error" in out) return { ok: false, error: out.error, events: [] };
    stored = out.character;
    return { ok: true, events: out.events, character: out.character };
  }),
}));

afterEach(cleanup);

vi.mock("@/app/campaigns/encounter-actions", () => ({ runEncounterAction: vi.fn() }));
vi.mock("@/app/campaigns/activity-actions", () => ({ runActivityAction: vi.fn() }));
vi.mock("@/lib/character-export/pdf", () => ({ generateCharacterPdf: vi.fn().mockResolvedValue(new Uint8Array([1])) }));
vi.mock("@/app/campaigns/support-actions", () => ({ grantSupport: vi.fn().mockResolvedValue({ ok: true }), revokeSupport: vi.fn().mockResolvedValue({ ok: true }), listSupport: vi.fn().mockResolvedValue([]), commitSupportedSkill: vi.fn() }));

function setup(patch: (c: Character) => void = () => {}) {
  stored = createCharacter(content, {
    name: "Bell",
    cultureId: "hobbits",
    attributeSet: 0,
    cultureFavouredSkill: "stealth",
    cultureProficiency: "bows",
    extraProficiency: "swords",
    distinctiveFeatures: ["merry", "rustic"],
    callingId: "warden",
    callingFavouredSkills: ["healing", "insight"],
    skillRaises: {},
    proficiencyRaises: {},
    weapons: ["bow", "short-sword"],
    armour: "leather-shirt",
    helm: false,
    shield: null,
    usefulItems: [{ name: "Pipe", skill: "insight" }],
    virtue: { id: "confidence" },
    reward: { id: "keen", target: "bow" },
  });
  patch(stored);
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={stored} content={content} />
    </NextIntlClientProvider>,
  );
}

describe("character sheet interactions", () => {
  it("blocks melee attacks and tasks during opening volleys, but permits an available ranged volley", () => {
    setup((hero) => { hero.gear.weapons = ["short-sword", "bow"]; });
    cleanup();
    const openRoll = vi.fn();
    const encounter = encounterSchema.parse({ instanceId: "00000000-0000-4000-8000-000000000003", foes: [newFoe(content.adversaries[0], "enemy")] });
    const panel = (current: typeof encounter) => <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <CombatPanel characterId="hero" character={stored} derived={deriveStats(content, stored)} content={content} busy={false} run={vi.fn()} openRoll={openRoll}
        active={{ campaignId: "campaign", encounter: current }} party={[]} />
    </NextIntlClientProvider>;
    const rendered = render(panel(encounter));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Attack" }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Seek advantage (BATTLE)" }).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(en.combat.errors.openingVolleys);
    fireEvent.change(screen.getByRole("combobox", { name: "Weapon" }), { target: { value: "bow" } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Attack" }).disabled).toBe(false);
    rendered.rerender(panel({ ...encounter, volleysUsed: { hero: 1 } }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Attack" }).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe(en.combat.errors.volleyLimit);
    rendered.rerender(panel({ ...encounter, round: 1 }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Attack" }).disabled).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Seek advantage (BATTLE)" }).disabled).toBe(false);
    rendered.rerender(panel({ ...encounter, round: 1, mainActions: ["hero"] }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Seek advantage (BATTLE)" }).disabled).toBe(true);
    expect(openRoll).not.toHaveBeenCalled();
  });

  it.each(["openingVolleys", "mainActionUsed", "conflict", "noEncounter"] as const)("shows the server's %s rejection instead of an uncertain save", async (error) => {
    setup();
    cleanup();
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RollDialog character={stored} content={content} onClose={() => {}} onRolled={vi.fn()} onOperation={vi.fn()} onWound={() => {}}
        intent={{ request: { kind: "skill", skill: "battle", task: "battle" }, purpose: { kind: "task", task: "battle" }, label: "Battle" }}
        combat={{ campaignId: "00000000-0000-4000-8000-000000000001", characterId: "00000000-0000-4000-8000-000000000002", encounter: encounterSchema.parse({ instanceId: "00000000-0000-4000-8000-000000000003", round: 1 }) }}
        onCommitTask={vi.fn().mockResolvedValue({ ok: false, error })} />
    </NextIntlClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect((await screen.findByRole("alert")).textContent).toBe(en.combat.errors[error]);
  });

  it.each([undefined, false, true])("only enables spending points during an open Fellowship phase (open: %s)", (open) => {
    setup((c) => {
      c.fellowship = open === undefined ? undefined : {
        id: "test-phase", open, yule: false, skills: [], proficiencies: [],
        rank: false, undertakings: [], completed: [],
      };
    });
    const button = screen.getByRole<HTMLButtonElement>("button", { name: en.advancement.open });
    expect(button.disabled).toBe(!open);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe(String(Boolean(open)));
    if (open) {
      fireEvent.click(screen.getByRole("button", { name: en.advancement.close }));
      expect(button.getAttribute("aria-expanded")).toBe("false");
    }
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "End of session (+3/+3)" }).disabled).toBe(false);
  });

  it.each(["true", "false"])("places the export button and accompanying text at the end of the sheet (enabled: %s)", (enabled) => {
    vi.stubEnv("NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED", enabled);
    try {
      setup();
      const button = screen.getByRole("button", { name: "Export PDF" });
      const exportPanel = button.parentElement!;
      expect(button.closest("header")).toBeNull();
      expect(exportPanel.parentElement!.lastElementChild).toBe(exportPanel);
      expect(within(exportPanel).getByText(enabled === "true" ? en.characterExport.help : en.characterExport.unavailable)).toBeTruthy();
      expect(screen.getByRole("button", { name: en.characters.delete }).compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("exports a pending tracker change without forcing or disrupting autosave", async () => {
    vi.stubEnv("NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED", "true");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:sheet-export"), revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      setup();
      vi.mocked(updateCharacterState).mockClear();
      vi.mocked(generateCharacterPdf).mockClear();
      const endurance = stored.state.endurance - 1;
      fireEvent.click(screen.getByRole("button", { name: "Decrease Endurance" }));
      fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      await vi.waitFor(() => expect(generateCharacterPdf).toHaveBeenCalledOnce());
      expect(vi.mocked(generateCharacterPdf).mock.calls[0][0].text["Current Endurance"].value).toBe(String(endurance));
      expect(updateCharacterState).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(600); });
      expect(updateCharacterState).toHaveBeenCalledWith(expect.any(String), { endurance });
      await act(async () => { await vi.runOnlyPendingTimersAsync(); });
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      click.mockRestore();
    }
  });

  it.each(["en", "es"] as const)("offers the acting hero's support without immediately spending Hope (%s)", async (locale) => {
    setup();
    cleanup();
    const hope = stored.state.hope;
    const campaignId = "00000000-0000-4000-8000-000000000001";
    const characterId = "00000000-0000-4000-8000-000000000002";
    const recipientId = "00000000-0000-4000-8000-000000000003";
    vi.mocked(grantSupport).mockClear();
    render(<NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es} timeZone="UTC">
      <SupportPanel campaignId={campaignId} characterId={characterId} character={stored} party={[{ id: recipientId, name: "Companion" }]} offers={[]} onOffers={() => {}} />
    </NextIntlClientProvider>);
    fireEvent.change(screen.getByRole("combobox", { name: locale === "en" ? "Your supporting skill" : "Tu habilidad de apoyo" }), { target: { value: "stealth" } });
    fireEvent.click(screen.getByRole("button", { name: locale === "en" ? "Offer support (1 Hope on use)" : "Ofrecer apoyo (1 Esperanza al usarlo)" }));
    await screen.findByText(locale === "en" ? "Support offered." : "Apoyo ofrecido.");
    expect(grantSupport).toHaveBeenCalledWith(campaignId, { supporterId: characterId, recipientId, skill: "stealth", recipientSkill: "craft" }, expect.any(String));
    expect(stored.state.hope).toBe(hope);
  });

  it("locks supported Skill previews and retries the same payment before allowing first aid", async () => {
    setup();
    cleanup();
    const campaignId = "00000000-0000-4000-8000-000000000001";
    const characterId = "00000000-0000-4000-8000-000000000002";
    const supporterId = "00000000-0000-4000-8000-000000000003";
    const offerId = "00000000-0000-4000-8000-000000000004";
    const onRolled = vi.fn();
    const onOperation = vi.fn();
    const commit = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RollDialog character={stored} content={content} onClose={() => {}} onRolled={onRolled} onOperation={onOperation} onWound={() => {}}
        intent={{ request: { kind: "skill", skill: "healing" }, purpose: { kind: "firstAid" }, label: "Supported healing", defaults: { spendHope: true, tn: 1 } }}
        support={{ campaignId, characterId, offers: [{ id: offerId, campaign_id: campaignId, supporter_id: supporterId, recipient_id: characterId, skill: "lore", recipient_skill: "healing", granted_by: supporterId, encounter_id: null, round: null, used_by: null, revoked: false, expires_at: new Date(Date.now() + 60000).toISOString(), dice: 2, supporterName: "Companion" }] }} onCommitSupportedSkill={commit} />
    </NextIntlClientProvider>);
    fireEvent.change(screen.getByRole("combobox", { name: "Supporter" }), { target: { value: offerId } });
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(onRolled).not.toHaveBeenCalled();
    expect(onOperation).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Commit supported roll" }));
    await screen.findByRole("alert");
    expect((screen.getByRole("combobox", { name: "Supporter" }) as HTMLSelectElement).disabled).toBe(true);
    const retry = screen.getByRole("button", { name: "Commit supported roll" }) as HTMLButtonElement;
    await waitFor(() => expect(retry.disabled).toBe(false));
    fireEvent.click(retry);
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(2));
    expect(commit.mock.calls[0][1].choices).toMatchObject({ supportId: offerId, supported: true, supportedByFocus: true });
    expect(commit.mock.calls[0][2]).toBe(commit.mock.calls[1][2]);
    expect(onRolled).not.toHaveBeenCalled();
    expect(onOperation).not.toHaveBeenCalled();
  });

  it("keeps unequipped famous gear carried until it is explicitly put away", async () => {
    setup((hero) => { hero.magicalItems = [famousItemSchema.parse({ uid: "carryblade", kind: "famous", name: "Carried Blade", slot: "weapon", baseId: "sword", craftsmanship: "dwarven", qualities: [{ id: "superior-grievous", active: true }] })]; });
    fireEvent.click(screen.getByRole("checkbox", { name: "Wielded or worn" }));
    await waitFor(() => expect(stored.magicalItems[0]).toMatchObject({ carried: true, equipped: false }));
    const carried = screen.getByRole("checkbox", { name: /^Carried$/ }) as HTMLInputElement;
    await waitFor(() => expect(carried.disabled).toBe(false));
    fireEvent.click(carried);
    await waitFor(() => expect(stored.magicalItems[0]).toMatchObject({ carried: false, equipped: false }));
    expect((screen.getByRole("checkbox", { name: "Wielded or worn" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("switches a spear to thrown mode and clears two-handed use in the roll preview", () => {
    setup((hero) => { hero.gear.weapons = ["spear"]; hero.state.stance = "skirmish"; hero.striderMode = true; });
    const twoHanded = screen.getByRole("checkbox", { name: "Two-handed" });
    fireEvent.click(twoHanded);
    fireEvent.change(screen.getByRole("combobox", { name: "Attack mode" }), { target: { value: "thrown" } });
    expect(screen.queryByRole("checkbox", { name: "Two-handed" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    expect(screen.getByRole("dialog").getAttribute("aria-label")).toContain("Thrown");
  });

  it.each(getPregens().map((template) => template.id))("renders the imported character sheet for %s", (id) => {
    stored = instantiatePregen(id)!;
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC" onError={(error) => { throw error; }}>
      <CharacterSheet id="00000000-0000-4000-8000-000000000001" initial={stored} content={content} />
    </NextIntlClientProvider>);
    expect(screen.getAllByText(stored.name).length).toBeGreaterThan(0);
  });

  it.each(["en", "es"] as const)("keeps a failed pregen selection available for retry (%s)", async (locale) => {
    vi.mocked(createPregenCharacter).mockClear();
    render(<NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es} timeZone="UTC" onError={(error) => { throw error; }}>
      <PregenPicker templates={getPregens().map((template) => ({ id: template.id, name: template.name, document: template.document, page: template.source.page, tnBase: template.tnBase ?? 20, notes: template.notes }))} />
    </NextIntlClientProvider>);
    const select = screen.getByRole("combobox", { name: locale === "en" ? "Hero template" : "Plantilla de héroe" }) as HTMLSelectElement;
    const button = screen.getByRole("button", { name: locale === "en" ? "Create hero" : "Crear héroe" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(select.options).toHaveLength(15);
    fireEvent.change(select, { target: { value: "starter-balin" } });
    expect(screen.getByText(getPregens().find((template) => template.id === "starter-balin")!.notes)).toBeTruthy();
    fireEvent.change(select, { target: { value: "starter-drogo" } });
    expect(screen.queryByText(/current Core versions/)).toBeNull();
    fireEvent.click(button);
    await screen.findByRole("alert");
    expect(createPregenCharacter).toHaveBeenCalledWith("starter-drogo");
    expect(select.value).toBe("starter-drogo");
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("automatically records an Eye outside combat without a second manual confirmation", async () => {
    setup((hero) => { hero.striderMode = true; });
    const random = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(((buffer: Uint32Array) => {
      buffer[0] = Math.floor((10.5 / 12) * 2 ** 32);
      return buffer;
    }) as typeof crypto.getRandomValues);
    try {
      fireEvent.click(screen.getByRole("button", { name: /^Travel/ }));
      fireEvent.click(screen.getByRole("button", { name: "Roll" }));
      await waitFor(() => expect(stored.state.eyeAwareness).toBe(1));
      expect(screen.queryByText("An Eye outside combat raises your Eye Awareness by 1.")).toBeNull();
    } finally { random.mockRestore(); }
  });

  it("commits Skirmish escape without exposing damage or Special Damage controls", async () => {
    setup((hero) => { hero.striderMode = true; hero.state.stance = "skirmish"; });
    cleanup();
    const commit = vi.fn().mockResolvedValue({ ok: true });
    const onOperation = vi.fn();
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RollDialog character={stored} content={content} onClose={() => {}} onRolled={vi.fn()} onOperation={onOperation} onWound={() => {}}
        intent={{ request: { kind: "attack", weaponId: "bow", parry: 0, escape: true }, purpose: { kind: "plain" }, label: "Skirmish escape", target: { uid: "goblin", name: "Goblin" }, defaults: { tn: 1 } }}
        combat={{ campaignId: "00000000-0000-4000-8000-000000000001", characterId: "00000000-0000-4000-8000-000000000002", encounter: encounterSchema.parse({ instanceId: "00000000-0000-4000-8000-000000000003", round: 1 }) }} onCommitAttack={commit} />
    </NextIntlClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(screen.queryByRole("button", { name: /Apply .*damage/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /Piercing Blow/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0][1]).toMatchObject({ escape: true, special: { heavy: 0, pierce: false, fend: 0, thrust: [] } });
    expect(onOperation).not.toHaveBeenCalled();
  });

  it("lets a solo hero choose or roll one of a Patron's six quests", () => {
    setup((hero) => { hero.striderMode = true; });
    const quests = within(screen.getByRole("group", { name: "Patron quests" }));
    fireEvent.change(quests.getByRole("combobox", { name: "Patron" }), { target: { value: "gandalf" } });
    fireEvent.change(quests.getByRole("combobox", { name: "Quest number" }), { target: { value: "6" } });
    expect(quests.getByText("Find and rescue an imprisoned ally.")).toBeTruthy();
    fireEvent.click(quests.getByRole("button", { name: "Roll a quest" }));
    const die = Number((quests.getByRole("combobox", { name: "Quest number" }) as HTMLSelectElement).value);
    expect(quests.getByText(content.strider.patronQuests.find((table) => table.patronId === "gandalf")!.rows[die - 1])).toBeTruthy();
  });

  it("keeps task previews free of legacy writes and commits the task with its payment choices", async () => {
    setup((hero) => { hero.state.stance = "open"; });
    cleanup();
    const onRolled = vi.fn();
    const onOperation = vi.fn();
    const commit = vi.fn().mockResolvedValue({ ok: true });
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RollDialog character={stored} content={content} onClose={() => {}} onRolled={onRolled} onOperation={onOperation} onWound={() => {}}
        intent={{ request: { kind: "skill", skill: "enhearten", task: "rally" }, purpose: { kind: "task", task: "rally" }, label: "Rally", defaults: { spendHope: true } }}
        combat={{ campaignId: "00000000-0000-4000-8000-000000000001", characterId: "00000000-0000-4000-8000-000000000002", encounter: encounterSchema.parse({ instanceId: "00000000-0000-4000-8000-000000000003", round: 1 }) }}
        onCommitTask={commit} />
    </NextIntlClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Roll" }));
    expect(onRolled).not.toHaveBeenCalled();
    expect(onOperation).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0][1]).toMatchObject({ task: "rally", choices: { spendHope: true } });
    expect(onOperation).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Roll" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([true, false])("previews without legacy writes and retries locked choices (identified encounter: %s)", async (identified) => {
    setup((hero) => { hero.proficiencies.swords = 1; hero.gear.shield = "buckler"; });
    cleanup();
    const randomValues = [7.5 / 12, 5.5 / 6, 5.5 / 6];
    let cursor = 0;
    const random = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(((buffer: Uint32Array) => {
      buffer[0] = Math.floor((randomValues[cursor++] ?? 0.5) * 2 ** 32);
      return buffer;
    }) as typeof crypto.getRandomValues);
    const onRolled = vi.fn();
    const onOperation = vi.fn();
    const commit = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    const adversary = content.adversaries.find((entry) => entry.id === "goblin-archer")!;
    const encounter = encounterSchema.parse({ instanceId: identified ? "00000000-0000-4000-8000-000000000003" : undefined, round: 1, foes: [newFoe(adversary, "goblin", "Goblin")] });
    try {
      render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RollDialog character={stored} content={content} onClose={() => {}} onRolled={onRolled} onOperation={onOperation} onWound={() => {}}
          intent={{ request: { kind: "attack", weaponId: "short-sword", parry: adversary.parry }, purpose: { kind: "plain" }, label: "Attack", defaults: { spendHope: true, tn: 1 }, target: { uid: "goblin", name: "Goblin" } }}
          combat={{ campaignId: "00000000-0000-4000-8000-000000000001", characterId: "00000000-0000-4000-8000-000000000002", encounter }} onCommitAttack={commit} />
      </NextIntlClientProvider>);
      fireEvent.click(screen.getByRole("button", { name: "Roll" }));
      expect(onRolled).not.toHaveBeenCalled();
      expect(onOperation).not.toHaveBeenCalled();
      if (!identified) return;
      fireEvent.click(screen.getByRole("checkbox", { name: "Piercing Blow (Injury 16)" }));
      fireEvent.change(screen.getByRole("combobox", { name: "Fend Off" }), { target: { value: "1" } });
      fireEvent.click(screen.getByRole("checkbox", { name: "Shield Thrust: Goblin" }));
      expect(screen.getByText("Icons left: 0")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Apply 3 damage" }));
      await screen.findByRole("alert");
      expect((screen.getByRole("combobox", { name: "Fend Off" }) as HTMLSelectElement).disabled).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Apply 3 damage" }));
      await waitFor(() => expect(commit).toHaveBeenCalledTimes(2));
      expect(commit.mock.calls[0][1].special).toEqual({ heavy: 0, pierce: false, fend: 1, thrust: ["goblin"] });
      expect(commit.mock.calls[0][2]).toBe(commit.mock.calls[1][2]);
      expect(onOperation).not.toHaveBeenCalled();
    } finally { random.mockRestore(); }
  });

  it("cannot spend one combat icon on both Pierce and Heavy Blow", () => {
    setup((hero) => { hero.proficiencies.swords = 1; });
    cleanup();
    const rolls = [8.5 / 12, 5.5 / 6];
    let cursor = 0;
    const random = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(((buffer: Uint32Array) => {
      buffer[0] = Math.floor(rolls[cursor++] * 2 ** 32);
      return buffer;
    }) as typeof crypto.getRandomValues);
    const onEncounter = vi.fn();
    try {
      render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <RollDialog intent={{ request: { kind: "attack", weaponId: "short-sword", parry: 0 }, purpose: { kind: "plain" }, label: "Sword attack", defaults: { tn: 1 }, target: { uid: "target", name: "Orc" } }}
            character={stored} content={content} onClose={() => {}} onRolled={() => {}} onOperation={() => {}} onWound={() => {}} onEncounter={onEncounter} />
        </NextIntlClientProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Roll" }));
      const piercing = screen.getByRole("checkbox", { name: "Piercing Blow (Injury 16)" }) as HTMLInputElement;
      expect(piercing.checked).toBe(true);
      expect(screen.getByText("Icons left: 0")).toBeTruthy();
      fireEvent.change(screen.getByRole("combobox", { name: "Heavy Blows" }), { target: { value: "1" } });
      const apply = screen.getByRole("button", { name: "Apply 6 damage" }) as HTMLButtonElement;
      expect(apply.disabled).toBe(true);
      fireEvent.click(apply);
      expect(onEncounter).not.toHaveBeenCalled();
      fireEvent.click(piercing);
      expect(apply.disabled).toBe(false);
      fireEvent.click(apply);
      expect(onEncounter).toHaveBeenCalledWith(expect.objectContaining({ damage: 6, injury: null, weaponInjury: 16, source: "ordinary" }));
    } finally {
      random.mockRestore();
    }
  });

  it("spends Success icons on Special Successes and shares them", () => {
    setup();
    cleanup();
    // Every die shows its highest face: a rune and all 6s.
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues").mockImplementation(((buf: Uint32Array) => {
      buf[0] = Math.floor(0.99 * 2 ** 32);
      return buf;
    }) as typeof crypto.getRandomValues);
    const onAnnounce = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RollDialog
          intent={{ request: { kind: "skill", skill: "stealth" }, purpose: { kind: "plain" }, label: "Stealth" }}
          character={stored}
          content={content}
          onClose={() => {}}
          onRolled={() => {}}
          onOperation={() => {}}
          onWound={() => {}}
          onAnnounce={onAnnounce}
        />
      </NextIntlClientProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "Stealth" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    spy.mockRestore();
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Go quietly" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "+ Make haste" }));
    expect(within(dialog).getByText(/2\/\d+ icons spent/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tell the Company" }));
    expect(onAnnounce).toHaveBeenCalledWith("Stealth", "Go quietly, Make haste");
  });
  it("spends a use of Elbereth Gilthoniel! to roll Inspired", () => {
    setup((c) => {
      c.virtues.push({ id: "elbereth-gilthoniel" });
      c.wisdom = 2;
    });
    cleanup();
    const onOperation = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RollDialog
          intent={{ request: { kind: "skill", skill: "lore" }, purpose: { kind: "plain" }, label: "Lore" }}
          character={stored}
          content={content}
          onClose={() => {}}
          onRolled={() => {}}
          onOperation={onOperation}
          onWound={() => {}}
        />
      </NextIntlClientProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "Lore" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Elbereth Gilthoniel!: Inspired (2 left)" }));
    expect(within(dialog).getByText("Elbereth Gilthoniel!: Inspired")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(onOperation).toHaveBeenCalledWith({ type: "useVirtue", id: "elbereth-gilthoniel" });
  });
  it("heals a Shadow Scar with Adventure points", async () => {
    setup((c) => {
      const phase = applyOperation(content, c, { type: "fellowshipPhase", yule: true, shadowRemoved: 0 });
      if (!("error" in phase)) c.fellowship = phase.character.fellowship;
      c.state.shadowScars = 1;
      c.adventurePoints = 5;
    });
    fireEvent.click(screen.getByRole("button", { name: "Heal Scars (5 AP)" }));
    await waitFor(() => expect(screen.getByText("A Shadow Scar heals.")).toBeTruthy());
    expect(stored.state.shadowScars).toBe(0);
  });
  it("records a council roll in the live council only once", () => {
    setup();
    cleanup();
    const onActivity = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RollDialog
          intent={{ request: { kind: "skill", skill: "courtesy" }, purpose: { kind: "activity", step: "council" }, label: "Interaction roll", defaults: { attitude: 1 } }}
          character={stored}
          content={content}
          onClose={() => {}}
          onRolled={() => {}}
          onOperation={() => {}}
          onWound={() => {}}
          onActivity={onActivity}
        />
      </NextIntlClientProvider>,
    );
    const dialog = screen.getByRole("dialog", { name: "Interaction roll" });
    expect(within(dialog).getByText("Friendly audience: +1d")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(onActivity).toHaveBeenCalledWith("council", { passed: expect.any(Boolean), icons: expect.any(Number) });
    const again = within(dialog).queryByRole("button", { name: /Roll/ });
    if (again) fireEvent.click(again);
    expect(onActivity).toHaveBeenCalledTimes(1);
  });

  it("opens a skill roll, explains modifiers and rolls", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Insight/ }));
    const dialog = screen.getByRole("dialog", { name: "Insight" });
    expect(within(dialog).getByText("Favoured skill")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Useful item"), { target: { value: "0" } });
    expect(within(dialog).getByText("Pipe: +1d")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(within(dialog).getByText(/Total:/)).toBeTruthy();
  });

  it("spends Hope through the roll dialog", async () => {
    setup();
    const hopeBefore = stored.state.hope;
    fireEvent.click(screen.getByRole("button", { name: /Lore/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Spend Hope/ }));
    expect(within(dialog).getByText("Hope: +1d")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    await waitFor(() => expect(stored.state.hope).toBe(hopeBefore - 1));
  });

  it("takes a wound and shows the outcome", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Take a Wound" }));
    await waitFor(() => expect(stored.state.wounded).toBe(true));
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("applies a short rest", async () => {
    setup();
    stored.state.endurance = 3;
    cleanup();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={stored} content={content} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Short rest" }));
    await waitFor(() => expect(stored.state.endurance).toBe(3 + stored.attributes.strength));
    expect(await screen.findByText(/Recovered 3 Endurance/)).toBeTruthy();
  });

  it("runs an attack roll with the attack outcome panel", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/TN = STRENGTH TN/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(within(dialog).getByText(/Hit:|Miss\./)).toBeTruthy();
  });

  it("adds and removes war gear, keeping rewarded items", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Change gear" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Add weapon" }), { target: { value: "spear" } });
    fireEvent.click(screen.getByRole("button", { name: "Add weapon" }));
    await waitFor(() => expect(stored.gear.weapons).toContain("spear"));
    expect((screen.getByRole("button", { name: "Remove Bow" }) as HTMLButtonElement).disabled).toBe(true);
    const remove = screen.getByRole("button", { name: "Remove Short Sword" }) as HTMLButtonElement;
    await waitFor(() => expect(remove.disabled).toBe(false));
    fireEvent.click(remove);
    await waitFor(() => expect(stored.gear.weapons).not.toContain("short-sword"));
  });

  it("records a blessed artefact and uses it on rolls", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Horn of Rohan" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to treasure" }));
    await waitFor(() => expect(stored.magicalItems).toHaveLength(1));
    expect(await screen.findByText(/Horn of Rohan added/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Awe/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Horn of Rohan (Blessing): +2d")).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /Magical success/ })).toBeTruthy();
  });

  it("raises an heir at Yule", async () => {
    setup((c) => {
      const phase = applyOperation(content, c, { type: "fellowshipPhase", yule: true, shadowRemoved: 0 });
      if (!("error" in phase)) c.fellowship = phase.character.fellowship;
      c.adventurePoints = 5;
    });
    fireEvent.change(screen.getByRole("textbox", { name: "Heir's name" }), { target: { value: "Pippin" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Treasure + Adventure points" }), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Raise an Heir (Yule)" }));
    await waitFor(() => expect(stored.heir).toEqual({ name: "Pippin", reserve: 3 }));
    expect(stored.adventurePoints).toBe(2);
    expect((screen.getByRole("button", { name: "Raise an Heir (Yule)" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("offers Strider Mode tools", () => {
    setup((c) => {
      c.striderMode = true;
      c.distinctiveFeatures.push("strider");
    });
    expect(screen.getByText("Strider Mode", { selector: "h2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ask the Telling Table" }));
    expect(screen.getByText(/^(Yes|No)(,| \()/, { selector: "p" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Travel/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Journeying/ }));
    expect(within(dialog).getByText("Strider, journeying: Inspired")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Focus/ })).toBeNull();
  });

  it("chooses a stance and shows its combat task", async () => {
    setup();
    const stances = screen.getByRole("group", { name: "Stance" });
    fireEvent.click(within(stances).getByRole("button", { name: "Forward" }));
    await waitFor(() => expect(stored.state.stance).toBe("forward"));
    expect(await screen.findByRole("button", { name: "Intimidate Foe (AWE)" })).toBeTruthy();
  });

  it("rolls a queued PROTECTION test and resolves it", async () => {
    setup((c) => {
      c.state.pending = [{ kind: "protection", injury: 1, illFavoured: false, deadly: false, poison: false, from: "Orc" }];
    });
    const pending = screen.getByRole("list", { name: "Pending tests" });
    fireEvent.click(within(pending).getByRole("button", { name: "Roll" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(stored.state.pending).toEqual([]));
  });
});
