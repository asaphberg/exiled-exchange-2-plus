import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { readZip } from "@/web/build/zip";
import {
  gemDisplayName,
  plannerSlotName,
  plannerToPobBuild,
  readPlannerFile,
  type PlannerBuild,
} from "@/web/build/planner";
import {
  activeStage,
  listStages,
  parseLevelRange,
  parsePobBuild,
  stageForLevel,
} from "@/web/build/pob-build";
import { compareBuilds, gemIdTier } from "@/web/build/compare";

/** Minimal ZIP writer for tests (one deflated and one stored entry). */
function makeZip(files: Array<{ name: string; text: string; store?: boolean }>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const raw = Buffer.from(f.text);
    const data = f.store ? raw : deflateRawSync(raw);
    const name = Buffer.from(f.name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(f.store ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(f.store ? 0 : 8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, eocd]));
}

const EARLY: PlannerBuild = {
  name: "lvl 1-5 - Trap guide",
  ascendancy: "Shadow2",
  skills: [
    {
      id: "Metadata/Items/Gems/SkillGemShrapnelTrap",
      support_skills: [{ id: "Metadata/Items/Gem/SupportGemRearm" }],
    },
  ],
  inventory_slots: [
    { inventory_id: "Weapon1", additional_text: "Clay Trap\n1. 40% increased Physical Damage" },
  ],
  passives: [{ id: "attack_speed25" }, { id: "new_node_1" }],
};

const LATE: PlannerBuild = {
  name: "lvl 6+ - Trap guide",
  ascendancy: "Shadow2",
  skills: [
    {
      id: "Metadata/Items/Gems/SkillGemShrapnelTrap",
      support_skills: [
        { id: "Metadata/Items/Gems/SupportGemPrimalArmamentTwo" },
        { id: "Metadata/Items/Gems/SupportGemBrutality" },
      ],
    },
    {
      id: "Metadata/Items/Gems/SkillGemFreezingMark",
      level_interval: [22, 100],
      support_skills: [],
    },
  ],
  inventory_slots: [
    {
      inventory_id: "Boots1",
      additional_text: "Embossed Boots\n1. 10% increased Movement Speed\n2. +10 to maximum Life",
    },
    { inventory_id: "Helm1", additional_text: "Face Mask", level_interval: [30, 100] },
    { inventory_id: "Flask1", slot_x: 1, additional_text: "Greater Mana Flask" },
  ],
  passives: [{ id: "attack_speed25" }, { id: "trap5" }],
};

const LOOKUPS = {
  gemNames: { SupportGemPrimalArmamentTwo: "Elemental Armament II" },
  treeIds: { attack_speed25: 10364, trap5: 555 },
};

const MINE = `<PathOfBuilding2>
  <Build level="12" className="Shadow" ascendClassName="Infiltrator"/>
  <Skills activeSkillSet="1"><SkillSet id="1">
    <Skill enabled="true">
      <Gem nameSpec="Shrapnel Trap" gemId="Metadata/Items/Gems/SkillGemShrapnelTrap" skillId="ShrapnelTrapPlayer" level="8"/>
      <Gem nameSpec="Elemental Armament I" gemId="Metadata/Items/Gems/SupportGemPrimalArmament" skillId="SupportElementalArmamentPlayer" level="1"/>
    </Skill>
  </SkillSet></Skills>
  <Tree activeSpec="1"><Spec classId="5" ascendClassId="2" nodes="10364,42"/></Tree>
  <Items activeItemSet="1">
    <Item id="3">
Rarity: MAGIC
Embossed Boots of Haste
Implicits: 0
{prefix}10% increased Movement Speed
    </Item>
    <ItemSet id="1"><Slot name="Boots" itemId="3"/></ItemSet>
  </Items>
</PathOfBuilding2>`;

describe("readZip", () => {
  it("reads deflated and stored entries", async () => {
    const zip = makeZip([
      { name: "a.build", text: '{"name":"A"}' },
      { name: "b.txt", text: "hello", store: true },
    ]);
    const entries = await readZip(zip);
    const decode = (d: Uint8Array) => new TextDecoder().decode(d);
    expect(entries.map((e) => [e.name, decode(e.data)])).toEqual([
      ["a.build", '{"name":"A"}'],
      ["b.txt", "hello"],
    ]);
  });
});

describe("build planner files", () => {
  it("reads a ZIP of variants, sorted by level", async () => {
    const zip = makeZip([
      { name: "late.build", text: JSON.stringify(LATE) },
      { name: "early.build", text: JSON.stringify(EARLY) },
    ]);
    const variants = await readPlannerFile("guide.zip", zip);
    expect(variants.map((v) => v.name)).toEqual([EARLY.name, LATE.name]);
  });

  it("names gems from PoB data or from the id", () => {
    expect(gemDisplayName("Metadata/Items/Gems/SupportGemPrimalArmamentTwo", LOOKUPS.gemNames)).toBe(
      "Elemental Armament II",
    );
    expect(gemDisplayName("Metadata/Items/Gems/SkillGemShrapnelTrap", {})).toBe("Shrapnel Trap");
    expect(gemDisplayName("Metadata/Items/Gems/SkillGemHeraldOfIce", {})).toBe("Herald of Ice");
    expect(gemDisplayName("Metadata/Items/Gems/SupportGemMagnifiedEffectThree", {})).toBe(
      "Magnified Effect III",
    );
    expect(gemIdTier("Metadata/Items/Gem/SupportGemPrimalArmamentTwo")).toEqual({
      base: "supportgemprimalarmament",
      tier: 2,
    });
  });

  it("maps slots", () => {
    expect(plannerSlotName("Helm1")).toBe("Helmet");
    expect(plannerSlotName("Weapon2")).toBe("Weapon 1 Swap");
    expect(plannerSlotName("Flask1", 1)).toBe("Flask 2");
    expect(plannerSlotName("Charm1", 2)).toBe("Charm 3");
  });

  it("converts variants into stages with gems, items and tree", () => {
    const guide = plannerToPobBuild([EARLY, LATE], LOOKUPS);
    const stages = listStages(guide);
    expect(stages.map((s) => [s.title, s.levelRange])).toEqual([
      [EARLY.name, [1, 5]],
      [LATE.name, [6, 100]],
    ]);
    expect(stageForLevel(stages, 12)?.title).toBe(LATE.name);
    expect(stageForLevel(stages, 3)?.title).toBe(EARLY.name);
    expect(guide.specs[0]).toMatchObject({ nodes: [10364], unmapped: 1 });
    const boots = guide.items[guide.itemSets[1].slots.Boots];
    expect(boots.base).toBe("Embossed Boots");
    expect(boots.mods.map((m) => m.text)).toEqual([
      "10% increased Movement Speed",
      "+10 to maximum Life",
    ]);
  });

  it("parses level ranges only from level titles", () => {
    expect(parseLevelRange("lvl 52+ concussive")).toEqual([52, 100]);
    expect(parseLevelRange("Act 1-3")).toBeUndefined();
  });
});

describe("compare a character with a planner guide", () => {
  const guide = plannerToPobBuild([EARLY, LATE], LOOKUPS);
  const mine = parsePobBuild(MINE);
  const stage = stageForLevel(listStages(guide), mine.level)!;
  const res = compareBuilds(mine, activeStage(mine), guide, stage);

  it("matches gems by game id and tier", () => {
    const trap = res.skills.find((s) => s.name === "Shrapnel Trap")!;
    expect(trap.status).toBe("ok");
    expect(trap.supports).toEqual([
      expect.objectContaining({ status: "low-tier" }),
      expect.objectContaining({ name: "Brutality", status: "missing" }),
    ]);
  });

  it("marks what the guide only uses later", () => {
    expect(res.skills.find((s) => s.name === "Freezing Mark")!.status).toBe("later");
    expect(res.items.find((i) => i.slot === "Helmet")!.status).toBe("later");
    expect(res.issues.skills).toBe(0);
  });

  it("lists every guide stat of an item with what yours has", () => {
    const boots = res.items.find((i) => i.slot === "Boots")!;
    expect(boots.stats).toEqual([
      { text: "10% increased Movement Speed", have: true },
      { text: "+10 to maximum Life", have: false },
    ]);
    expect(boots.status).toBe("missing-stats");
  });

  it("does not claim a class mismatch the file cannot tell", () => {
    expect(res.tree.sameClass).toBeUndefined();
    expect(res.tree).toMatchObject({ guideNodes: 2, missing: 1, guideUnmapped: 0 });
  });
});
