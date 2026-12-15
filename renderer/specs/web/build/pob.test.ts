import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { parseXml } from "@/web/build/xml";
import { buildSiteRawUrl, decodePobCode } from "@/web/build/pob-code";
import {
  activeStage,
  applyRange,
  listStages,
  parsePobBuild,
  parsePobItem,
  statKey,
} from "@/web/build/pob-build";
import { compareBuilds, supportTier } from "@/web/build/compare";

const GUIDE = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
  <Build level="90" className="Ranger" ascendClassName="Deadeye" mainSocketGroup="1">
    <PlayerStat stat="Life" value="4200"/>
    <PlayerStat stat="FireResist" value="75"/>
    <PlayerStat stat="TotalDPS" value="150000.5"/>
  </Build>
  <Skills activeSkillSet="2">
    <SkillSet id="1" title="Act 1-3">
      <Skill enabled="true" slot="Weapon 1" label="">
        <Gem nameSpec="Lightning Arrow" skillId="LightningArrowPlayer" level="5" quality="0" enabled="true"/>
      </Skill>
    </SkillSet>
    <SkillSet id="2" title="Endgame">
      <Skill enabled="true" slot="Weapon 1" label="">
        <Gem nameSpec="Lightning Arrow" skillId="LightningArrowPlayer" level="20" quality="20" enabled="true"/>
        <Gem nameSpec="Pierce" skillId="SupportPiercePlayer" level="1" quality="0" enabled="true"/>
        <Gem nameSpec="Lightning Penetration" skillId="SupportLightningPenetrationPlayer" level="1" quality="0" enabled="true"/>
      </Skill>
      <Skill enabled="true" slot="" label="">
        <Gem nameSpec="Herald of Thunder" skillId="HeraldOfThunderPlayer" level="18" quality="0" enabled="true"/>
      </Skill>
    </SkillSet>
  </Skills>
  <Tree activeSpec="2">
    <Spec title="Act 1-3" classId="2" ascendClassId="1" nodes="1,2,3"/>
    <Spec title="Endgame" classId="2" ascendClassId="1" nodes="1,2,3,4,5"/>
  </Tree>
  <Items activeItemSet="2">
    <Item id="1">
Rarity: RARE
Doom Stride
Lattice Sandals
Item Level: 81
Quality: 20
LevelReq: 65
Implicits: 0
{prefix}{range:1}+(60-80) to maximum Life
{suffix}+35% to Lightning Resistance
{prefix}30% increased Movement Speed
    </Item>
    <Item id="2">
Rarity: UNIQUE
Hyrri&apos;s Ire
Zenith Vest
Implicits: 0
+10% to all Elemental Resistances
Corrupted
    </Item>
    <ItemSet id="1" title="Act 1-3"><Slot name="Boots" itemId="1"/></ItemSet>
    <ItemSet id="2" title="Endgame"><Slot name="Boots" itemId="1"/><Slot name="Body Armour" itemId="2"/></ItemSet>
  </Items>
  <Notes>Follow the guide &amp; have fun</Notes>
</PathOfBuilding2>`;

const MINE = `<PathOfBuilding2>
  <Build level="72" className="Ranger" ascendClassName="Deadeye">
    <PlayerStat stat="Life" value="2100"/>
    <PlayerStat stat="FireResist" value="40"/>
  </Build>
  <Skills activeSkillSet="1">
    <SkillSet id="1" title="">
      <Skill enabled="true" slot="Weapon 1">
        <Gem nameSpec="Lightning Arrow" skillId="LightningArrowPlayer" level="16" quality="0" enabled="true"/>
        <Gem nameSpec="Pierce" skillId="SupportPiercePlayer" level="1" quality="0" enabled="true"/>
        <Gem nameSpec="Martial Tempo" skillId="SupportMartialTempoPlayer" level="1" quality="0" enabled="true"/>
      </Skill>
      <Skill enabled="true" slot="">
        <Gem nameSpec="Escape Shot" skillId="EscapeShotPlayer" level="10" quality="0" enabled="true"/>
      </Skill>
    </SkillSet>
  </Skills>
  <Tree activeSpec="1"><Spec title="" classId="2" ascendClassId="1" nodes="1,2,9"/></Tree>
  <Items activeItemSet="1">
    <Item id="7">
Rarity: RARE
Gale Trail
Lattice Sandals
Implicits: 0
{prefix}+55 to maximum Life
{suffix}+20% to Fire Resistance
    </Item>
    <ItemSet id="1" title=""><Slot name="Boots" itemId="7"/></ItemSet>
  </Items>
</PathOfBuilding2>`;

describe("xml", () => {
  it("reads attributes, text and entities", () => {
    const doc = parseXml('<a x="1&amp;2"><b>hi &lt;3</b><c y="2"/></a>');
    const a = doc.children[0];
    expect(a.attrs.x).toBe("1&2");
    expect(a.children[0].text).toBe("hi <3");
    expect(a.children[1].attrs.y).toBe("2");
  });
});

describe("pob code", () => {
  it("decodes base64url zlib codes", async () => {
    const code = deflateSync(Buffer.from(GUIDE))
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    expect(await decodePobCode(code)).toBe(GUIDE);
  });

  it("maps build site links to raw URLs", () => {
    expect(buildSiteRawUrl("https://pobb.in/AbC_12-x")).toBe("pobb.in/pob/AbC_12-x");
    expect(buildSiteRawUrl("https://poe.ninja/poe2/pob/1a2b")).toBe(
      "poe.ninja/poe2/pob/raw/1a2b",
    );
    expect(buildSiteRawUrl("https://example.com/x")).toBeUndefined();
  });
});

describe("pob build", () => {
  const guide = parsePobBuild(GUIDE);

  it("reads build info and calculated stats", () => {
    expect(guide.className).toBe("Ranger");
    expect(guide.ascendClassName).toBe("Deadeye");
    expect(guide.level).toBe(90);
    expect(guide.stats.Life).toBe(4200);
    expect(guide.stats.TotalDPS).toBeCloseTo(150000.5);
    expect(guide.notes).toBe("Follow the guide & have fun");
  });

  it("reads gems and marks supports", () => {
    const endgame = guide.skillSets.find((s) => s.title === "Endgame")!;
    expect(endgame.groups[0].gems.map((g) => [g.name, g.isSupport])).toEqual([
      ["Lightning Arrow", false],
      ["Pierce", true],
      ["Lightning Penetration", true],
    ]);
  });

  it("reads items, affixes and ranges", () => {
    const boots = guide.items["1"];
    expect(boots.rarity).toBe("RARE");
    expect(boots.name).toBe("Doom Stride");
    expect(boots.base).toBe("Lattice Sandals");
    expect(boots.mods[0]).toMatchObject({
      text: "+80 to maximum Life",
      key: "# to maximum life",
      affix: "prefix",
    });
    const vest = guide.items["2"];
    expect(vest.name).toBe("Hyrri's Ire");
    expect(vest.corrupted).toBe(true);
  });

  it("lists guide stages by title", () => {
    expect(listStages(guide).map((s) => s.title)).toEqual(["Act 1-3", "Endgame"]);
    expect(listStages(guide)[1]).toMatchObject({
      skillSetId: "2",
      itemSetId: "2",
      specId: "2",
    });
  });

  it("helpers", () => {
    expect(applyRange("+(60-80) to Life", 0.25)).toBe("+65 to Life");
    expect(statKey("+(60-80) to maximum Life")).toBe("# to maximum life");
    expect(statKey("Adds 3 to 5.5 Fire Damage")).toBe("adds # to # fire damage");
    expect(parsePobItem("x", "not an item")).toBeUndefined();
  });
});

describe("compareBuilds", () => {
  const guide = parsePobBuild(GUIDE);
  const mine = parsePobBuild(MINE);
  const endgame = listStages(guide).find((s) => s.title === "Endgame")!;
  const res = compareBuilds(mine, activeStage(mine), guide, endgame);

  it("finds gem level, missing and extra supports, missing skills", () => {
    const arrow = res.skills.find((s) => s.name === "Lightning Arrow")!;
    expect(arrow.status).toBe("low-level");
    expect(arrow.supports).toEqual([
      expect.objectContaining({ name: "Pierce", status: "ok" }),
      expect.objectContaining({ name: "Lightning Penetration", status: "missing" }),
      expect.objectContaining({ name: "Martial Tempo", status: "extra" }),
    ]);
    expect(res.skills.find((s) => s.name === "Herald of Thunder")!.status).toBe(
      "missing",
    );
    expect(res.extraSkills).toEqual(["Escape Shot"]);
  });

  it("compares items per slot", () => {
    const boots = res.items.find((i) => i.slot === "Boots")!;
    expect(boots.status).toBe("missing-stats");
    expect(boots.missingStats).toEqual([
      "+35% to Lightning Resistance",
      "30% increased Movement Speed",
    ]);
    expect(res.items.find((i) => i.slot === "Body Armour")!.status).toBe("missing");
  });

  it("compares tree and stats", () => {
    expect(res.tree).toMatchObject({ missing: 3, extra: 1, sameClass: true });
    expect(res.stats.find((s) => s.stat === "Life")).toEqual({
      stat: "Life",
      mine: 2100,
      guide: 4200,
    });
    expect(res.issues).toEqual({
      skills: 1,
      gemLevels: 1,
      supports: 1,
      items: 2,
      tree: 3,
    });
  });
});

describe("support tiers and stages", () => {
  it("reads support tiers", () => {
    expect(supportTier("Rapid Attacks III")).toEqual({ base: "rapid attacks", tier: 3 });
    expect(supportTier("Pierce")).toEqual({ base: "pierce", tier: 1 });
  });

  it("counts a higher tier as ok and a lower tier as low-tier", () => {
    const guide = parsePobBuild(
      GUIDE.replace('nameSpec="Pierce"', 'nameSpec="Pierce II"'),
    );
    const mineUp = parsePobBuild(MINE.replace('nameSpec="Pierce"', 'nameSpec="Pierce III"'));
    const mineDown = parsePobBuild(MINE.replace('nameSpec="Pierce"', 'nameSpec="Pierce I"'));
    const stage = listStages(guide).find((s) => s.title === "Endgame")!;
    const up = compareBuilds(mineUp, activeStage(mineUp), guide, stage);
    const down = compareBuilds(mineDown, activeStage(mineDown), guide, stage);
    const find = (r: typeof up) =>
      r.skills.find((x) => x.name === "Lightning Arrow")!.supports[0];
    expect(find(up)).toMatchObject({ status: "ok", name: "Pierce II → Pierce III" });
    expect(find(down)).toMatchObject({ status: "low-tier" });
  });

  it("keeps the previous stage's sets when a stage has only a tree", () => {
    const withExtraTree = GUIDE.replace(
      '<Spec title="Endgame" classId="2" ascendClassId="1" nodes="1,2,3,4,5"/>',
      '<Spec title="Endgame" classId="2" ascendClassId="1" nodes="1,2,3,4,5"/><Spec title="Maps" classId="2" ascendClassId="1" nodes="1,2,3,4,5,6"/>',
    );
    const stages = listStages(parsePobBuild(withExtraTree));
    expect(stages.map((s) => s.title)).toEqual(["Act 1-3", "Endgame", "Maps"]);
    expect(stages[2]).toMatchObject({ skillSetId: "2", itemSetId: "2", specId: "3" });
  });
});

describe("skills granted by items", () => {
  it("reads them from the item text and compares them like gems", async () => {
    const { parsePobItem } = await import("@/web/build/pob-build");
    const bow = parsePobItem(
      "1",
      [
        "Rarity: UNIQUE",
        "The Flame of Hope",
        "Tribal Bow",
        "Item Level: 80",
        "Grants Skill: Level 13 Blazing Vortex",
        "Implicits: 0",
        "+60% increased Physical Damage",
      ].join("\n"),
    )!;
    expect(bow.grantedSkills).toEqual([{ name: "Blazing Vortex", level: 13 }]);
    expect(bow.mods.map((m) => m.text)).toEqual(["+60% increased Physical Damage"]);
  });
});
