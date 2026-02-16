# The Hub 🎈

A Jackbox-style local multiplayer game engine. A **Host** (big screen) creates a room, and **Players** (phones) join via a 4-letter code to play party games together.

## Tech Stack

- **Server:** [PartyKit](https://partykit.io/) (real-time WebSocket rooms)
- **Frontend:** Vue 3 + Vite + TypeScript
- **Styling:** Tailwind CSS v4

## Getting Started

```bash
# Install dependencies
npm install

# Start both servers (in separate terminals)
npx partykit dev    # WebSocket server → http://localhost:1999
npm run dev         # Frontend → http://localhost:5173
```

**Host screen:** [http://localhost:5173/?host=true](http://localhost:5173/?host=true)  
**Player screen:** [http://localhost:5173/](http://localhost:5173/) — enter the 4-letter code shown on the host

## Project Structure

```
src/
├── server/            # PartyKit server (source of truth)
│   ├── index.ts       # State machine + message routing
│   └── game-registry.ts
├── shared/
│   └── types.ts       # Shared types (room state, messages, plugin contract)
├── composables/
│   └── usePartySocket.ts
├── components/
│   ├── HostApp.vue    # Big screen: lobby, QR code, game picker
│   └── PlayerApp.vue  # Phone: join screen, controller
├── games/
│   └── quiz/          # Example minigame plugin
│       ├── server.ts
│       ├── HostView.vue
│       └── ControllerView.vue
├── App.vue
├── main.ts
└── style.css
```

## Adding a New Game

1. Create a folder under `src/games/your-game/` with:
   - `server.ts` — exports a `GamePluginServer` and `GameManifest`
   - `HostView.vue` — big screen UI
   - `ControllerView.vue` — phone UI

2. Register it in `src/server/game-registry.ts`

3. Add dynamic imports in `HostApp.vue` and `PlayerApp.vue`

## License

MIT
