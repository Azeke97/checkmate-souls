import '@fontsource/cormorant-garamond/cyrillic-500.css';
import '@fontsource/cormorant-garamond/cyrillic-600.css';
import '@fontsource/cormorant-garamond/cyrillic-700.css';
import '@fontsource/cormorant-garamond/cyrillic-500-italic.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-700.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/alegreya-sans/cyrillic-400.css';
import '@fontsource/alegreya-sans/cyrillic-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import * as Phaser from 'phaser';
import { CampScene } from './render/CampScene';
import { GameScene } from './render/GameScene';
import { GAME_H, GAME_W, RENDER_SCALE } from './render/layout';
import { MenuScene } from './render/MenuScene';
import { PathScene } from './render/PathScene';

/** Canvas text is drawn once: the fonts must be ready before the first scene. */
async function loadFonts(): Promise<void> {
  const faces = [
    '500 20px "Cormorant Garamond"',
    '600 20px "Cormorant Garamond"',
    '700 20px "Cormorant Garamond"',
    'italic 500 20px "Cormorant Garamond"',
    '400 16px "Alegreya Sans"',
    '700 16px "Alegreya Sans"',
  ];
  const timeout = new Promise<void>((r) => setTimeout(r, 2500));
  await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f, 'Шах Kingfall'))).then(() => undefined), timeout]);
}

// Every text is drawn at the canvas's real density unless its style says otherwise.
const factory = Phaser.GameObjects.GameObjectFactory.prototype;
const makeText = factory.text;
factory.text = function (this: Phaser.GameObjects.GameObjectFactory, x: number, y: number, text: string | string[], style?: Phaser.Types.GameObjects.Text.TextStyle) {
  return makeText.call(this, x, y, text, { resolution: RENDER_SCALE, ...style });
};

void loadFonts().then(() => {
  // ?room=N opens a single room straight away (for testing)
  const direct = new URLSearchParams(window.location.search).has('room');
  const scenes = direct ? [GameScene, MenuScene, PathScene, CampScene] : [MenuScene, PathScene, CampScene, GameScene];
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    backgroundColor: '#14100d',
    antialias: true,
    scale: {
      parent: 'game',
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
      width: GAME_W * RENDER_SCALE,
      height: GAME_H * RENDER_SCALE,
    },
    input: { activePointers: 2 },
    scene: scenes,
  });
  // for automated checks in the browser
  (window as unknown as { __game: Phaser.Game }).__game = game;
});
