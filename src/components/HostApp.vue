<script setup lang="ts">
import { ref, computed, onMounted, watch, defineAsyncComponent, markRaw, type Component } from 'vue'
import { usePartySocket } from '@/composables/usePartySocket'
import type { GameManifest } from '@/shared/types'
import QRCode from 'qrcode'

const { roomState, connectionStatus, send, connect, onGameEvent, error } = usePartySocket()

// ── State ──
const availableGames = ref<GameManifest[]>([])
const qrDataUrl = ref('')
const activeGameComponent = ref<Component | null>(null)

// ── Game registry for dynamic imports ──
const gameHostViews: Record<string, () => Promise<{ default: Component }>> = {
  quiz: () => import('@/games/quiz/HostView.vue'),
}

// ── Computed ──
const players = computed(() => {
  if (!roomState.value) return []
  return Object.values(roomState.value.players).filter((p) => !p.isHost)
})

const roomCode = computed(() => roomState.value?.roomCode || '----')
const status = computed(() => roomState.value?.status || 'LOBBY')
const selectedGameId = computed(() => roomState.value?.currentGameId)

const joinUrl = computed(() => {
  const base = window.location.origin
  return `${base}/?code=${roomCode.value}`
})

// ── Connect on mount ──
onMounted(() => {
  // Generate a 4-letter room code and use it as the PartyKit room ID.
  // Both host and players will connect to this same room.
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  let code = ''
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  connect(code)
})

// ── Listen for game events ──
onGameEvent((event, payload) => {
  if (event === 'AVAILABLE_GAMES') {
    availableGames.value = (payload.games as unknown) as GameManifest[]
  }
})

// ── Generate QR code when room code changes ──
watch(roomCode, async (code) => {
  if (code && code !== '----') {
    try {
      qrDataUrl.value = await QRCode.toDataURL(joinUrl.value, {
        width: 200,
        margin: 2,
        color: { dark: '#a78bfa', light: '#0a0a1a' },
      })
    } catch (err) {
      console.error('QR generation failed:', err)
    }
  }
})

// ── Dynamic game component loading ──
watch(status, (s) => {
  if ((s === 'IN_GAME' || s === 'RESULTS') && selectedGameId.value) {
    const loader = gameHostViews[selectedGameId.value]
    if (loader) {
      activeGameComponent.value = markRaw(
        defineAsyncComponent(loader)
      )
    }
  } else {
    activeGameComponent.value = null
  }
})

// ── Actions ──
function selectGame(gameId: string) {
  send({ type: 'SELECT_GAME', gameId })
}

function startGame() {
  send({ type: 'START_GAME' })
}

function returnToLobby() {
  send({ type: 'RETURN_TO_LOBBY' })
}
</script>

<template>
  <div class="host-container">
    <!-- Connection Status Bar -->
    <div class="status-bar" :class="connectionStatus">
      <span class="status-dot"></span>
      {{ connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'connecting' ? 'Connecting...' :
      'Disconnected' }}
    </div>

    <!-- Error Toast -->
    <Transition name="toast">
      <div v-if="error" class="error-toast">{{ error }}</div>
    </Transition>

    <!-- LOBBY VIEW -->
    <template v-if="status === 'LOBBY'">
      <div class="lobby-layout fade-in">
        <!-- Header -->
        <div class="text-center">
          <h1 class="logo">THE HUB</h1>
          <p class="text-muted mt-2">Game Night Starts Here</p>
        </div>

        <!-- Room Code + QR -->
        <div class="join-panel glass">
          <p class="text-muted mb-2" style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.1em;">Join
            Code</p>
          <div class="room-code">{{ roomCode }}</div>
          <img v-if="qrDataUrl" :src="qrDataUrl" alt="QR Code to join" class="qr-img mt-4" />
          <p class="text-muted mt-2" style="font-size: 0.8rem;">{{ joinUrl }}</p>
        </div>

        <!-- Players -->
        <div class="players-section">
          <h2 class="section-title">
            Players <span class="player-count">{{ players.length }}/{{ roomState?.config.maxPlayers || 8 }}</span>
          </h2>
          <div class="player-list">
            <div v-for="player in players" :key="player.id" class="player-chip"
              :class="{ disconnected: !player.connected }">
              <span class="player-avatar">{{ player.name[0]?.toUpperCase() }}</span>
              {{ player.name }}
            </div>
            <div v-if="players.length === 0" class="text-muted text-center" style="padding: 20px;">
              Waiting for players to join...
            </div>
          </div>
        </div>

        <!-- Game Selection -->
        <div class="game-select-section">
          <h2 class="section-title">Choose a Game</h2>
          <div class="game-cards">
            <button v-for="game in availableGames" :key="game.id" class="game-card glass"
              :class="{ selected: selectedGameId === game.id }" @click="selectGame(game.id)">
              <span class="game-icon">{{ game.icon }}</span>
              <span class="game-name">{{ game.name }}</span>
              <span class="game-desc text-muted">{{ game.description }}</span>
              <span class="game-players text-muted">{{ game.minPlayers }}–{{ game.maxPlayers }} players</span>
            </button>
          </div>
        </div>

        <!-- Start Button -->
        <button class="btn btn-primary btn-lg w-full" :disabled="!selectedGameId || players.length === 0"
          @click="startGame">
          🚀 Start Game
        </button>
      </div>
    </template>

    <!-- IN-GAME / RESULTS VIEW (Dynamic) -->
    <template v-else-if="activeGameComponent">
      <component :is="activeGameComponent" :room-state="roomState" :send="send" :on-game-event="onGameEvent"
        :return-to-lobby="returnToLobby" />
    </template>

    <!-- LOADING -->
    <template v-else>
      <div class="text-center" style="padding-top: 40vh;">
        <div class="spinner"></div>
        <p class="text-muted mt-4">Loading game...</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.host-container {
  min-height: 100vh;
  max-width: 900px;
  margin: 0 auto;
  padding: 20px;
}

.status-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  width: fit-content;
  margin: 0 auto 20px;
}

.status-bar.connected {
  background: rgba(16, 185, 129, 0.15);
  color: var(--color-success);
}

.status-bar.connecting {
  background: rgba(245, 158, 11, 0.15);
  color: var(--color-warning);
  animation: pulse 1.5s infinite;
}

.status-bar.disconnected {
  background: rgba(239, 68, 68, 0.15);
  color: var(--color-danger);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: currentColor;
}

.error-toast {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  padding: 12px 24px;
  background: var(--color-danger);
  color: white;
  border-radius: var(--radius-sm);
  font-weight: 600;
  z-index: 100;
  box-shadow: 0 4px 20px rgba(239, 68, 68, 0.4);
}

.toast-enter-active,
.toast-leave-active {
  transition: all 0.3s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-20px);
}

.lobby-layout {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.logo {
  font-size: 3.5rem;
  font-weight: 900;
  letter-spacing: 0.15em;
  background: linear-gradient(135deg, var(--color-primary-light), var(--color-accent-light));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.join-panel {
  text-align: center;
  padding: 32px;
}

.qr-img {
  width: 160px;
  height: 160px;
  border-radius: var(--radius-sm);
  margin: 0 auto;
  display: block;
}

.section-title {
  font-size: 1rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  color: var(--color-text-muted);
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.player-count {
  font-size: 0.8rem;
  padding: 2px 10px;
  background: var(--color-surface-alt);
  border-radius: 999px;
  font-weight: 600;
}

.player-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.player-avatar {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--color-primary), var(--color-accent));
  font-weight: 900;
  font-size: 0.8rem;
  flex-shrink: 0;
}

.game-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}

.game-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 20px;
  cursor: pointer;
  transition: all 0.2s ease;
  border: 2px solid transparent;
  text-align: center;
  background: rgba(18, 18, 42, 0.7);
  font-family: var(--font-main);
  color: var(--color-text);
}

.game-card:hover {
  border-color: var(--color-primary);
  transform: translateY(-2px);
}

.game-card.selected {
  border-color: var(--color-accent);
  box-shadow: 0 0 25px rgba(6, 182, 212, 0.3);
}

.game-icon {
  font-size: 2.5rem;
}

.game-name {
  font-weight: 700;
  font-size: 1.05rem;
}

.game-desc {
  font-size: 0.8rem;
}

.game-players {
  font-size: 0.75rem;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 4px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
