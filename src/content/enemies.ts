import type { AttackKind, EnemyKind, Pos } from '../core/types';

/**
 * A chess-book style picture of a piece: where it can go and where it strikes, drawn on a
 * small board with the piece in the middle. "Forward" (towards the hero) is up.
 */
export interface PatternDiagram {
  moves: Pos[];
  attacks: Pos[];
  kind: AttackKind;
  /** Attack continues along the line until something stops it. */
  line?: boolean;
}

const KING: Pos[] = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((y) => ({ x, y }))).filter((p) => p.x || p.y);
const ORTHO: Pos[] = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
const KNIGHT_JUMPS: Pos[] = [
  { x: 1, y: -2 }, { x: 2, y: -1 }, { x: 2, y: 1 }, { x: 1, y: 2 },
  { x: -1, y: 2 }, { x: -2, y: 1 }, { x: -2, y: -1 }, { x: -1, y: -2 },
];
const ROOK2: Pos[] = ORTHO.flatMap((d) => [d, { x: d.x * 2, y: d.y * 2 }]);

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  poise: number;
  souls: number;
  /** Light attacks deal at most 1 damage while not stunned. */
  shield?: boolean;
  /** Elite: a room's climax. Drawn larger. */
  elite?: boolean;
  description: string;
  /** One short line for the first-encounter card (people skip long text). */
  short: string;
  diagram: PatternDiagram;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  pawn: {
    kind: 'pawn',
    name: 'Мертвец-пешка',
    hp: 4,
    poise: 2,
    souls: 15,
    description: 'Ходит на 1 клетку вперёд или вбок. Бьёт по двум диагоналям вперёд (2). Прямо перед ней безопасно.',
    short: 'Бьёт наискосок. Прямо перед ней — безопасно.',
    diagram: { moves: [{ x: 0, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }], attacks: [{ x: -1, y: -1 }, { x: 1, y: -1 }], kind: 'melee' },
  },
  shield: {
    kind: 'shield',
    name: 'Щитоносец',
    hp: 5,
    poise: 4,
    souls: 25,
    shield: true,
    description:
      'Щит: лёгкие удары наносят не больше 1. Бьёт соседнюю клетку (2), каждый 3-й удар — красный натиск с отбросом.',
    short: 'Щит держит лёгкие удары. Бей тяжёлой атакой.',
    diagram: { moves: ORTHO, attacks: [{ x: 0, y: -1 }], kind: 'melee' },
  },
  spearman: {
    kind: 'spearman',
    name: 'Копейщик',
    hp: 5,
    poise: 3,
    souls: 35,
    description: 'Ходит как ладья на 2. Красный рывок по прямой (3). Врезавшись в стену, оглушает себя.',
    short: 'Таранит по прямой. Отойди в сторону — врежется в стену.',
    diagram: { moves: ROOK2, attacks: [{ x: 0, y: -1 }, { x: 0, y: -2 }], kind: 'crush', line: true },
  },
  crossbow: {
    kind: 'crossbow',
    name: 'Арбалетчик',
    hp: 3,
    poise: 1,
    souls: 30,
    description: 'Держит дистанцию. Синий болт по прямой (2) в первую фигуру на пути, затем перезарядка.',
    short: 'Стреляет по линии в первую фигуру. Прячься за колонной.',
    diagram: { moves: KING, attacks: [{ x: 0, y: -1 }, { x: 0, y: -2 }], kind: 'projectile', line: true },
  },
  hound: {
    kind: 'hound',
    name: 'Гончая',
    hp: 4,
    poise: 1,
    souls: 25,
    description:
      'Держится на расстоянии хода конём и прыгает на тебя буквой «Г» (2). Укусив, отскакивает назад. Промахнувшись, приземляется и раскрывается (оглушена). После прыжка ход отдыхает.',
    short: 'Прыгает на тебя буквой «Г». Увернись — и бей, пока она открыта.',
    diagram: { moves: KNIGHT_JUMPS, attacks: KNIGHT_JUMPS, kind: 'melee' },
  },
  captain: {
    kind: 'captain',
    name: 'Капитан Стражи',
    hp: 14,
    poise: 6,
    souls: 250,
    elite: true,
    description:
      'Элита. Ходит на 1 клетку в любую сторону. Комбо: сначала дуга из 3 клеток (оранжевая, 3), следующим ходом — сокрушение одной клетки (красное, 4). Парирование дуги оглушает и прерывает комбо.',
    short: 'Сначала рубит дугой, потом сокрушает. Парируй дугу.',
    diagram: { moves: KING, attacks: [{ x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 }], kind: 'melee' },
  },
};

export const ENEMY_STUN_PHASES = 2;
