<script setup lang="ts">
import { ref, computed, watch, defineAsyncComponent, markRaw, type Component, onMounted } from 'vue'
import { usePartySocket } from '@/composables/usePartySocket'

const { roomState, connectionStatus, playerId, send, connect, onGameEvent, error } = usePartySocket()

// ── State ──
const playerName = ref('')
const roomCodeInput = ref('')
const hasJoined = ref(false)
const activeGameComponent = ref<Component | null>(null)

// ── Game registry for dynamic imports ──
const gameControllerViews: Record<string, () => Promise<{ default: Component }>> = {
  quiz: () => import('@/games/quiz/ControllerView.vue'),
}

// ── Computed ──
const status = computed(() => roomState.value?.status || 'LOBBY')
const currentGameId = computed(() => roomState.value?.currentGameId)
const players = computed(() =>
  roomState.value ? Object.values(roomState.value.players).filter((p) => !p.isHost) : []
)
const myPlayer = computed(() => {
  if (!roomState.value || !playerId.value) return null
  return roomState.value.players[playerId.value] || null
})

// ── Auto-fill room code from URL ──
onMounted(() => {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  if (code) {
    roomCodeInput.value = code.toUpperCase()
  }
})

// ── Join handler ──
function joinRoom() {
  if (!playerName.value.trim() || !roomCodeInput.value.trim()) return

  // Connect to the PartyKit room using the code as room ID
  connect(roomCodeInput.value.trim().toUpperCase())

  // Wait for connection, then send JOIN
  const unwatch = watch(connectionStatus, (s) => {
    if (s === 'connected') {
      send({ type: 'JOIN', name: playerName.value.trim() })
      hasJoined.value = true
      unwatch()
    }
  }, { immediate: true })
}

// ── Dynamically load game component ──
watch(status, (s) => {
  if ((s === 'IN_GAME' || s === 'RESULTS') && currentGameId.value) {
    const loader = gameControllerViews[currentGameId.value]
    if (loader) {
      activeGameComponent.value = markRaw(
        defineAsyncComponent(loader)
      )
    }
  } else if (s === 'LOBBY') {
    activeGameComponent.value = null
  }
})
</script>

<template>
  <div class="player-container">
    <!-- Error Toast -->
    <Transition name="toast">
      <div v-if="error" class="error-toast">{{ error }}</div>
    </Transition>

    <!-- JOIN SCREEN -->
    <template v-if="!hasJoined">
      <div class="join-screen fade-in">
        <div class="text-center">
          <h1 class="logo-sm">THE HUB</h1>
          <p class="text-muted mt-1">Enter your name and game code</p>
        </div>

        <form class="join-form glass" @submit.prevent="joinRoom">
          <input
            v-model="playerName"
            class="input"
            placeholder="Your name"
            maxlength="16"
            autocomplete="off"
          />
          <input
            v-model="roomCodeInput"
            class="input input-code"
            placeholder="CODE"
            maxlength="4"
            autocomplete="off"
            @input="roomCodeInput = roomCodeInput.toUpperCase()"
          />
          <button class="btn btn-primary btn-lg w-full" type="submit" :disabled="!playerName.trim() || roomCodeInput.length !== 4">
            Join Game
          </button>
        </form>

        <div v-if="connectionStatus === 'connecting'" class="text-center text-muted mt-4" style="animation: pulse 1.5s infinite;">
          Connecting...
        </div>
      </div>
    </template>

    <!-- LOBBY WAITING -->
    <template v-else-if="status === 'LOBBY'">
      <div class="lobby-waiting fade-in">
        <div class="text-center">
          <h2 class="text-gradient" style="font-size: 1.5rem; font-weight: 900;">You're in!</h2>
          <p class="text-muted mt-2">Waiting for the host to start the game...</p>
        </div>

        <div class="my-info glass">
          <div class="player-avatar-lg">{{ myPlayer?.name[0]?.toUpperCase() }}</div>
          <h3 style="font-weight: 700; font-size: 1.2rem;">{{ myPlayer?.name }}</h3>
        </div>

        <div class="players-section">
          <p class="text-muted" style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.1em;">Players ({{ players.length }})</p>
          <div class="player-list mt-2">
            <div
              v-for="p in players"
              :key="p.id"
              class="player-chip"
              :class="{ disconnected: !p.connected }"
            >
              {{ p.name }}
            </div>
          </div>
        </div>

        <div class="waiting-animation">
          <span class="dot"></span>
          <span class="dot"></span>
          <span class="dot"></span>
        </div>
      </div>
    </template>

    <!-- IN-GAME / RESULTS VIEW -->
    <template v-else-if="activeGameComponent">
      <component
        :is="activeGameComponent"
        :room-state="roomState"
        :player-id="playerId"
        :send="send"
        :on-game-event="onGameEvent"
      />
    </template>

    <!-- LOADING -->
    <template v-else>
      <div class="text-center" style="padding-top: 40vh;">
        <div class="spinner"></div>
        <p class="text-muted mt-4">Loading...</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.player-container {
  min-height: 100vh;
  min-height: 100dvh;
  max-width: 480px;
  margin: 0 auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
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

.toast-enter-active, .toast-leave-active { transition: all 0.3s ease; }
.toast-enter-from, .toast-leave-to { opacity: 0; transform: translateX(-50%) translateY(-20px); }

.join-screen {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
}

.logo-sm {
  font-size: 2rem;
  font-weight: 900;
  letter-spacing: 0.15em;
  background: linear-gradient(135deg, var(--color-primary-light), var(--color-accent-light));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.join-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 28px;
}

.lobby-waiting {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 28px;
  padding-top: 60px;
}

.my-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 28px;
  width: 100%;
}

.player-avatar-lg {
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--color-primary), var(--color-accent));
  font-weight: 900;
  font-size: 1.5rem;
}

.players-section {
  width: 100%;
}

.player-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.waiting-animation {
  display: flex;
  gap: 8px;
  margin-top: 20px;
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--color-primary-light);
  animation: bounce 1.5s ease infinite;
}

.dot:nth-child(2) { animation-delay: 0.2s; }
.dot:nth-child(3) { animation-delay: 0.4s; }

@keyframes bounce {
  0%, 80%, 100% { transform: translateY(0); }
  40% { transform: translateY(-12px); }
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
  to { transform: rotate(360deg); }
}
</style>
