// The campaign in play and the player's settings, kept in localStorage.
// The core stays pure; only this module touches storage.
import { deserialize, SAVE_KEY, serialize, type Campaign } from '../core/campaign';
import type { ViewKind } from './projection';

const SETTINGS_KEY = 'kingfall.settings.v1';

interface Settings {
  view: ViewKind;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

let current: Campaign | null = deserialize(storage()?.getItem(SAVE_KEY) ?? null);

export const session = {
  get campaign(): Campaign | null {
    return current;
  },
  /** Stores the campaign; a finished one (won or lost) is kept until the player leaves its screen. */
  save(c: Campaign): void {
    current = c;
    storage()?.setItem(SAVE_KEY, serialize(c));
  },
  clear(): void {
    current = null;
    storage()?.removeItem(SAVE_KEY);
  },
  /** A campaign that "Продолжить" can resume. */
  get resumable(): Campaign | null {
    return current && current.phase !== 'won' && current.phase !== 'lost' ? current : null;
  },
  get settings(): Settings {
    try {
      const s = JSON.parse(storage()?.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>;
      return { view: s.view === 'iso' ? 'iso' : 'tilt' };
    } catch {
      return { view: 'tilt' };
    }
  },
  setSettings(s: Settings): void {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(s));
  },
};
