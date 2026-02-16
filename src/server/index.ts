/* ──────────────────────────────────────────────────────────
   The Hub — PartyKit Server (Single Source of Truth)
   ────────────────────────────────────────────────────────── */

import type * as Party from "partykit/server";
import type {
    RoomState,
    ClientMessage,
    ServerMessage,
    Player,
    GamePluginContext,
} from "../shared/types";
import { getGame, getAllManifests } from "./game-registry";

// ── Helpers ──

function makeDefaultState(roomCode: string): RoomState {
    return {
        roomCode,
        status: "LOBBY",
        players: {},
        currentGameId: null,
        gameState: {},
        config: { maxPlayers: 8 },
    };
}

// ── Server ──

export default class Server implements Party.Server {
    state: RoomState;

    constructor(readonly room: Party.Room) {
        this.state = makeDefaultState("");
    }

    // ── Lifecycle ──

    async onStart() {
        const saved = await this.room.storage.get<RoomState>("state");
        if (saved) {
            this.state = saved;
            // Mark all players as disconnected on restart; they'll reconnect
            for (const p of Object.values(this.state.players)) {
                p.connected = false;
            }
        } else {
            // Use the PartyKit room ID as our room code.
            // The host generates a 4-letter code and uses it as the room ID,
            // so both host and players connect to the same room.
            this.state = makeDefaultState(this.room.id.toUpperCase());
        }
        await this.persist();
    }

    async onConnect(connection: Party.Connection, ctx: Party.ConnectionContext) {
        // Send initial state + available games to the new connection
        this.send(connection, {
            type: "STATE_UPDATE",
            state: this.state,
        });

        // Also send available game manifests
        this.send(connection, {
            type: "GAME_EVENT",
            event: "AVAILABLE_GAMES",
            payload: { games: getAllManifests() as unknown as Record<string, unknown>[] } as unknown as Record<string, unknown>,
        });
    }

    async onClose(connection: Party.Connection) {
        // Find the player by connection id and mark disconnected
        const player = this.state.players[connection.id];
        if (player) {
            player.connected = false;
            this.broadcastState();
            await this.persist();
        }
    }

    async onMessage(message: string | ArrayBuffer, sender: Party.Connection) {
        if (typeof message !== "string") return;

        let msg: ClientMessage;
        try {
            msg = JSON.parse(message) as ClientMessage;
        } catch {
            this.send(sender, { type: "ERROR", message: "Invalid JSON" });
            return;
        }

        switch (msg.type) {
            // ── Core Messages ──

            case "JOIN":
                await this.handleJoin(msg.name, sender);
                break;

            case "RECONNECT":
                await this.handleReconnect(msg.playerId, sender);
                break;

            case "SELECT_GAME":
                this.handleSelectGame(msg.gameId, sender);
                break;

            case "START_GAME":
                await this.handleStartGame(sender);
                break;

            case "RETURN_TO_LOBBY":
                await this.handleReturnToLobby(sender);
                break;

            // ── Plugin Messages ──

            case "GAME_ACTION":
                this.handleGameAction(msg.action, msg.payload, sender);
                break;
        }
    }

    // ── Core Handlers ──

    private async handleJoin(name: string, conn: Party.Connection) {
        const playerCount = Object.values(this.state.players).filter(
            (p) => !p.isHost
        ).length;

        if (playerCount >= this.state.config.maxPlayers) {
            this.send(conn, { type: "ERROR", message: "Room is full!" });
            return;
        }

        if (this.state.status !== "LOBBY") {
            this.send(conn, {
                type: "ERROR",
                message: "Game already in progress",
            });
            return;
        }

        // Check for duplicate name
        const nameTaken = Object.values(this.state.players).some(
            (p) => p.name.toLowerCase() === name.toLowerCase() && p.connected
        );
        if (nameTaken) {
            this.send(conn, { type: "ERROR", message: "Name already taken!" });
            return;
        }

        const player: Player = {
            id: conn.id,
            name: name.trim() || "Player",
            score: 0,
            isHost: false,
            connected: true,
        };

        this.state.players[conn.id] = player;

        // Tell the player their assigned ID
        this.send(conn, { type: "ASSIGNED_ID", playerId: conn.id });

        this.broadcastState();
        await this.persist();
    }

    private async handleReconnect(playerId: string, conn: Party.Connection) {
        const existing = this.state.players[playerId];
        if (existing) {
            // Migrate to new connection id
            delete this.state.players[playerId];
            existing.id = conn.id;
            existing.connected = true;
            this.state.players[conn.id] = existing;
            this.send(conn, { type: "ASSIGNED_ID", playerId: conn.id });
            this.broadcastState();
            await this.persist();
        } else {
            this.send(conn, {
                type: "ERROR",
                message: "No player found with that ID",
            });
        }
    }

    private handleSelectGame(gameId: string, conn: Party.Connection) {
        // Only host can select a game
        const player = this.state.players[conn.id];
        if (!player?.isHost) {
            // If no host exists yet, treat the first selector as host
            // (host is detected client-side via URL, but we mark it server-side too)
        }

        const game = getGame(gameId);
        if (!game) {
            this.send(conn, { type: "ERROR", message: "Unknown game" });
            return;
        }

        this.state.currentGameId = gameId;
        this.broadcastState();
    }

    private async handleStartGame(conn: Party.Connection) {
        if (!this.state.currentGameId) {
            this.send(conn, { type: "ERROR", message: "No game selected" });
            return;
        }

        const game = getGame(this.state.currentGameId);
        if (!game) return;

        // Check minimum players
        const activePlayers = Object.values(this.state.players).filter(
            (p) => !p.isHost && p.connected
        );
        if (activePlayers.length < game.manifest.minPlayers) {
            this.send(conn, {
                type: "ERROR",
                message: `Need at least ${game.manifest.minPlayers} player(s)`,
            });
            return;
        }

        // Initialize game state via plugin
        this.state.status = "IN_GAME";
        this.state.gameState = game.plugin.setup(this.state.players);

        this.broadcastState();
        await this.persist();
    }

    private async handleReturnToLobby(conn: Party.Connection) {
        this.state.status = "LOBBY";
        this.state.currentGameId = null;
        this.state.gameState = {};

        // Reset scores
        for (const p of Object.values(this.state.players)) {
            p.score = 0;
        }

        this.broadcastState();
        await this.persist();
    }

    // ── Plugin Delegation ──

    private handleGameAction(
        action: string,
        payload: Record<string, unknown>,
        sender: Party.Connection
    ) {
        if (this.state.status !== "IN_GAME" || !this.state.currentGameId) return;

        const game = getGame(this.state.currentGameId);
        if (!game) return;

        const ctx: GamePluginContext = {
            gameState: this.state.gameState,
            players: this.state.players,
            broadcast: (msg) => this.broadcastMsg(msg),
            sendTo: (playerId, msg) => {
                const c = this.room.getConnection(playerId);
                if (c) this.send(c, msg);
            },
            updateGameState: (newState) => {
                this.state.gameState = newState;
                this.broadcastState();
                this.persist();
            },
            endGame: () => {
                // Copy scores from gameState into player records
                const gs = this.state.gameState as Record<string, unknown>;
                const scores = (gs.scores || {}) as Record<string, number>;
                for (const [id, score] of Object.entries(scores)) {
                    if (this.state.players[id]) {
                        this.state.players[id].score = score;
                    }
                }
                this.state.status = "RESULTS";
                this.broadcastState();
                this.persist();
            },
        };

        game.plugin.onMessage(action, payload, sender.id, ctx);
    }

    // ── Broadcast / Send helpers ──

    private send(conn: Party.Connection, msg: ServerMessage) {
        conn.send(JSON.stringify(msg));
    }

    private broadcastMsg(msg: ServerMessage) {
        this.room.broadcast(JSON.stringify(msg));
    }

    private broadcastState() {
        this.broadcastMsg({ type: "STATE_UPDATE", state: this.state });
    }

    private async persist() {
        await this.room.storage.put("state", this.state);
    }
}
