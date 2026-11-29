import { describe, expect, it } from "vitest";
import { ALL_QUESTS } from "../src/iso/data/quests.js";
import { DIALOGUES } from "../src/iso/data/dialogues.js";

function mainStageMatches(when, id, stage) {
  if (!when) return false;
  if (when.main === id && when.stage === stage) return true;
  return (when.any || []).some((part) => mainStageMatches(part, id, stage));
}

describe("связь квестов и диалогов", () => {
  it("каждый основной talk-этап имеет диалог нужного NPC на том же этапе", () => {
    for (const quest of ALL_QUESTS.filter((q) => q.kind === "main"))
      quest.stages.forEach((stage, stageIndex) => {
        for (const goal of stage.goals) {
          if (goal.type !== "talk") continue;
          expect(
            DIALOGUES.some(
              (dialogue) =>
                dialogue.npc === goal.target &&
                mainStageMatches(dialogue.when, quest.id, stageIndex),
            ),
            `${quest.id}/${stageIndex}: ${goal.target}`,
          ).toBe(true);
        }
      });
  });

  it("каждая побочная миссия выдаётся её giver и имеет диалоги для talk-завершений", () => {
    for (const quest of ALL_QUESTS.filter((q) => q.kind === "side")) {
      expect(
        DIALOGUES.some(
          (dialogue) =>
            dialogue.npc === quest.giver &&
            dialogue.when?.sideAvailable === quest.id &&
            dialogue.choices?.some(
              (choice) => choice.effects?.startQuest === quest.id,
            ),
        ),
        quest.id,
      ).toBe(true);
      quest.stages.forEach((stage, stageIndex) => {
        for (const goal of stage.goals) {
          if (goal.type !== "talk") continue;
          expect(
            DIALOGUES.some(
              (dialogue) =>
                dialogue.npc === goal.target &&
                dialogue.when?.side === quest.id &&
                dialogue.when?.stage === stageIndex,
            ),
            `${quest.id}/${stageIndex}: ${goal.target}`,
          ).toBe(true);
        }
      });
    }
  });

  it("получение записей Нины не выдаёт несвязанное недоставленное письмо", () => {
    const dialogue = DIALOGUES.find((d) => d.id === "nina_m11");
    expect(dialogue.choices[0].effects.flag).toBe("nina_notes");
    expect(dialogue.choices[0].effects.clue).toBeUndefined();
  });
});
