import * as Phaser from 'phaser';
import { GAME_H, GAME_W, GameScene } from './render/GameScene';

new Phaser.Game({
  type: Phaser.AUTO,
  backgroundColor: '#0e0c0b',
  antialias: true,
  scale: {
    parent: 'game',
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: GAME_W,
    height: GAME_H,
  },
  input: { activePointers: 2 },
  scene: [GameScene],
});
