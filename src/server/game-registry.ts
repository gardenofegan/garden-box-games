/* ──────────────────────────────────────────────────────────
   Server-side Game Registry
   Maps gameId → plugin server logic
   ────────────────────────────────────────────────────────── */

import type { GamePluginServer, GameManifest } from "../shared/types";
import { quizServerPlugin, quizManifest } from "../games/quiz/server";

interface RegisteredGame {
    manifest: GameManifest;
    plugin: GamePluginServer;
}

const registry = new Map<string, RegisteredGame>();

// ── Register built-in games ──
registry.set(quizManifest.id, {
    manifest: quizManifest,
    plugin: quizServerPlugin,
});

export function getGame(gameId: string): RegisteredGame | undefined {
    return registry.get(gameId);
}

export function getAllManifests(): GameManifest[] {
    return [...registry.values()].map((g) => g.manifest);
}

export { registry };
