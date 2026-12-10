// Rooms are authored as ASCII maps (see docs/03-world-and-progression.md, 3.5).
//
//   .  floor        #  wall / column     O  pit        D  door (exit, opens when the room is clear)
//   H  hero start   %  cracked wall (a hammer breaks it)
//   weapon pickups: W spear  d daggers  c scythe  m hammer  w sword
//   P  pawn         S  shield-bearer     L  spearman   A  crossbowman   G  hound   K  captain (elite)

export interface RoomDef {
  id: string;
  name: string;
  hint: string;
  map: string[];
  /** Difficulty tier for the campaign pool: 1 small, 2 mixed, 3 dense, 'final' the guardian's room. */
  tier?: 1 | 2 | 3 | 'final';
}

export const ROOMS: RoomDef[] = [
  {
    id: '1-2',
    tier: 1,
    name: 'Двор пешек',
    hint: 'Пешки бьют по диагонали вперёд. Прямо перед пешкой — безопасно.',
    map: [
      '..D...', //
      '......',
      '.P..P.',
      '......',
      '......',
      '..H...',
    ],
  },
  {
    id: '1-3',
    tier: 1,
    name: 'Галерея копий',
    hint: 'Красное не заблокировать — только уйти. Пусть копейщик врежется в стену.',
    map: [
      '..D..', //
      '.....',
      '.L...',
      '.#.#.',
      '.....',
      '.....',
      '..H..',
    ],
  },
  {
    id: '1-6a',
    tier: 1,
    name: 'Оружейная',
    hint: 'Подбери копьё и смени оружие (⇄). Щит держит лёгкие удары — бей тяжёлым.',
    map: [
      '..D..', //
      '.....',
      '..S..',
      '.....',
      'W.H..',
    ],
  },
  {
    id: '1-5',
    tier: 2,
    name: 'Казармы',
    hint: 'Тяжёлый удар сбивает стойкость. Оглушённый враг получает двойной урон.',
    map: [
      '...D..', //
      '.P..P.',
      '..S...',
      '......',
      '.P....',
      '....H.',
    ],
  },
  {
    id: '1-6',
    tier: 2,
    name: 'Стена лучников',
    hint: 'Синее можно заблокировать. Болт бьёт первую фигуру на пути — прячься за колоннами.',
    map: [
      '.A.D.A', //
      '......',
      '.#..#.',
      '...P..',
      '.P....',
      '.#..#.',
      '......',
      '...H..',
    ],
  },
  {
    id: '1-7',
    tier: 2,
    name: 'Псарня',
    hint: 'Гончая прыгает на тебя буквой «Г». Увернись — и бей, пока она открыта.',
    map: [
      '...D...', //
      '.......',
      '.G...G.',
      '.......',
      '...G...',
      '.......',
      '...H...',
    ],
  },
  {
    id: '1-9',
    tier: 3,
    name: 'Подъёмный мост',
    hint: 'Выпад копьём отбрасывает. Ямы по краям — для врагов.',
    map: [
      '..D..', //
      'O...O',
      'O.A.O',
      'O...O',
      'O.S.O',
      'O...O',
      'O.L.O',
      'O...O',
      '..H..',
    ],
  },
];

/**
 * Rooms outside the chain, for trying things out. Picked from the room menu.
 * Арсенал: all M2 weapons on the floor, a cracked wall, and enemies that suit each weapon:
 * shields for the hammer, a crowd of pawns for the scythe, hounds for the daggers.
 */
export const TEST_ROOMS: RoomDef[] = [
  {
    id: 'test-arsenal',
    name: 'Арсенал',
    hint: 'Оружие на полу. Подними — третье заменит то, что в руке.',
    map: [
      '###D###', //
      '..P.P..',
      '.S...S.',
      '.%%.%%.',
      '.......',
      'G.....G',
      '.......',
      '.d.c.m.',
      '...H...',
    ],
  },
];

/** More rooms for the campaign pool (docs/05-modes-and-ui.md). The chain above stays the tutorial. */
export const POOL_ROOMS: RoomDef[] = [
  {
    id: 'p1-guard',
    tier: 1,
    name: 'Караульня',
    hint: 'Арбалетчик стреляет по прямой. Закройся пешкой или колонной.',
    map: [
      '#..D..#', //
      '#..A..#',
      '.......',
      '..P.P..',
      '.#...#.',
      '.......',
      '...H...',
    ],
  },
  {
    id: 'p1-pups',
    tier: 1,
    name: 'Щенячий загон',
    hint: 'Две гончие. Увернись от прыжка — и бей открытую.',
    map: [
      '..D..', //
      '.....',
      'G...G',
      '.....',
      '.#.#.',
      '.....',
      '..H..',
    ],
  },
  {
    id: 'p2-breach',
    tier: 2,
    name: 'Пролом',
    hint: 'Молот у входа. Щиты не держат его удар.',
    map: [
      '#%#D#%#', //
      '.......',
      '.S...S.',
      '..P.P..',
      '.......',
      '%..m..%',
      '...H...',
    ],
  },
  {
    id: 'p2-chapel',
    tier: 2,
    name: 'Часовня',
    hint: 'Ямы по бокам. Копейщик сам в них не пойдёт — помоги ему.',
    map: [
      '...D...', //
      '.O...O.',
      '.O.L.O.',
      '.......',
      'P..#..P',
      '.......',
      '.O.H.O.',
    ],
  },
  {
    id: 'p2-larder',
    tier: 2,
    name: 'Кладовая',
    hint: 'Кинжалы в центре. Гончие и стрелок — лучшие цели для удара в спину.',
    map: [
      '#.D.#', //
      '..A..',
      'G...G',
      '.#.#.',
      '..d..',
      '.....',
      '..H..',
    ],
  },
  {
    id: 'p3-execution',
    tier: 3,
    name: 'Двор казни',
    hint: 'Шесть врагов. Не стой там, где сходятся их удары.',
    map: [
      '#..D..#', //
      '.A...A.',
      '..P.P..',
      '.S...S.',
      '...P...',
      '.......',
      '...H...',
    ],
  },
  {
    id: 'p3-lances',
    tier: 3,
    name: 'Зал копий',
    hint: 'Копейщики по углам, ямы между ними. Гончая не даст стоять.',
    map: [
      'L..D..L', //
      '.......',
      'O.O.O.O',
      '...G...',
      '.......',
      '.#...#.',
      '...H...',
    ],
  },
  {
    id: 'p3-moat',
    tier: 3,
    name: 'Ров',
    hint: 'К двери один проход над рвом. Коса лежит прямо перед тобой.',
    map: [
      '..D....', //
      'OO.OOOO',
      '..A..A.',
      '.S.....',
      '..P.P..',
      '...c...',
      '.......',
      '...H...',
    ],
  },
  {
    id: 'p3-stair',
    tier: 3,
    name: 'Последний пролёт',
    hint: 'Все сразу. Ищи клетку, до которой не дотянется никто.',
    map: [
      '...D...', //
      '.%.A.%.',
      '.G...G.',
      '.......',
      '.S.L.S.',
      '.......',
      '.......',
      '...H...',
    ],
  },
];

/** The guardian at the end of every path. */
export const FINAL_ROOMS: RoomDef[] = [
  {
    id: 'f-gate',
    tier: 'final',
    name: 'Ворота Бастиона',
    hint: 'Капитан рубит дугой, потом сокрушает. Парируй дугу — комбо сорвётся.',
    map: [
      '#..D..#', //
      '#.....#',
      '.P.K.P.',
      '.......',
      '.#...#.',
      '.......',
      '...H...',
    ],
  },
];

export const ALL_ROOMS: RoomDef[] = [...ROOMS, ...POOL_ROOMS, ...FINAL_ROOMS, ...TEST_ROOMS];
export const roomById = (id: string): RoomDef => {
  const r = ALL_ROOMS.find((x) => x.id === id);
  if (!r) throw new Error(`No room ${id}`);
  return r;
};

