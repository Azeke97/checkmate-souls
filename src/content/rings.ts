// Rings: each one changes a rule, never "+5% damage" (docs/02-content.md, 2.2).
// The first eight are the ones that need nothing beyond the current combat core.
import type { RingId } from '../core/types';

export interface RingDef {
  id: RingId;
  name: string;
  /** One line, the whole rule. */
  text: string;
  /** A cursed ring trades a strength for a weakness. */
  cursed?: boolean;
  /** Stone colour of the ring picture. */
  gem: number;
}

export const RINGS: Record<RingId, RingDef> = {
  butcher: { id: 'butcher', name: 'Кольцо Мясника', text: 'Убийство возвращает 2 выносливости.', gem: 0xb8322a },
  vengeance: { id: 'vengeance', name: 'Кольцо Мести', text: 'Получив урон, следующий твой удар сильнее на 2.', gem: 0xe0782a },
  twinBlades: { id: 'twinBlades', name: 'Кольцо Двух Клинков', text: 'Смена оружия бесплатна и без ограничений.', gem: 0x9ab0c8 },
  keeper: { id: 'keeper', name: 'Кольцо Хранителя', text: 'Парирование лечит 2.', gem: 0xe8d070 },
  ironWill: { id: 'ironWill', name: 'Кольцо Железной Воли', text: 'Тебя не отбросить. Сломанная защита не оглушает.', gem: 0x7a8088 },
  hunter: { id: 'hunter', name: 'Кольцо Охотника', text: '+1 урон по врагу с полным здоровьем.', gem: 0x5fb36a },
  patience: { id: 'patience', name: 'Кольцо Терпения', text: '«Ждать» лечит 1 (до 3 раз за комнату).', gem: 0x4a9bff },
  glass: { id: 'glass', name: 'Стеклянное кольцо', text: 'Твой урон +2, но и по тебе +1.', cursed: true, gem: 0xc0f0ff },
};

export const RING_ORDER: RingId[] = ['butcher', 'vengeance', 'twinBlades', 'keeper', 'ironWill', 'hunter', 'patience', 'glass'];
export const RING_SLOTS = 2;
export const PATIENCE_HEALS = 3;
