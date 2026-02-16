/* ──────────────────────────────────────────────────────────
   usePartySocket — Vue composable for PartyKit connection
   ────────────────────────────────────────────────────────── */

import { ref, onUnmounted, type Ref } from "vue";
import PartySocket from "partysocket";
import type { RoomState, ClientMessage, ServerMessage } from "@/shared/types";

export type ConnectionStatus = "connecting" | "connected" | "disconnected";

export interface UsePartySocketReturn {
    roomState: Ref<RoomState | null>;
    connectionStatus: Ref<ConnectionStatus>;
    playerId: Ref<string | null>;
    error: Ref<string | null>;
    connect: (roomId: string) => void;
    send: (msg: ClientMessage) => void;
    onGameEvent: (handler: (event: string, payload: Record<string, unknown>) => void) => void;
    disconnect: () => void;
}

export function usePartySocket(): UsePartySocketReturn {
    const roomState = ref<RoomState | null>(null);
    const connectionStatus = ref<ConnectionStatus>("disconnected");
    const playerId = ref<string | null>(null);
    const error = ref<string | null>(null);

    let socket: PartySocket | null = null;
    let gameEventHandler: ((event: string, payload: Record<string, unknown>) => void) | null = null;

    function connect(roomId: string) {
        if (socket) {
            socket.close();
        }

        connectionStatus.value = "connecting";
        error.value = null;

        socket = new PartySocket({
            host: "localhost:1999",
            room: roomId,
        });

        socket.addEventListener("open", () => {
            connectionStatus.value = "connected";
        });

        socket.addEventListener("message", (evt) => {
            try {
                const msg = JSON.parse(evt.data) as ServerMessage;
                handleMessage(msg);
            } catch {
                console.error("Failed to parse server message", evt.data);
            }
        });

        socket.addEventListener("close", () => {
            connectionStatus.value = "disconnected";
        });

        socket.addEventListener("error", () => {
            error.value = "Connection error";
            connectionStatus.value = "disconnected";
        });
    }

    function handleMessage(msg: ServerMessage) {
        switch (msg.type) {
            case "STATE_UPDATE":
                roomState.value = msg.state;
                break;

            case "ASSIGNED_ID":
                playerId.value = msg.playerId;
                // Store for reconnection
                try {
                    sessionStorage.setItem("hub-player-id", msg.playerId);
                } catch { /* ignore */ }
                break;

            case "ERROR":
                error.value = msg.message;
                // Auto-clear after 5s
                setTimeout(() => {
                    if (error.value === msg.message) error.value = null;
                }, 5000);
                break;

            case "GAME_EVENT":
                if (gameEventHandler) {
                    gameEventHandler(msg.event, msg.payload);
                }
                break;

            case "PLAYER_JOINED":
            case "PLAYER_LEFT":
                // These are handled via STATE_UPDATE
                break;
        }
    }

    function send(msg: ClientMessage) {
        if (socket && connectionStatus.value === "connected") {
            socket.send(JSON.stringify(msg));
        }
    }

    function onGameEvent(handler: (event: string, payload: Record<string, unknown>) => void) {
        gameEventHandler = handler;
    }

    function disconnect() {
        if (socket) {
            socket.close();
            socket = null;
        }
        connectionStatus.value = "disconnected";
        roomState.value = null;
        playerId.value = null;
    }

    onUnmounted(() => {
        disconnect();
    });

    return {
        roomState,
        connectionStatus,
        playerId,
        error,
        connect,
        send,
        onGameEvent,
        disconnect,
    };
}
