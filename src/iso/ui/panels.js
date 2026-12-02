// DOM-интерфейс: рюкзак (действия по клику на ячейку), обыск, крафт, персонаж.
// Отделён от игрового цикла.
import { ITEMS } from "../data/items.js";
import { MELEE_ITEMS, THROWABLE_ITEMS, GUN_ITEMS } from "../data/weapons.js";
import { RECIPES } from "../data/recipes.js";
import { CONTAINER_NAMES } from "../systems/loot.js";
import { iconHtml } from "../render/icons.js";
import { journalHtml } from "./journal.js";
import {
  SKILLS,
  ATTRS,
  MAX_LEVEL,
  SKILL_XP_BASE,
  ATTR_XP_BASE,
} from "../data/skills.js";
import { xpToNext } from "../systems/skills.js";
import { countItem } from "../systems/inventory.js";
import { craftStatus } from "../systems/craft.js";
import { weaponStats, weaponUpgradeStatus } from "../systems/weaponUpgrades.js";
import { WEAPON_UPGRADES } from "../data/weaponUpgrades.js";
import { EQUIPMENT_SLOTS } from "../systems/equipment.js";
import { professionDef } from "../systems/professions.js";
import { campDef, trustLevel, residents, canAfford } from "../systems/camps.js";
import { TRUST_NAMES, DON_VALUES } from "../data/camps.js";
import { baseCapacity, baseDefense } from "../systems/base.js";
import { BASE_STRUCTURES } from "../data/base.js";

const escapeAttr = (value) =>
  String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;");
const SLOT_NAMES = {
  head: "Голова",
  outer: "Верхняя одежда",
  body: "Одежда тела",
  legs: "Низ",
  gloves: "Перчатки",
  feet: "Обувь",
  accessory: "Аксессуар",
  backpack: "Рюкзак",
};

export function createUI({
  getInventory,
  getPlayer,
  getLootState,
  onTake,
  onTakeAll,
  onUse,
  onEquip,
  getWeapon,
  onSplit,
  onDrop,
  onRepair,
  onUpgrade,
  onCraft,
  canCraft,
  getKnownRecipes,
  getCraftContext,
  getTutorialRecipes,
  onClose,
  getSkills,
  getMods,
  getEquipment,
  getLearning,
  onWear,
  onUnwear,
  onRead,
  onTrunkTake,
  onTrunkPut,
  onCampBuy,
  onCampDonate,
  onCampDeliver,
  onCampBuild,
  onCampService,
  getBase,
  onBaseFound,
  onBaseBuild,
  onBaseTake,
  onBasePut,
  getHome,
  onHomeTake,
  onHomePut,
  getJournal,
  onTrack,
  onReadDocument,
  onOpenMap,
}) {
  const root = document.getElementById("ui");
  let mode = null; // null | 'inv' | 'loot' | 'craft' | 'char' | 'trunk' | 'camp' | 'base' | 'journal' | 'help'
  let lastTab = "inv"; // TAB помнит последнюю вкладку
  let lootTarget = null;
  let trunkCar = null;
  let campTarget = null;
  let ctxSlot = -1; // выбранный слот рюкзака
  let invSort = "none";
  let craftQuery = "";
  let craftAvailable = false;

  function close() {
    mode = null;
    lootTarget = null;
    trunkCar = null;
    campTarget = null;
    ctxSlot = -1;
    root.innerHTML = "";
    root.style.display = "none";
    onClose?.();
  }

  function isOpen() {
    return mode !== null;
  }

  function closeSlotActions() {
    if (ctxSlot < 0) return false;
    ctxSlot = -1;
    render();
    return true;
  }

  root.addEventListener("click", (event) => {
    if (ctxSlot < 0 || event.target.closest(".slot[data-slot], .item-actions"))
      return;
    closeSlotActions();
  });

  // действия предмета по клику на ячейку
  function slotActions(s, i) {
    if (ctxSlot !== i || !s) return "";
    const def = ITEMS[s.id];
    const m = getMods?.();
    const btns = [];
    if (s.id === "can" || s.id === "meal")
      btns.push(
        `<button data-act="use">Съесть${s.id === "can" ? ` (+${40 + (m?.foodBonus ?? 0)} сытости)` : " (+65 сытости)"}</button>`,
      );
    if (s.id === "water")
      btns.push(
        '<button data-act="use">Выпить (+30 стамины, −20 усталости)</button>',
      );
    if (s.id === "medkit")
      btns.push(
        `<button data-act="use">Использовать аптечку (+60 HP)</button>`,
      );
    if (s.id === "meds")
      btns.push(
        `<button data-act="use">Перевязать (+${30 + (m?.healBonus ?? 0)} HP)</button>`,
      );
    if (s.id === "antibiotics")
      btns.push(
        `<button data-act="use">Принять антибиотики (лечит инфекцию)</button>`,
      );
    if (s.id === "torch")
      btns.push(`<button data-act="use">Зажечь / погасить</button>`);
    if (
      MELEE_ITEMS.includes(s.id) ||
      THROWABLE_ITEMS.includes(s.id) ||
      GUN_ITEMS.includes(s.id)
    )
      btns.push(`<button data-act="equip">Взять в руки</button>`);
    if (MELEE_ITEMS.includes(s.id) || GUN_ITEMS.includes(s.id))
      btns.push(`<button data-act="repair">Починить (1 металлолом)</button>`);
    if (def.equipment) btns.push(`<button data-act="wear">Надеть</button>`);
    if (def.publication) btns.push(`<button data-act="read">Читать</button>`);
    if (s.n > 1) btns.push(`<button data-act="split">Разделить стак</button>`);
    if (!def.unique) btns.push(`<button data-act="drop">Выбросить</button>`);
    const isWeapon = [...MELEE_ITEMS, ...GUN_ITEMS].includes(s.id);
    const player = getPlayer?.();
    const weapon = isWeapon ? weaponStats(player, s.id) : null;
    const current = getWeapon?.();
    let comparison = weapon
      ? `<div class="item-compare">Урон ${weapon.dmg} · дистанция ${weapon.range} м · ${
          current === s.id
            ? "сейчас в руках"
            : `сейчас: ${weaponStats(player, current).name} (${weaponStats(player, current).dmg || "—"})`
        }</div>`
      : "";
    const upgrade = WEAPON_UPGRADES[s.id];
    if (weapon && upgrade) {
      const status = weaponUpgradeStatus(
        player,
        s.id,
        getInventory(),
        getCraftContext?.(),
      );
      const installed = !!player?.weaponUpgrades?.[s.id];
      const cost = Object.entries(upgrade.cost)
        .map(([id, n]) => `${ITEMS[id].name} ×${n}`)
        .join(" + ");
      btns.push(
        `<button data-act="upgrade" ${status.ok ? "" : "disabled"} title="${escapeAttr(status.reason || upgrade.desc)}">${installed ? "Модификация установлена" : `Улучшить: ${cost}`}</button>`,
      );
      comparison += `<div class="item-compare">${upgrade.name}: ${upgrade.desc}<br>Действует на все экземпляры этого типа.${installed ? "" : `<br>${status.reason || "Верстак рядом: можно улучшить."}`}</div>`;
    }
    if (def.equipment) {
      const equipped = getEquipment?.().slots[def.equipment.slot];
      const effects = [
        `защита ${Math.round((def.equipment.defense || 0) * 100)}%`,
        `скорость ×${def.equipment.speedK ?? 1}`,
        def.equipment.carrySlots ? `+${def.equipment.carrySlots} слотов` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      comparison = `<div class="item-compare">${effects} · состояние ${s.condition ?? 100}%<br>Надето: ${equipped ? ITEMS[equipped.id].name : "пусто"}</div>`;
    }
    return `<div class="item-actions" data-slot="${i}">
      <div class="item-caption"><span class="item-name">${def.name}</span><span class="item-count">Количество: ${s.n}</span></div>
      ${comparison}<div class="item-buttons">${btns.join("")}</div></div>`;
  }

  function slotHtml(s, i) {
    const sel = ctxSlot === i ? " sel" : "";
    if (!s) return `<div class="slot"></div>`;
    const def = ITEMS[s.id];
    return `<div class="slot${sel}" data-slot="${i}" title="${def.name}">${iconHtml(s.id, 36)}<span class="n">${s.n}</span></div>`;
  }

  function inventoryIndices(inv) {
    const indices = inv.slots.map((_, i) => i);
    if (invSort === "none") return indices;
    return indices.sort((a, b) => {
      const sa = inv.slots[a],
        sb = inv.slots[b];
      if (!sa || !sb) return sa ? -1 : sb ? 1 : a - b;
      const da = ITEMS[sa.id],
        db = ITEMS[sb.id];
      if (invSort === "type") {
        const group = (def) => def.equipment?.slot || def.kind || "supplies";
        const byGroup = group(da).localeCompare(group(db), "ru");
        if (byGroup) return byGroup;
      }
      return da.name.localeCompare(db.name, "ru") || a - b;
    });
  }

  function inventoryTools() {
    return `<div class="inventory-tools"><label>Сортировка <select id="invSort">
      <option value="none" ${invSort === "none" ? "selected" : ""}>по слотам</option>
      <option value="type" ${invSort === "type" ? "selected" : ""}>по типу</option>
      <option value="name" ${invSort === "name" ? "selected" : ""}>по имени</option>
    </select></label></div>`;
  }

  function invPanel() {
    const inv = getInventory();
    return `<div class="panel"><h3>Рюкзак</h3>${inventoryTools()}<div class="grid">${inventoryIndices(
      inv,
    )
      .map((i) => slotHtml(inv.slots[i], i))
      .join("")}</div>
      ${slotActions(inv.slots[ctxSlot], ctxSlot)}
      <div class="hint">клик по предмету — действия · «разделить стак» переносит половину в свободный слот</div></div>`;
  }

  function lootPanel() {
    const inv = getInventory();
    const items = getLootState(lootTarget) || [];
    // взятые слоты остаются null: метка (E) — на первом оставшемся предмете
    const firstLeft = items.findIndex((s) => s);
    const rows = items
      .map((s, i) =>
        s
          ? `<div class="loot-row" data-i="${i}">${iconHtml(s.id, 18)} ${ITEMS[s.id].name} ×${s.n} <button data-i="${i}">${
              i === firstLeft ? "взять (E)" : "взять"
            }</button></div>`
          : "",
      )
      .join("");
    const tn =
      lootTarget.name || CONTAINER_NAMES[lootTarget.kind] || lootTarget.kind;
    const title = tn.charAt(0).toUpperCase() + tn.slice(1);
    return `<div class="panel"><h3>Обыск: ${title}</h3>
      <div class="loot-list">${rows || '<div class="dim">пусто</div>'}</div>
      <button id="takeAll">Взять всё (Space)</button>
      <h3>Рюкзак</h3>${inventoryTools()}<div class="grid">${inventoryIndices(
        inv,
      )
        .map((i) => slotHtml(inv.slots[i], i))
        .join("")}</div>
      ${slotActions(inv.slots[ctxSlot], ctxSlot)}
      <div class="hint">клик по предмету — действия · E — верхняя вещь · Space — всё · Esc — закрыть</div></div>`;
  }

  function craftPanel() {
    const tutorial = getTutorialRecipes?.() || [];
    const inv = getInventory();
    const query = craftQuery.trim().toLocaleLowerCase("ru");
    const recipes = RECIPES.filter((r) => {
      if (craftAvailable && !canCraft(r)) return false;
      if (!query) return true;
      const ids = [r.out.id, ...Object.keys(r.inputs)];
      return [r.name, ...ids.map((id) => ITEMS[id]?.name || id)]
        .join(" ")
        .toLocaleLowerCase("ru")
        .includes(query);
    });
    const rows = recipes
      .map((r) => {
        const status = craftStatus(
          inv,
          r,
          getKnownRecipes?.(),
          getCraftContext?.(),
        );
        const ok = canCraft(r) && status.ok;
        const ins = Object.entries(r.inputs)
          .map(([id, n]) => `${iconHtml(id, 14)} ${n}`)
          .join(" + ");
        const source =
          !getKnownRecipes?.().has(r.id) && r.source
            ? ` Найти: ${ITEMS[r.source]?.name || "тематический журнал"}.`
            : "";
        return `<div class="loot-row ${ok ? "" : "dim"} ${tutorial.includes(r.id) ? "tutorial" : ""}">${iconHtml(r.out.id, 18)} <span>${r.name}<small class="craft-reason">${status.ok ? ins : status.reason + source}</small></span>
          <button class="craft" data-id="${r.id}" ${ok ? "" : "disabled"}>создать</button></div>`;
      })
      .join("");
    return `<div class="panel"><h3>Крафт</h3>${tutorial.length ? '<div class="hint tutorial-hint">Олег: сначала стрелы, затем нож и аптечка. Нажми «создать» на каждой строке.</div>' : ""}
      <div class="craft-tools"><input id="craftSearch" type="search" placeholder="Название или ресурс" value="${escapeAttr(craftQuery)}"><label><input id="craftAvailable" type="checkbox" ${craftAvailable ? "checked" : ""}> только доступные</label></div>
      <div class="loot-list">${rows || '<div class="dim">Ничего не найдено. Попробуй название предмета или ресурса.</div>'}</div>
      <div class="hint">Показаны входы или точная причина отказа · C / Esc — закрыть</div></div>`;
  }

  function charPanel() {
    const S = getSkills();
    const equipment = getEquipment?.();
    const learning = getLearning?.();
    const gear = EQUIPMENT_SLOTS.map((slot) => {
      const item = equipment?.slots[slot];
      return `<button class="equipment-slot" data-unwear="${slot}" ${item ? "" : "disabled"} title="${item ? "Снять" : "Пусто"}">
        <span>${SLOT_NAMES[slot]}</span>${item ? `${iconHtml(item.id, 28)}<b>${ITEMS[item.id].name}</b><small>${item.condition ?? 100}%</small>` : "<b>—</b>"}
      </button>`;
    }).join("");
    const row = (def, st, base, id) => {
      const max = st.level >= MAX_LEVEL;
      const pct = max
        ? 100
        : Math.min(100, Math.floor((st.xp / xpToNext(st.level, base)) * 100));
      const boost = S.skills[id] === st && learning?.boosts[id];
      const boostText = boost
        ? ` Книга: ×${boost.multiplier} на ${Math.ceil(boost.xpBudget)} базового XP (ур. ${boost.minLevel}–${boost.maxLevel}).`
        : "";
      return `<div class="skill-row"><span class="ic">${def.icon}</span><span class="nm">${def.name}</span><span class="lv">${max ? "МАКС" : "ур. " + st.level}</span><span class="bar"><i style="width:${pct}%"></i></span><span class="ds">${def.desc}${boostText}</span></div>`;
    };
    const profession = professionDef(getPlayer?.().profession);
    return `<div class="panel wide"><h3>Профессия: ${profession.name}</h3><div class="hint">${profession.desc}</div><h3>Снаряжение</h3><div class="equipment-grid">${gear}</div>
      <h3>Характеристики</h3>
      ${Object.entries(ATTRS)
        .map(([id, a]) => row(a, S.attrs[id], ATTR_XP_BASE, id))
        .join("")}
      <h3>Навыки</h3>
      ${Object.entries(SKILLS)
        .map(([id, s]) => row(s, S.skills[id], SKILL_XP_BASE, id))
        .join("")}
      <div class="hint">Навыки растут от действий: стрельба, бег, крафт, обыск, вождение, лечение, пережитые ночи. P / Esc — закрыть</div></div>`;
  }

  function trunkPanel() {
    const tr = trunkCar.trunk;
    const inv = getInventory();
    const grid = (slots, side) =>
      slots
        .map((s, i) => {
          if (!s)
            return `<div class="slot" data-side="${side}" data-slot="${i}"></div>`;
          const def = ITEMS[s.id];
          return `<div class="slot" data-side="${side}" data-slot="${i}" title="${def.name}">${iconHtml(s.id, 36)}<span class="n">${s.n}</span></div>`;
        })
        .join("");
    return `<div class="panel wide"><h3>Багажник (${tr.size} слотов)</h3>
      <div class="grid">${grid(tr.slots, "trunk")}</div>
      <h3>Рюкзак</h3><div class="grid">${grid(inv.slots, "inv")}</div>
      <div class="hint">клик по предмету — переложить стак целиком · T / Esc — закрыть</div></div>`;
  }

  function campPanel() {
    const c = campTarget;
    const def = campDef(c);
    const inv = getInventory();
    const lv = trustLevel(c);
    const cost = (ct) =>
      Object.entries(ct || {})
        .map(([id, n]) => `${iconHtml(id, 14)}${n}`)
        .join(" ") || "бесплатно";
    const rows = c.stock
      .map((s, i) => {
        if (s.n <= 0) return "";
        const gate = lv < (s.minTrust || 0);
        const ok = !gate && canAfford(inv, s.cost || {});
        return `<div class="loot-row ${ok ? "" : "dim"}">${iconHtml(s.id, 18)} ${ITEMS[s.id].name} ×${s.n} <span class="dim">(${cost(s.cost)})</span>
        <button data-camp="buy" data-i="${i}" ${ok ? "" : "disabled"}>${gate ? `доверие ${s.minTrust}` : "купить"}</button></div>`;
      })
      .join("");
    const req = c.request;
    const reqHtml = req
      ? `<div class="loot-row">${iconHtml(req.id, 18)} ${ITEMS[req.id].name} ×${req.n} <span class="dim">→ +${req.trust} доверия, ${req.reward.map(([id, n]) => `${iconHtml(id, 14)}${n}`).join(" ")}</span>
        <button data-camp="deliver" ${canAfford(inv, { [req.id]: req.n }) ? "" : "disabled"}>отдать</button></div>`
      : '<div class="dim">Поручений нет — загляни завтра.</div>';
    const don = Object.keys(DON_VALUES)
      .map((id) => {
        const have = countItem(inv, id);
        return `<button data-camp="donate" data-id="${id}" ${have ? "" : "disabled"} title="${ITEMS[id].name}">${iconHtml(id, 16)}+${DON_VALUES[id]}</button>`;
      })
      .join(" ");
    const ups = def.upgrades
      .map((u, i) => {
        const built = c.upgrades.includes(u.id);
        const ok = !built && canAfford(inv, u.cost);
        return `<div class="loot-row ${built || ok ? "" : "dim"}"><span class="nm">${u.name}</span> <span class="dim">${u.desc} (${cost(u.cost)})</span>
        <button data-camp="build" data-i="${i}" ${ok ? "" : "disabled"}>${built ? "построено" : "строить"}</button></div>`;
      })
      .join("");
    const heal = def.upgrades.find((u) => u.service === "heal");
    const healHtml =
      heal && c.upgrades.includes(heal.id)
        ? `<button data-camp="service">Лазарет: +30 HP (раз в день)</button>`
        : "";
    return `<div class="panel wide"><h3>${def.name} · ${TRUST_NAMES[lv]} · ${residents(c)} жит.</h3>
      <div class="hint">${def.npc.lines[0]}</div>
      <h3>Поручение</h3><div class="loot-list">${reqHtml}</div>
      <h3>Торговля (бартер)</h3><div class="loot-list">${rows || '<div class="dim">склад пуст</div>'}</div>
      <h3>Пожертвовать (+доверие)</h3><div class="loot-row">${don}</div>
      <h3>Постройки</h3><div class="loot-list">${ups}</div>
      ${healHtml}
      <div class="hint">доверие ${c.trust} · E / Esc — закрыть</div></div>`;
  }

  function basePanel() {
    const b = getBase();
    const inv = getInventory();
    if (!b.founded)
      return `<div class="panel"><h3>База</h3>
        <div class="hint">Основать базу на этом месте? Нужен открытый газон вне зданий.</div>
        <button data-base="found">Основать базу</button>
        <div class="hint">V / Esc — закрыть</div></div>`;
    const cost = (ct) =>
      Object.entries(ct)
        .map(([id, n]) => `${iconHtml(id, 14)}${n}`)
        .join(" ") || "бесплатно";
    const ups = BASE_STRUCTURES.map((s, i) => {
      const n = b.structures.filter((k) => k === s.id).length;
      const ok = canAfford(inv, s.cost);
      return `<div class="loot-row ${ok ? "" : "dim"}"><span class="nm">${s.name}${n ? ` ×${n}` : ""}</span> <span class="dim">${s.desc} (${cost(s.cost)})</span>
        <button data-base="build" data-i="${i}" ${ok ? "" : "disabled"}>строить</button></div>`;
    }).join("");
    const grid = (slots, side) =>
      slots
        .map((s, i) => {
          if (!s)
            return `<div class="slot" data-side="${side}" data-slot="${i}"></div>`;
          const d = ITEMS[s.id];
          return `<div class="slot" data-side="${side}" data-slot="${i}" title="${d.name}">${iconHtml(s.id, 36)}<span class="n">${s.n}</span></div>`;
        })
        .join("");
    return `<div class="panel wide"><h3>База · жителей ${b.residents}/${baseCapacity(b)} · защита ${baseDefense(b)}</h3>
      <h3>Постройки</h3><div class="loot-list">${ups}</div>
      <h3>Склад базы (${b.storage.size})</h3><div class="grid">${grid(b.storage.slots, "base")}</div>
      <h3>Рюкзак</h3><div class="grid">${grid(inv.slots, "inv")}</div>
      <div class="hint">клик по предмету — переложить · жители приходят при месте и еде · ночью рейд · V / Esc — закрыть</div></div>`;
  }

  function homePanel() {
    const home = getHome();
    const inv = getInventory();
    const grid = (slots, side) =>
      slots
        .map((s, i) => {
          if (!s)
            return `<div class="slot" data-side="${side}" data-slot="${i}"></div>`;
          return `<div class="slot" data-side="${side}" data-slot="${i}" title="${ITEMS[s.id].name}">${iconHtml(s.id, 36)}<span class="n">${s.n}</span></div>`;
        })
        .join("");
    return `<div class="panel wide"><h3>Номер Дэна</h3><div class="j-desc">Личный ящик · кровать · возрождение в мотеле</div><h3>Ящик</h3><div class="grid">${grid(home.storage, "home")}</div><h3>Рюкзак</h3><div class="grid">${grid(inv.slots, "inv")}</div><div class="hint">клик по предмету — переложить · E / Esc — закрыть</div></div>`;
  }

  function journalPanel() {
    return `<div class="panel wide journal">${journalHtml(getJournal())}</div>`;
  }

  const TABS = [
    ["inv", "Рюкзак"],
    ["map", "Карта"],
    ["journal", "Журнал"],
    ["help", "Справка"],
  ];
  function tabBar(active) {
    return `<div class="tabbar">${TABS.map(
      ([k, n]) =>
        `<button data-tab="${k}" class="${k === active ? "sel" : ""}">${n}</button>`,
    ).join("")}</div>`;
  }
  function helpPanel() {
    return `<div class="panel wide"><h3>Справка</h3>
      <div class="menu-controls" style="display:block">
        WASD — движение / руль · Shift — бег (стамина) · ЛКМ — лук / ближний удар / бросок<br>
        E — обыск / сесть / лестница / диалог / сюжетное действие<br>
        В диалоге E / Space / Enter или клик — дальше, 1/2/3 — ответ · в окне лута E — взять верхнюю вещь<br>
        Space — взять всё (в окне лута) · I — рюкзак · C — крафт · P — персонаж<br>
        TAB — панель с вкладками · M — карта · J — журнал · Q — еда · H — бинт (снимает инфекцию)<br>
        T — багажник · F — заправить · Y — ремонт машины деталью · V — база · G — спутник следует / ждёт<br>
        B — разбить окно · E — войти/выйти через разбитое · X — спуск с этажа · 1/2/3/4 — лук/бита/нож/Молотов · R — возрождение · Esc — пауза
      </div>
      <div class="hint">Ставки: голод на нуле и инфекция точат HP; спринт тратит стамину; укус может заразить.</div>
    </div>`;
  }
  function openTab(t) {
    if (t === "map") {
      onOpenMap?.();
      return;
    }
    lastTab = t;
    mode = t;
    ctxSlot = -1;
    render();
  }

  function render() {
    if (!mode) return;
    let html =
      mode === "inv"
        ? invPanel()
        : mode === "craft"
          ? craftPanel()
          : mode === "char"
            ? charPanel()
            : mode === "trunk"
              ? trunkPanel()
              : mode === "camp"
                ? campPanel()
                : mode === "base"
                  ? basePanel()
                  : mode === "home"
                    ? homePanel()
                    : mode === "journal"
                      ? journalPanel()
                      : mode === "help"
                        ? helpPanel()
                        : lootPanel();
    if (mode === "inv" || mode === "journal" || mode === "help")
      html = `<div class="tabwrap">${tabBar(mode)}${html}</div>`;
    root.innerHTML = html;
    root.style.display = "flex";
    root
      .querySelectorAll("button[data-tab]")
      .forEach((b) =>
        b.addEventListener("click", () => openTab(b.dataset.tab)),
      );
    if (mode === "journal") {
      root.querySelectorAll("button[data-track]").forEach((button) =>
        button.addEventListener("click", () => {
          onTrack?.(button.dataset.track);
          render();
        }),
      );
      root.querySelectorAll("button[data-read]").forEach((button) =>
        button.addEventListener("click", () => {
          onReadDocument?.(button.dataset.read);
        }),
      );
    }
    if (mode === "char") {
      root.querySelectorAll("button[data-unwear]").forEach((button) =>
        button.addEventListener("click", () => {
          onUnwear?.(button.dataset.unwear);
          render();
        }),
      );
      return;
    }
    if (mode === "base") {
      root.querySelectorAll("button[data-base]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const a = btn.dataset.base;
          if (a === "found") onBaseFound?.();
          if (a === "build") onBaseBuild?.(Number(btn.dataset.i));
          render();
        }),
      );
      root.querySelectorAll(".slot[data-side]").forEach((el) =>
        el.addEventListener("click", () => {
          const i = Number(el.dataset.slot);
          if (el.dataset.side === "base") onBaseTake?.(i);
          else onBasePut?.(i);
          render();
        }),
      );
      return;
    }
    if (mode === "home") {
      root.querySelectorAll(".slot[data-side]").forEach((el) =>
        el.addEventListener("click", () => {
          const i = Number(el.dataset.slot);
          if (el.dataset.side === "home") onHomeTake?.(i);
          else onHomePut?.(i);
          render();
        }),
      );
      return;
    }
    if (mode === "camp") {
      root.querySelectorAll("button[data-camp]").forEach((b) =>
        b.addEventListener("click", () => {
          const act = b.dataset.camp;
          if (act === "buy") onCampBuy?.(Number(b.dataset.i));
          if (act === "donate") onCampDonate?.(b.dataset.id);
          if (act === "deliver") onCampDeliver?.();
          if (act === "build") onCampBuild?.(Number(b.dataset.i));
          if (act === "service") onCampService?.();
          render();
        }),
      );
      return;
    }
    if (mode === "trunk") {
      root.querySelectorAll(".slot[data-side]").forEach((el) =>
        el.addEventListener("click", () => {
          const i = Number(el.dataset.slot);
          if (el.dataset.side === "trunk") onTrunkTake?.(i);
          else onTrunkPut?.(i);
          render();
        }),
      );
      return;
    }
    root.querySelector("#invSort")?.addEventListener("change", (event) => {
      invSort = event.target.value;
      render();
    });
    root.querySelectorAll(".item-actions button[data-act]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const i = Number(btn.closest(".item-actions").dataset.slot);
        const s = getInventory().slots[i];
        if (s) {
          if (btn.dataset.act === "use") onUse?.(s.id);
          if (btn.dataset.act === "equip") onEquip?.(s.id);
          if (btn.dataset.act === "wear") onWear?.(i);
          if (btn.dataset.act === "read") onRead?.(i);
          if (btn.dataset.act === "split") onSplit?.(i);
          if (btn.dataset.act === "repair") onRepair?.(s.id);
          if (btn.dataset.act === "upgrade") onUpgrade?.(s.id);
          if (btn.dataset.act === "drop") onDrop?.(i);
        }
        ctxSlot = -1;
        render();
      }),
    );
    root.querySelectorAll(".slot[data-slot]:not([data-side])").forEach((el) =>
      el.addEventListener("click", () => {
        const i = Number(el.dataset.slot);
        ctxSlot = ctxSlot === i ? -1 : i;
        render();
      }),
    );
    if (mode === "loot") {
      root.querySelectorAll(".loot-row button:not(.craft)").forEach((b) =>
        b.addEventListener("click", () => {
          onTake(lootTarget, Number(b.dataset.i));
          render();
        }),
      );
      root.querySelector("#takeAll")?.addEventListener("click", () => {
        onTakeAll(lootTarget);
        render();
      });
    }
    if (mode === "craft") {
      root.querySelector("#craftSearch")?.addEventListener("input", (event) => {
        const position = event.target.selectionStart;
        craftQuery = event.target.value;
        render();
        const search = root.querySelector("#craftSearch");
        search?.focus();
        search?.setSelectionRange(position, position);
      });
      root
        .querySelector("#craftAvailable")
        ?.addEventListener("change", (event) => {
          craftAvailable = event.target.checked;
          render();
        });
      root.querySelectorAll("button.craft").forEach((b) =>
        b.addEventListener("click", () => {
          onCraft?.(b.dataset.id);
          render();
        }),
      );
    }
  }

  return {
    close,
    isOpen,
    closeSlotActions,
    render,
    openInventory() {
      mode = "inv";
      lastTab = "inv";
      ctxSlot = -1;
      render();
    },
    openTabLast() {
      openTab(lastTab);
    },
    isLoot() {
      return mode === "loot";
    },
    quickTake() {
      if (mode !== "loot" || !lootTarget) return;
      const items = getLootState(lootTarget) || [];
      const i = items.findIndex((s) => s);
      if (i >= 0) onTake(lootTarget, i);
      render();
    },
    quickAll() {
      if (mode !== "loot" || !lootTarget) return;
      onTakeAll(lootTarget);
      render();
    },
    openLoot(c) {
      mode = "loot";
      lootTarget = c;
      ctxSlot = -1;
      render();
    },
    openCraft() {
      mode = "craft";
      ctxSlot = -1;
      render();
    },
    openCharacter() {
      mode = "char";
      ctxSlot = -1;
      render();
    },
    openTrunk(car) {
      mode = "trunk";
      trunkCar = car;
      ctxSlot = -1;
      render();
    },
    openCamp(camp) {
      mode = "camp";
      campTarget = camp;
      ctxSlot = -1;
      render();
    },
    openBase() {
      mode = "base";
      ctxSlot = -1;
      render();
    },
    openHome() {
      mode = "home";
      ctxSlot = -1;
      render();
    },
    openJournal() {
      mode = "journal";
      lastTab = "journal";
      ctxSlot = -1;
      render();
    },
  };
}
