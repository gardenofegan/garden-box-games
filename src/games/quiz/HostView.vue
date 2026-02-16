<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import type { RoomState, ClientMessage } from '@/shared/types'

// ── Props ──
const props = defineProps<{
  roomState: RoomState | null
  send: (msg: ClientMessage) => void
  onGameEvent: (handler: (event: string, payload: Record<string, unknown>) => void) => void
  returnToLobby: () => void
}>()

// ── State ──
const currentQuestion = ref<{ question: string; options: string[]; questionIndex: number; totalQuestions: number; duration: number } | null>(null)
const timeLeft = ref(0)
const timerInterval = ref<ReturnType<typeof setInterval> | null>(null)
const revealData = ref<{ correctIndex: number; answers: Record<string, number | null>; scores: Record<string, number>; questionIndex: number; totalQuestions: number } | null>(null)
const phase = ref<'WAITING' | 'QUESTION' | 'REVEAL' | 'GAME_OVER'>('WAITING')
const finalScores = ref<Record<string, number>>({})
const answeredPlayers = ref(0)
const totalPlayers = ref(0)

// ── Players ──
const players = computed(() => {
  if (!props.roomState) return []
  return Object.values(props.roomState.players).filter(p => !p.isHost)
})

const sortedScores = computed(() => {
  const scores = phase.value === 'GAME_OVER' ? finalScores.value : (revealData.value?.scores || {})
  if (!props.roomState) return []
  return Object.entries(scores)
    .map(([id, score]) => ({
      id,
      name: props.roomState!.players[id]?.name || 'Unknown',
      score,
    }))
    .sort((a, b) => b.score - a.score)
})

// ── Timer ──
function startTimer(duration: number) {
  stopTimer()
  timeLeft.value = duration
  timerInterval.value = setInterval(() => {
    timeLeft.value = Math.max(0, timeLeft.value - 0.1)
    if (timeLeft.value <= 0) {
      stopTimer()
      // Tell server time's up
      props.send({ type: 'GAME_ACTION', action: 'TIME_UP', payload: {} })
    }
  }, 100)
}

function stopTimer() {
  if (timerInterval.value) {
    clearInterval(timerInterval.value)
    timerInterval.value = null
  }
}

// ── Game Events ──
onMounted(() => {
  // Kick off the first question
  props.send({ type: 'GAME_ACTION', action: 'START_QUESTIONS', payload: {} })

  props.onGameEvent((event, payload) => {
    switch (event) {
      case 'NEW_QUESTION':
        currentQuestion.value = payload as typeof currentQuestion.value
        revealData.value = null
        answeredPlayers.value = 0
        totalPlayers.value = players.value.length
        phase.value = 'QUESTION'
        startTimer(payload.duration as number)
        break

      case 'PLAYER_ANSWERED':
        answeredPlayers.value = payload.answeredCount as number
        totalPlayers.value = payload.totalPlayers as number
        break

      case 'REVEAL_ANSWER':
        stopTimer()
        revealData.value = payload as typeof revealData.value
        phase.value = 'REVEAL'
        break

      case 'GAME_OVER':
        stopTimer()
        finalScores.value = payload.scores as Record<string, number>
        phase.value = 'GAME_OVER'
        break
    }
  })
})

function nextQuestion() {
  props.send({ type: 'GAME_ACTION', action: 'NEXT_QUESTION', payload: {} })
}

const timerPercentage = computed(() => {
  if (!currentQuestion.value) return 100
  return (timeLeft.value / currentQuestion.value.duration) * 100
})

const timerColor = computed(() => {
  if (timerPercentage.value > 50) return 'var(--color-accent)'
  if (timerPercentage.value > 25) return 'var(--color-warning)'
  return 'var(--color-danger)'
})
</script>

<template>
  <div class="host-quiz">
    <!-- WAITING -->
    <template v-if="phase === 'WAITING'">
      <div class="text-center" style="padding-top: 30vh;">
        <div class="spinner"></div>
        <p class="text-muted mt-4">Starting the quiz...</p>
      </div>
    </template>

    <!-- QUESTION PHASE -->
    <template v-else-if="phase === 'QUESTION' && currentQuestion">
      <div class="question-screen slide-up">
        <div class="question-header">
          <span class="question-counter">
            Question {{ currentQuestion.questionIndex + 1 }} / {{ currentQuestion.totalQuestions }}
          </span>
          <span class="timer-display">{{ Math.ceil(timeLeft) }}s</span>
        </div>

        <div class="timer-bar">
          <div class="timer-bar-fill" :style="{ width: timerPercentage + '%', background: timerColor }"></div>
        </div>

        <div class="question-card glass">
          <h2 class="question-text">{{ currentQuestion.question }}</h2>
        </div>

        <div class="options-grid">
          <div v-for="(opt, i) in currentQuestion.options" :key="i" class="option-display" :class="['opt-' + i]">
            <span class="option-letter">{{ ['A', 'B', 'C', 'D'][i] }}</span>
            <span>{{ opt }}</span>
          </div>
        </div>

        <div class="answer-status text-muted">
          {{ answeredPlayers }} / {{ totalPlayers }} players answered
        </div>
      </div>
    </template>

    <!-- REVEAL PHASE -->
    <template v-else-if="phase === 'REVEAL' && revealData && currentQuestion">
      <div class="reveal-screen slide-up">
        <div class="question-header">
          <span class="question-counter">
            Question {{ revealData.questionIndex + 1 }} / {{ revealData.totalQuestions }}
          </span>
        </div>

        <div class="question-card glass" style="padding: 20px;">
          <h3 style="font-size: 1.1rem;">{{ currentQuestion.question }}</h3>
        </div>

        <div class="options-grid">
          <div
            v-for="(opt, i) in currentQuestion.options"
            :key="i"
            class="option-display"
            :class="[
              'opt-' + i,
              i === revealData.correctIndex ? 'correct' : 'incorrect'
            ]"
          >
            <span class="option-letter">{{ ['A', 'B', 'C', 'D'][i] }}</span>
            <span>{{ opt }}</span>
            <span v-if="i === revealData.correctIndex" class="correct-badge">✓</span>
          </div>
        </div>

        <!-- Scoreboard -->
        <div class="scoreboard glass">
          <h3 style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--color-text-muted); margin-bottom: 12px;">Scores</h3>
          <div v-for="(entry, idx) in sortedScores" :key="entry.id" class="score-row">
            <span class="score-rank">{{ idx + 1 }}</span>
            <span class="score-name">{{ entry.name }}</span>
            <span class="score-value text-gradient">{{ entry.score }}</span>
          </div>
        </div>

        <button class="btn btn-primary btn-lg w-full" @click="nextQuestion">
          {{ revealData.questionIndex + 1 < revealData.totalQuestions ? 'Next Question →' : 'See Final Results' }}
        </button>
      </div>
    </template>

    <!-- GAME OVER -->
    <template v-else-if="phase === 'GAME_OVER'">
      <div class="game-over-screen slide-up">
        <h1 class="text-gradient" style="font-size: 2.5rem; font-weight: 900;">🏆 Game Over!</h1>

        <div class="podium">
          <div v-for="(entry, idx) in sortedScores.slice(0, 3)" :key="entry.id" class="podium-entry glass" :class="'place-' + idx">
            <span class="podium-medal">{{ ['🥇', '🥈', '🥉'][idx] }}</span>
            <span class="podium-name">{{ entry.name }}</span>
            <span class="podium-score text-gradient">{{ entry.score }} pts</span>
          </div>
        </div>

        <div v-if="sortedScores.length > 3" class="rest-scores glass">
          <div v-for="(entry, idx) in sortedScores.slice(3)" :key="entry.id" class="score-row">
            <span class="score-rank">{{ idx + 4 }}</span>
            <span class="score-name">{{ entry.name }}</span>
            <span class="score-value">{{ entry.score }}</span>
          </div>
        </div>

        <button class="btn btn-accent btn-lg w-full mt-6" @click="returnToLobby">
          ← Back to Lobby
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.host-quiz {
  padding: 20px;
  max-width: 800px;
  margin: 0 auto;
}

.question-screen,
.reveal-screen,
.game-over-screen {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.question-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.question-counter {
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.timer-display {
  font-size: 1.5rem;
  font-weight: 900;
  color: var(--color-accent-light);
}

.question-card {
  padding: 36px;
  text-align: center;
}

.question-text {
  font-size: 1.8rem;
  font-weight: 700;
  line-height: 1.3;
}

.options-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.option-display {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 1.05rem;
  color: white;
  position: relative;
}

.opt-0 { background: #ef4444; }
.opt-1 { background: #3b82f6; }
.opt-2 { background: #f59e0b; }
.opt-3 { background: #10b981; }

.option-display.incorrect {
  opacity: 0.35;
}

.option-display.correct {
  box-shadow: 0 0 25px rgba(16, 185, 129, 0.6);
  transform: scale(1.03);
}

.option-letter {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.2);
  font-weight: 900;
  font-size: 0.9rem;
  flex-shrink: 0;
}

.correct-badge {
  position: absolute;
  right: 16px;
  font-size: 1.4rem;
}

.answer-status {
  text-align: center;
  font-size: 0.9rem;
  font-weight: 600;
}

.scoreboard {
  padding: 20px;
}

.score-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--color-border);
}

.score-row:last-child { border-bottom: none; }

.score-rank {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: var(--color-surface-alt);
  font-weight: 900;
  font-size: 0.8rem;
  flex-shrink: 0;
}

.score-name { flex: 1; font-weight: 600; }
.score-value { font-weight: 900; font-size: 1.1rem; }

.podium {
  display: flex;
  justify-content: center;
  gap: 16px;
  margin: 20px 0;
}

.podium-entry {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 20px;
  min-width: 140px;
}

.place-0 { order: 0; }
.place-1 { order: -1; }
.place-2 { order: 1; }

.podium-medal { font-size: 2.5rem; }
.podium-name { font-weight: 700; font-size: 1.1rem; }
.podium-score { font-size: 1.2rem; font-weight: 900; }

.rest-scores { padding: 16px; }

.spinner {
  width: 40px;
  height: 40px;
  border: 4px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  margin: 0 auto;
}
</style>
