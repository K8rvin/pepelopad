export const ENCOUNTER_CARDS = [
  {
    id: "locked_survivor",
    name: "Голос из кладовой",
    weight: 1.2,
    cooldown: 240,
    when: {
      districts: ["residential", "suburb"],
      time: { from: 6, to: 22 },
      questDone: "m01",
    },
    spawn: [
      {
        kind: "npc",
        id: "survivor",
        name: "Запертый выживший",
        npcType: "survivor",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "pantry_door",
        name: "Дверь кладовой",
        objectType: "locked_door",
        at: [1, 0],
      },
      {
        kind: "zombie",
        id: "walker",
        zombieType: "walker",
        at: [-3, 2],
      },
    ],
    dialogue: {
      title: "Голос из кладовой",
      lines: [
        "Выживший: «Замок заело. Я слышу тебя, только не уходи. Здесь ещё кто-то скребётся снаружи.»",
        "Дверь можно подделать, но инструмент после этого придётся выбросить. Удар лома слышен далеко.",
      ],
      choices: [
        {
          id: "pick_lock",
          text: "Подделать замок. (−1 металлолом)",
          risk: "Работа займёт время и привлечёт двух ходячих.",
          effects: {
            takeItems: { scrap: 1 },
            items: [["can", 1]],
            flag: "enc_locked_survivor_rescued",
            trust: { camp: "park", n: 5 },
            follow: "survivor",
            message:
              "Замок поддался. Выживший идёт за тобой, но шаги уже близко.",
            spawn: [
              {
                kind: "zombie",
                id: "lock_walker_a",
                zombieType: "walker",
                at: [-5, 3],
              },
              {
                kind: "zombie",
                id: "lock_walker_b",
                zombieType: "walker",
                at: [4, -4],
              },
            ],
          },
        },
        {
          id: "break_door",
          text: "Выбить дверь и бежать.",
          risk: "Грохот привлечёт трёх зомби; выживший пострадает от вашей поспешности.",
          effects: {
            flag: "enc_locked_survivor_forced",
            trust: { camp: "park", n: 2 },
            follow: "survivor",
            message:
              "Дверь слетела с петель. Теперь важнее успеть уйти, а не обыскать дом.",
            spawn: [
              {
                kind: "zombie",
                id: "break_runner",
                zombieType: "runner",
                at: [5, 2],
              },
              {
                kind: "zombie",
                id: "break_walker_a",
                zombieType: "walker",
                at: [-5, 3],
              },
              {
                kind: "zombie",
                id: "break_walker_b",
                zombieType: "walker",
                at: [1, -5],
              },
            ],
          },
        },
        {
          id: "leave_locked",
          text: "«Я вернусь с инструментом». Уйти.",
          risk: "Выживший останется заперт, а место запомнится как нерешённая угроза.",
          effects: {
            flag: "enc_locked_survivor_left",
            message:
              "Стук в дверь продолжается, пока ты не скрываешься из виду.",
          },
        },
      ],
    },
  },
  {
    id: "injured_motorist",
    name: "Раненый автомобилист",
    weight: 1,
    cooldown: 300,
    when: {
      districts: ["road", "residential", "industrial"],
      time: { from: 7, to: 20 },
      questDone: "m02",
    },
    spawn: [
      {
        kind: "npc",
        id: "motorist",
        name: "Раненый автомобилист",
        npcType: "survivor",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "wrecked_car",
        name: "Разбитая машина",
        objectType: "encounter_car",
        at: [2, 1],
      },
      {
        kind: "loot",
        id: "car_tools",
        name: "Инструменты под сиденьем",
        items: [["part", 1]],
        at: [2, 1],
      },
    ],
    dialogue: {
      title: "Автомобилист у обочины",
      lines: [
        "Автомобилист: «Нога застряла, бак ещё не пуст. Помоги — отдам канистру. Или просто не шуми, они где-то рядом.»",
        "Рана сильно кровоточит. Можно потратить бинт, а можно снять с машины всё полезное и оставить его здесь.",
      ],
      choices: [
        {
          id: "bandage_motorist",
          text: "Перевязать рану и помочь встать. (−1 бинт)",
          risk: "На остановку крови уйдёт время; один ходячий выйдет на дорогу.",
          effects: {
            takeItems: { meds: 1 },
            items: [["fuel", 3]],
            flag: "enc_motorist_helped",
            trust: { camp: "motel", n: 5 },
            follow: "motorist",
            message: "Автомобилист отдал канистру и теперь держится рядом.",
            after: {
              delay: 45,
              effects: {
                flag: "enc_motorist_returned",
                trust: { camp: "motel", n: 2 },
              },
              message:
                "Автомобилист добрался до мотеля и рассказал жителям о твоей помощи.",
            },
            spawn: [
              {
                kind: "zombie",
                id: "road_walker",
                zombieType: "walker",
                at: [-5, 1],
              },
            ],
          },
        },
        {
          id: "repair_motorist",
          text: "Починить машину и взять его с собой. (−2 детали, −1 бензин)",
          risk: "Ремонт займёт время, а стук двигателя привлечёт двух бегунов.",
          effects: {
            takeItems: { part: 2, fuel: 1 },
            flag: "enc_motorist_car_repaired",
            follow: "motorist",
            trust: { camp: "motel", n: 4 },
            message:
              "Двигатель ожил. Автомобилист сел следом за тобой. Теперь нужно уехать вместе.",
            after: {
              delay: 90,
              effects: {
                flag: "enc_motorist_car_arrived",
                trust: { camp: "motel", n: 2 },
              },
              message:
                "В мотеле уже знают: ты вернул им не только человека, но и машину.",
            },
            spawn: [
              {
                kind: "car",
                id: "restored_car",
                name: "Отремонтированная машина",
                at: [2, 1],
              },
              {
                kind: "zombie",
                id: "repair_runner_a",
                zombieType: "runner",
                at: [-4, -3],
              },
              {
                kind: "zombie",
                id: "repair_runner_b",
                zombieType: "runner",
                at: [4, 4],
              },
            ],
          },
        },
        {
          id: "strip_wreck",
          text: "Разобрать машину и оставить раненого.",
          risk: "Шум разборки привлечёт двух зомби, а лагерь узнаёт о поступке.",
          effects: {
            items: [
              ["fuel", 2],
              ["part", 2],
            ],
            flag: "enc_motorist_robbed",
            trust: { camp: "motel", n: -4 },
            message:
              "Ты получил припасы, но раненый больше не просит о помощи — только смотрит вслед.",
            spawn: [
              {
                kind: "zombie",
                id: "wreck_walker",
                zombieType: "walker",
                at: [4, 4],
              },
              {
                kind: "zombie",
                id: "wreck_runner",
                zombieType: "runner",
                at: [-4, -3],
              },
            ],
          },
        },
        {
          id: "leave_motorist",
          text: "Не рисковать и уйти с дороги.",
          risk: "Никаких затрат сейчас, но автомобилист останется один рядом с заражёнными.",
          effects: {
            flag: "enc_motorist_left",
            message:
              "В зеркале разбитой машины ещё долго виден силуэт у обочины.",
          },
        },
      ],
    },
  },
  {
    id: "marauder_cache",
    name: "Мародёр у тайника",
    weight: 0.9,
    cooldown: 300,
    when: {
      districts: ["commercial", "industrial"],
      time: { from: 10, to: 23 },
      questDone: "m03",
      minNoise: 0.15,
    },
    spawn: [
      {
        kind: "npc",
        id: "marauder",
        name: "Мародёр с арбалетом",
        npcType: "hostile_survivor",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "cache",
        name: "Чужой тайник",
        objectType: "locked_cache",
        at: [2, 0],
      },
      {
        kind: "loot",
        id: "cache_scrap",
        name: "Металл в тайнике",
        items: [["scrap", 3]],
        at: [2, 0],
      },
    ],
    dialogue: {
      title: "Чужой тайник",
      lines: [
        "Мародёр: «Еда за лекарство. Не хочешь меняться — отвернись и уходи. Тайник мой, я его первым нашёл.»",
        "Его арбалет опущен, но палец лежит рядом со спуском. За стеной слышны шаги.",
      ],
      choices: [
        {
          id: "trade_cache",
          text: "Обменять две банки на лекарства и стрелы. (−2 тушёнки)",
          risk: "Цена высока, а сделка всё равно привлечёт одного любопытного ходячего.",
          effects: {
            takeItems: { can: 2 },
            items: [
              ["meds", 2],
              ["arrow", 6],
            ],
            flag: "enc_marauder_traded",
            message:
              "Мародёр выполнил уговор и первым забрал еду из обменного пакета.",
            spawn: [
              {
                kind: "zombie",
                id: "trade_walker",
                zombieType: "walker",
                at: [5, 0],
              },
            ],
          },
        },
        {
          id: "threaten_marauder",
          text: "Угрожать и забрать часть припасов.",
          risk: "Мародёр поднимет тревогу: появятся два быстрых зомби, доверие мотеля снизится.",
          effects: {
            items: [
              ["can", 2],
              ["ammo", 4],
            ],
            flag: "enc_marauder_threatened",
            trust: { camp: "motel", n: -6 },
            message:
              "Мародёр отступил с криком. Его крик услышали не только люди.",
            spawn: [
              {
                kind: "zombie",
                id: "marauder_runner_a",
                zombieType: "runner",
                at: [-4, 4],
              },
              {
                kind: "zombie",
                id: "marauder_runner_b",
                zombieType: "runner",
                at: [5, 3],
              },
            ],
          },
        },
        {
          id: "leave_cache",
          text: "Отойти, не провоцируя вооружённого человека.",
          risk: "Тайник останется мародёру, но переговоры не перейдут в бой.",
          effects: {
            flag: "enc_marauder_left",
            trust: { camp: "motel", n: 1 },
            message:
              "Мародёр кивнул вслед. По крайней мере, этот человек сегодня не стал врагом.",
          },
        },
      ],
    },
  },
  {
    id: "radio_call",
    name: "Радиозов без адреса",
    weight: 0.8,
    cooldown: 360,
    when: {
      districts: ["residential", "commercial", "industrial"],
      time: { from: 20, to: 6 },
      questDone: "m04",
    },
    spawn: [
      {
        kind: "object",
        id: "radio",
        name: "Самодельная рация",
        objectType: "encounter_radio",
        at: [0, 0],
      },
      {
        kind: "npc",
        id: "radio_operator",
        name: "Неизвестный радист",
        npcType: "voice_only",
        hidden: true,
        at: [0, 0],
      },
    ],
    dialogue: {
      title: "Помехи на частоте",
      lines: [
        "Голос в рации: «...меня слышно? Не называй улицу, они повторяют голоса... у водонапорной... нет, уже не там...»",
        "Питания хватит на один ответ. Усилить сигнал можно деталью из разобранного приёмника, но это создаст шум.",
      ],
      choices: [
        {
          id: "answer_radio",
          text: "Ответить и договориться о встрече. (−1 батарея)",
          risk: "Неизвестный голос может оказаться приманкой; рядом появится наблюдатель.",
          effects: {
            takeItems: { battery: 1 },
            flag: "enc_radio_answered",
            message:
              "Голос назвал условный знак. Неподалёку кто-то вышел на связь второй раз.",
            after: {
              delay: 30,
              effects: { flag: "enc_radio_second_signal" },
              marker: { at: [9, -4], name: "Второй радиосигнал" },
              message:
                "Радист снова вышел на связь и оставил новые координаты. История не закончилась.",
            },
            spawn: [
              {
                kind: "npc",
                id: "radio_contact",
                name: "Наблюдатель радиста",
                npcType: "survivor",
                at: [6, 3],
              },
              {
                kind: "object",
                id: "radio_marker",
                name: "Условный знак радиста",
                objectType: "map_marker",
                flag: "enc_radio_marker",
                at: [6, 3],
              },
            ],
          },
        },
        {
          id: "boost_radio",
          text: "Усилить приём и вычислить источник. (−1 деталь)",
          risk: "Усилитель зашипит на всю улицу и привлечёт двух зомби.",
          effects: {
            takeItems: { part: 1 },
            items: [["arrow", 5]],
            flag: "enc_radio_triangulated",
            message:
              "Источник найден. В забытом ретрансляторе лежал запас стрел, но шум услышали.",
            spawn: [
              {
                kind: "zombie",
                id: "radio_walker",
                zombieType: "walker",
                at: [-5, 2],
              },
              {
                kind: "zombie",
                id: "radio_runner",
                zombieType: "runner",
                at: [4, 4],
              },
              {
                kind: "object",
                id: "radio_location",
                name: "Метка источника сигнала",
                objectType: "map_marker",
                flag: "enc_radio_source",
                at: [7, -2],
              },
            ],
          },
        },
        {
          id: "silence_radio",
          text: "Выключить рацию и сохранить заряд.",
          risk: "Возможный выживший не получит ответа, зато частота останется безопасной.",
          effects: {
            flag: "enc_radio_ignored",
            message:
              "Голос растворился в помехах. Повторного вызова больше не было.",
          },
        },
      ],
    },
  },
  {
    id: "barricaded_house",
    name: "Крик за баррикадой",
    weight: 1,
    cooldown: 300,
    when: {
      districts: ["residential", "suburb"],
      time: { from: 18, to: 8 },
      questDone: "m02",
    },
    spawn: [
      {
        kind: "npc",
        id: "occupant",
        name: "Жилец баррикадированного дома",
        npcType: "survivor",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "barricade",
        name: "Самодельная баррикада",
        objectType: "barricade",
        at: [1, 0],
      },
      {
        kind: "zombie",
        id: "door_walker",
        zombieType: "walker",
        at: [-3, 1],
      },
      {
        kind: "zombie",
        id: "yard_walker",
        zombieType: "walker",
        at: [3, 3],
      },
    ],
    dialogue: {
      title: "Дом с баррикадами",
      lines: [
        "Жилец: «Доски кончились. Если выломаешь вход, они зайдут следом. Если поможешь — поделюсь едой.»",
        "Внутри кричит ребёнок. С наружной стороны баррикада уже прогибается под ударами.",
      ],
      choices: [
        {
          id: "reinforce_house",
          text: "Укрепить вход и остаться до рассвета. (−4 дерева)",
          risk: "Придётся задержаться рядом с заражёнными, но жилец разделит запасы.",
          effects: {
            takeItems: { wood: 4 },
            items: [
              ["can", 2],
              ["cloth", 2],
            ],
            flag: "enc_house_reinforced",
            trust: { camp: "park", n: 6 },
            message:
              "Баррикада выдержала. Жилец передал еду и отметил дом как безопасный.",
            spawn: [
              {
                kind: "object",
                id: "safe_house_marker",
                name: "Метка укреплённого дома",
                objectType: "map_marker",
                flag: "enc_safe_house",
                at: [0, 0],
              },
            ],
          },
        },
        {
          id: "loot_house",
          text: "Выломать окно и забрать видимые припасы.",
          risk: "Шум добавит двух ходячих, а жильцы останутся без части защиты.",
          effects: {
            items: [
              ["meds", 1],
              ["can", 2],
            ],
            flag: "enc_house_looted",
            trust: { camp: "park", n: -5 },
            message:
              "Окно выломано. За спиной жилец снова пытается закрыть проём.",
            spawn: [
              {
                kind: "zombie",
                id: "house_walker_a",
                zombieType: "walker",
                at: [5, 0],
              },
              {
                kind: "zombie",
                id: "house_walker_b",
                zombieType: "walker",
                at: [-4, -4],
              },
            ],
          },
        },
        {
          id: "evacuate_occupant",
          text: "Позвать жильца с собой, бросив дом.",
          risk: "Дом останется заражённым; спутник замедлит отход, пока рядом зомби.",
          effects: {
            flag: "enc_house_evacuated",
            trust: { camp: "park", n: 3 },
            follow: "occupant",
            message:
              "Жилец выбрался через чёрный ход и пошёл за тобой. Дом пришлось оставить.",
          },
        },
      ],
    },
  },
  {
    id: "lost_companion",
    name: "Потерявшийся спутник",
    weight: 1.1,
    cooldown: 240,
    when: {
      districts: ["park", "residential", "suburb"],
      time: { from: 6, to: 19 },
      questDone: "m03",
    },
    spawn: [
      {
        kind: "npc",
        id: "companion",
        name: "Потерявшийся спутник",
        npcType: "survivor",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "torn_pack",
        name: "Порванный рюкзак",
        objectType: "encounter_pack",
        at: [1, 1],
      },
      {
        kind: "zombie",
        id: "park_walker",
        zombieType: "walker",
        at: [4, 1],
      },
      {
        kind: "zombie",
        id: "park_runner",
        zombieType: "runner",
        at: [-4, 2],
      },
    ],
    dialogue: {
      title: "Один между домами",
      lines: [
        "Выживший: «Я отстал от своих. Нога ещё идёт, но сил кричать больше нет. Дай еду — дойду до лагеря с тобой.»",
        "Он оглядывается на каждый шорох. Оставить метку для его группы можно из ткани, но тогда идти придётся одному.",
      ],
      choices: [
        {
          id: "feed_companion",
          text: "Отдать еду и сопроводить. (−1 тушёнка)",
          risk: "Спутник будет идти за игроком даже через опасные улицы.",
          effects: {
            takeItems: { can: 1 },
            flag: "enc_companion_escorted",
            trust: { camp: "school", n: 4 },
            follow: "companion",
            message:
              "Выживший поел и встал за спиной. Теперь его жизнь зависит от выбранного маршрута.",
          },
        },
        {
          id: "mark_companion_route",
          text: "Оставить тканевую метку его группе. (−1 ткань)",
          risk: "Он останется ждать один, а яркая метка привлечёт ещё одного ходячего.",
          effects: {
            takeItems: { cloth: 1 },
            flag: "enc_companion_marked",
            trust: { camp: "school", n: 2 },
            message:
              "Метка оставлена. Выживший спрятался, но к рюкзаку уже идёт заражённый.",
            spawn: [
              {
                kind: "object",
                id: "companion_marker",
                name: "Метка для потерянной группы",
                objectType: "map_marker",
                flag: "enc_companion_route",
                at: [1, 1],
              },
              {
                kind: "zombie",
                id: "marked_walker",
                zombieType: "walker",
                at: [5, -2],
              },
            ],
          },
        },
        {
          id: "leave_companion",
          text: "Не брать на себя чужую жизнь.",
          risk: "Без дополнительного спутника отступить проще, но группа так и не узнает маршрут.",
          effects: {
            flag: "enc_companion_left",
            trust: { camp: "school", n: -2 },
            message:
              "Выживший не стал уговаривать. Он поднял рюкзак и побрёл в другую сторону.",
          },
        },
      ],
    },
  },
  {
    id: "trader_request",
    name: "Нестандартный заказ торговца",
    weight: 0.9,
    cooldown: 360,
    when: {
      districts: ["commercial", "road"],
      time: { from: 8, to: 18 },
      questDone: "m05",
    },
    spawn: [
      {
        kind: "npc",
        id: "trader",
        name: "Странствующий торговец",
        npcType: "trader",
        at: [0, 0],
      },
      {
        kind: "object",
        id: "trade_pack",
        name: "Рюкзак торговца",
        objectType: "trade_container",
        at: [1, 0],
      },
      {
        kind: "loot",
        id: "trade_samples",
        name: "Образцы товара",
        items: [["cloth", 1]],
        at: [1, 0],
      },
    ],
    dialogue: {
      title: "Товар за редкое лекарство",
      lines: [
        "Торговец: «Антибиотики нужны не мне — человеку на северной дороге. За них отдам детали и бензин. Еда тоже сойдёт, но платить буду меньше.»",
        "Проверить получателя невозможно. Можно выполнить редкий заказ, предложить обычный обмен или попытаться надавить.",
      ],
      choices: [
        {
          id: "rare_trade",
          text: "Отдать антибиотики по заказу. (−1 антибиотики)",
          risk: "Лекарство уйдёт без гарантии доставки, но торговец предложит редкие детали и бензин.",
          effects: {
            takeItems: { antibiotics: 1 },
            items: [
              ["part", 3],
              ["fuel", 4],
            ],
            flag: "enc_trader_rare_request",
            trust: { camp: "motel", n: 6 },
            message:
              "Торговец записал имя получателя и честно отмерил обещанный товар.",
          },
        },
        {
          id: "food_trade",
          text: "Предложить обычный обмен едой. (−3 тушёнки)",
          risk: "Меньший риск и меньшая выгода: редкое лекарство останется у игрока.",
          effects: {
            takeItems: { can: 3 },
            items: [["meds", 2]],
            flag: "enc_trader_food_trade",
            trust: { camp: "motel", n: 2 },
            message:
              "Торговец пожал плечами, но обмен состоялся без угроз и обещаний.",
          },
        },
        {
          id: "pressure_trader",
          text: "Пригрозить и потребовать плату за проход.",
          risk: "Крик торговца привлечёт двух быстрых зомби и ухудшит отношение лагеря.",
          effects: {
            items: [["can", 2]],
            flag: "enc_trader_threatened",
            trust: { camp: "motel", n: -7 },
            message:
              "Торговец бросил две банки и побежал. Его крик разнёсся по кварталу.",
            spawn: [
              {
                kind: "zombie",
                id: "trader_runner_a",
                zombieType: "runner",
                at: [-4, 4],
              },
              {
                kind: "zombie",
                id: "trader_runner_b",
                zombieType: "runner",
                at: [4, -4],
              },
            ],
          },
        },
      ],
    },
  },
  {
    id: "false_safety",
    name: "Слишком удобный тайник",
    weight: 0.75,
    cooldown: 420,
    when: {
      districts: ["residential", "commercial", "industrial"],
      time: { from: 12, to: 4 },
      questDone: "m04",
      maxNoise: 0.65,
    },
    spawn: [
      {
        kind: "object",
        id: "open_cache",
        name: "Открытый ящик с припасами",
        objectType: "trapped_cache",
        at: [0, 0],
      },
      {
        kind: "loot",
        id: "visible_bait",
        name: "Припасы на видном месте",
        items: [["can", 1]],
        at: [0, 0],
      },
      {
        kind: "object",
        id: "warning_note",
        name: "Записка «Здесь безопасно»",
        objectType: "encounter_note",
        at: [1, 0],
      },
    ],
    dialogue: {
      title: "Ложная безопасность",
      lines: [
        "На ящике аккуратно лежит записка: «Здесь безопасно. Бери, что нужно». Под днищем видна леска, уходящая к связке пустых банок.",
        "Можно взять приманку, разобрать растяжку инструментом или сжечь всё вместе с возможной ловушкой.",
      ],
      choices: [
        {
          id: "take_bait",
          text: "Схватить припасы и сразу отбежать.",
          risk: "Растяжка поднимет шум: четыре зомби окружат место находки.",
          effects: {
            items: [
              ["can", 2],
              ["meds", 1],
            ],
            flag: "enc_false_safety_bait",
            message:
              "Банки загремели. Припасы у тебя, но безопасный путь назад придётся искать заново.",
            spawn: [
              {
                kind: "zombie",
                id: "bait_walker_a",
                zombieType: "walker",
                at: [5, 0],
              },
              {
                kind: "zombie",
                id: "bait_walker_b",
                zombieType: "walker",
                at: [-5, 0],
              },
              {
                kind: "zombie",
                id: "bait_runner_a",
                zombieType: "runner",
                at: [0, 5],
              },
              {
                kind: "zombie",
                id: "bait_runner_b",
                zombieType: "runner",
                at: [0, -5],
              },
            ],
          },
        },
        {
          id: "disarm_cache",
          text: "Разобрать растяжку. (−1 металлолом)",
          risk: "Цена — инструмент и время; один ходячий всё равно услышит работу.",
          effects: {
            takeItems: { scrap: 1 },
            items: [
              ["can", 2],
              ["ammo", 6],
            ],
            flag: "enc_false_safety_disarmed",
            message:
              "Леска снята, основной тайник открыт. Один заражённый всё же вышел на звук.",
            spawn: [
              {
                kind: "zombie",
                id: "disarm_walker",
                zombieType: "walker",
                at: [-5, 2],
              },
            ],
          },
        },
        {
          id: "burn_cache",
          text: "Сжечь ловушку вместе с припасами. (−1 коктейль Молотова)",
          risk: "Награды не будет, а дым привлечёт двух ходячих, зато ловушка исчезнет.",
          effects: {
            takeItems: { molotov: 1 },
            flag: "enc_false_safety_burned",
            message:
              "Ящик и леска сгорели. Больше никто не попадётся на эту записку.",
            spawn: [
              {
                kind: "zombie",
                id: "burn_walker_a",
                zombieType: "walker",
                at: [4, 4],
              },
              {
                kind: "zombie",
                id: "burn_walker_b",
                zombieType: "walker",
                at: [-4, -4],
              },
            ],
          },
        },
      ],
    },
  },
];

export const ENCOUNTER_CARD_MAP = Object.fromEntries(
  ENCOUNTER_CARDS.map((card) => [card.id, card]),
);
