# Project: "The Hub" – Modular Local Multiplayer Engine

**Stack:** PartyKit (Backend), Vue 3 (Frontend), Tailwind CSS

## 1. System Overview

A "Jackbox-style" game engine where a central **Host** (Big Screen) creates a room with a 4-letter code, and **Controllers** (Smartphones) join to play. The system must support a "Modular Plugin" architecture where the Core handles networking, and Minigames handle specific logic/UI.

## 2. Core Architecture Requirements

### A. The State Machine

The application state must be managed by the **PartyKit Server** (Source of Truth).

* **Room State:** * `roomCode`: 4-character string.
* `status`: `LOBBY`, `GAME_LOADING`, `IN_GAME`, `RESULTS`.
* `players`: An object/map of connected users `{ id, name, score, isHost }`.
* `currentGameId`: The ID of the active minigame plugin.
* `gameState`: A flexible object that the active minigame can read/write to.



### B. The Plugin Interface (The "Contract")

Every minigame must follow a strict structure so the Core can load it dynamically.

* **Server-Side:** A minigame logic file that exports an `onMessage` handler and a `setup` function to initialize `gameState`.
* **Client-Side (Vue):** * `HostView.vue`: The big-screen UI for that game.
* `ControllerView.vue`: The smartphone UI for that game.



## 3. Technical Requirements

### 1. Networking (PartyKit)

* Implement a single `server.ts` that manages rooms via `room.id`.
* **Lobby Logic:** Generate a unique 4-letter code. Prevent more than 8 players (configurable).
* **Message Routing:** The server must distinguish between "Core" messages (e.g., `START_GAME`) and "Plugin" messages (e.g., `SUBMIT_ANSWER`).
* **Persistence:** Use `room.storage` to allow players to reconnect if their phone browser refreshes.

### 2. Frontend (Vue 3 + Vite)

* **Dynamic Component Loading:** Use `<component :is="activeGameComponent" />` to swap between the Lobby and the Minigame UI.
* **Role Detection:** The app must detect if it is the "Host" (based on a URL param like `?host=true`) or a "Player."
* **QR Generation:** The Host screen must display a QR code containing the join URL.

## 4. Feature Roadmap for Coding Assistant

### Step 1: The "Connection Shell"

* Build the PartyKit server that assigns a 4-letter room code.
* Build the Vue landing page where users enter a name and code.
* Build the Lobby screen showing a list of players as they join.

### Step 2: The Plugin Loader

* Create a folder `/games`. Inside, create a `quiz-game` folder.
* Implement a system where the Host can select "Quiz Game" from the lobby, triggering a state change to `status: IN_GAME`.
* The Vue app should dynamically import the `HostView` and `ControllerView` for the selected game.

### Step 3: Example Implementation (Simple Quiz)

* **Game Logic:** Server sends a question to everyone.
* **Controller:** Shows 4 buttons.
* **Host:** Shows the question and a timer. Once the timer hits zero, show who got it right.

---

## 5. Instructions for the Coding Assistant

> "Please build the project following the **Modular Game Hub** design. Use **TypeScript** for the PartyKit server. In the Vue frontend, use the **Composition API**. Ensure that the minigame logic is completely separated from the room-joining logic, so I can add a `new-game/` folder later without touching the `lobby/` code."
