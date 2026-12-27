// The scenes that have an address: ?scene=write. The table is also what video/record.py reads.

import table from "./scenes.json";

export type SceneId = keyof typeof table;
/** The scenes that have a video come first in the table. next: the scene that goes on from this one. */
export interface SceneText { title: string; text: string; view: string; next?: SceneId; video?: object }
export const SCENES = table as Record<SceneId, SceneText>;
export const isScene = (id: string): id is SceneId => Object.hasOwn(SCENES, id);

/** The scene that an address names, the first one when it names none, or null when there is no such scene. */
export function sceneIn(search: string): SceneId | null {
  const id = new URLSearchParams(search).get("scene");
  return id === null ? "write" : isScene(id) ? id : null;
}
export const addressOf = (id: SceneId): string => `?scene=${id}#view=${SCENES[id].view}`;
