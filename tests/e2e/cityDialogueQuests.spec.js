import { test, expect } from "@playwright/test";

test("диалоги: каждый основной talk-этап выбирает правильного NPC", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  const result = await page.evaluate(async () => {
    const c = window.__city;
    const quests = c.campaign
      .context()
      .questDefs.filter((q) => q.kind === "main");
    const checked = [];
    const failed = [];
    for (const quest of quests)
      for (const [stage, def] of quest.stages.entries()) {
        for (const goal of def.goals) {
          if (goal.type !== "talk") continue;
          c.quests.states = { [quest.id]: "active" };
          c.quests.stages = { [quest.id]: stage };
          c.campaign.close(true);
          const opened = c.campaign.talk(goal.target);
          const conversation = c.campaign.dialogue.conversation;
          if (!opened || conversation?.npc !== goal.target)
            failed.push(`${quest.id}/${stage}:${goal.target}`);
          else checked.push(conversation.id);
        }
      }
    c.campaign.close(true);
    return { checked, failed };
  });
  expect(result.failed).toEqual([]);
  expect(new Set(result.checked).size).toBeGreaterThan(20);
  expect(errors).toEqual([]);
});

test("диалоги: каждая побочная история принимается через её автора", async ({
  page,
}) => {
  await page.goto("/?new=1&nb=9&intro=0");
  await page.waitForFunction(() => window.__city?.campaign);
  const result = await page.evaluate(() => {
    const c = window.__city;
    const quests = c.campaign
      .context()
      .questDefs.filter((q) => q.kind === "side");
    const failed = [];
    for (const quest of quests) {
      c.quests.states = { [quest.id]: "available" };
      c.quests.stages = {};
      c.campaign.close(true);
      const opened = c.campaign.talk(quest.giver);
      const conversation = c.campaign.dialogue.conversation;
      const choice = conversation?.choices?.[0];
      if (!opened || !choice) {
        failed.push(quest.id);
        continue;
      }
      c.campaign.choose(choice);
      if (c.quests.states[quest.id] !== "active") failed.push(quest.id);
    }
    return failed;
  });
  expect(result).toEqual([]);
});
