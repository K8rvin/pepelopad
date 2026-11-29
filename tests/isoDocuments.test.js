import { describe, expect, it } from "vitest";
import { DOCUMENTS, DOCUMENT_BY_CLUE } from "../src/iso/data/documents.js";
import { STORY_OBJECTS } from "../src/iso/data/storyObjects.js";
import { performInteraction } from "../src/iso/systems/interactions.js";
import { createStory } from "../src/iso/systems/story.js";
import { createInventory } from "../src/iso/systems/inventory.js";
import { createQuests, qEvent } from "../src/iso/systems/quests.js";
import { ALL_QUESTS } from "../src/iso/data/quests.js";
import { isSimulationPaused } from "../src/iso/systems/pause.js";

describe("сюжетные документы", () => {
  it("все документы и письмо имеют полный текст и повторное чтение", () => {
    const objects = STORY_OBJECTS.filter(
      (object) => object.kind === "document" || object.id === "keepsake_letter",
    );
    expect(Object.keys(DOCUMENTS)).toHaveLength(objects.length);
    for (const object of objects) {
      const document = DOCUMENTS[object.id];
      expect(document?.title, object.id).toBeTruthy();
      expect(document?.paragraphs.length, object.id).toBeGreaterThanOrEqual(2);
      expect(document.paragraphs.every((text) => text.length > 20)).toBe(true);
      expect(object.repeat, object.id).toBe(true);
      if (object.clue) expect(DOCUMENT_BY_CLUE[object.clue]).toBe(object.id);
    }
  });

  it("повторное чтение не дублирует улику и не продвигает завершённую цель", () => {
    const object = STORY_OBJECTS.find((o) => o.id === "motel_registry");
    object.uses = 0;
    const interactions = { objects: [object] };
    const story = createStory();
    const inv = createInventory(24);
    const quests = createQuests();
    quests.states.m00 = "completed";
    quests.states.m06 = "active";
    quests.stages.m06 = 2;
    const ctx = { story, inv, quests, questDefs: ALL_QUESTS };
    const first = performInteraction(interactions, object, ctx);
    const second = performInteraction(interactions, object, ctx);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(first.commands).toContainEqual({
      type: "readDocument",
      id: object.id,
    });
    expect(second.commands).toContainEqual({
      type: "readDocument",
      id: object.id,
    });
    expect(story.clues).toEqual(["empty_rooms"]);
    expect(object.uses).toBe(2);

    qEvent(quests, ALL_QUESTS, "interact", { target: object.id });
    expect(quests.stages.m06).toBe(3);
    qEvent(quests, ALL_QUESTS, "interact", { target: object.id });
    expect(quests.stages.m06).toBe(3);
    expect(performInteraction(interactions, object, ctx).ok).toBe(true);
    expect(object.uses).toBe(3);
  });

  it("открытый документ приостанавливает мир", () => {
    expect(isSimulationPaused({ documentOpen: true })).toBe(true);
    expect(isSimulationPaused({ documentOpen: false })).toBe(false);
  });
});
