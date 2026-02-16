/* ──────────────────────────────────────────────────────────
   Shared types for The Hub – used by both server & client
   ────────────────────────────────────────────────────────── */

// ── Room Status ──

export type GameStatus = "LOBBY" | "GAME_LOADING" | "IN_GAME" | "RESULTS";

// ── Player ──

export interface Player {
    id: string;
    name: string;
    score: number;
    isHost: boolean;
    connected: boolean;
}

// ── Room State (the single source of truth on the server) ──

export interface RoomState {
    roomCode: string;
    status: GameStatus;
    players: Record<string, Player>;
    currentGameId: string | null;
    gameState: Record<string, unknown>;
    config: {
        maxPlayers: number;
    };
}

// ── Messages: Client → Server ──

export type ClientMessage =
    | { type: "JOIN"; name: string }
    | { type: "RECONNECT"; playerId: string }
    | { type: "SELECT_GAME"; gameId: string }
    | { type: "START_GAME" }
    | { type: "RETURN_TO_LOBBY" }
    | { type: "GAME_ACTION"; action: string; payload: Record<string, unknown> };

// ── Messages: Server → Client ──

export type ServerMessage =
    | { type: "STATE_UPDATE"; state: RoomState }
    | { type: "PLAYER_JOINED"; player: Player }
    | { type: "PLAYER_LEFT"; playerId: string }
    | { type: "GAME_EVENT"; event: string; payload: Record<string, unknown> }
    | { type: "ERROR"; message: string }
    | { type: "ASSIGNED_ID"; playerId: string };

// ── Game Plugin Interface (the "Contract") ──

export interface GamePluginServer {
    /** Initialize gameState for a new round */
    setup(players: Record<string, Player>): Record<string, unknown>;
    /** Handle a game-specific action from a player */
    onMessage(
        action: string,
        payload: Record<string, unknown>,
        senderId: string,
        context: GamePluginContext
    ): void;
}

export interface GamePluginContext {
    gameState: Record<string, unknown>;
    players: Record<string, Player>;
    broadcast: (msg: ServerMessage) => void;
    sendTo: (playerId: string, msg: ServerMessage) => void;
    updateGameState: (newState: Record<string, unknown>) => void;
    endGame: () => void;
}

// ── Game Manifest (metadata shown in lobby) ──

export interface GameManifest {
    id: string;
    name: string;
    description: string;
    minPlayers: number;
    maxPlayers: number;
    icon: string;
}
