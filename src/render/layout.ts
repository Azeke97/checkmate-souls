// Portrait canvas shared by every scene.
//
// The game is laid out in a 390×844 world, but drawn at the screen's real pixel density:
// the canvas is RENDER_SCALE times larger and every camera zooms by RENDER_SCALE.
// Without this a phone (2–3 device pixels per CSS pixel) stretches a small picture and blurs it.
export const GAME_W = 390;
export const GAME_H = 844;

export const RENDER_SCALE = Math.min(3, Math.max(1, Math.round((window.devicePixelRatio || 1) * 2) / 2));
