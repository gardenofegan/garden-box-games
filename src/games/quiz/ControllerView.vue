<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import type { RoomState, ClientMessage } from '@/shared/types'

// ── Props ──
const props = defineProps<{
  roomState: RoomState | null
  playerId: string | null
  send: (msg: ClientMessage) => void
  onGameEvent: (handler: (event: string, payload: Record<string, unknown>) => void) => void
}>()

// ── State ──
const currentQuestion = ref<{ question: string; options: string[]; questionIndex: number; totalQuestions: number; duration: number } | null>(null)
const selectedAnswer = ref<number | null>(null)
const locked = ref(false)
const phase = ref<'WAITING' | 'QUESTION' | 'REVEAL' | 'GAME_OVER'>('WAITING')
const revealData = ref<{ correctIndex: number; scores: Record<string, number> } | null>(null)
const gameOverScores = ref<Record<string, number>>({})
const timeLeft = ref(0)
const timerInterval = ref<ReturnType<typeof setInterval> | null>(null)

// ── My score ──
const myScore = computed(() => {
  if (phase.value === 'GAME_OVER' && props.playerId) {
    return gameOverScores.value[props.playerId] || 0
  }
  if (revealData.value && props.playerId) {
    return revealData.value.scores[props.playerId] || 0
  }
  return 0
})

// ── Timer ──
function startTimer(duration: number) {
  stopTimer()
  timeLeft.value = duration
  timerInterval.value = setInterval(() => {
    timeLeft.value = Math.max(0, timeLeft.value - 0.1)
  }, 100)
}

function stopTimer() {
  if (timerInterval.value) {
    clearInterval(timerInterval.value)
    timerInterval.value = null
  }
}

const timerPercentage = computed(() => {
  if (!currentQuestion.value) return 100
  return (timeLeft.value / currentQuestion.value.duration) * 100
})

// ── Game Events ──
onMounted(() => {
  props.onGameEvent((event, payload) => {
    switch (event) {
      case 'NEW_QUESTION':
        currentQuestion.value = payload as typeof currentQuestion.value
        selectedAnswer.value = null
        locked.value = false
        phase.value = 'QUESTION'
        startTimer(payload.duration as number)
        break

      case 'REVEAL_ANSWER':
        stopTimer()
        revealData.value = payload as typeof revealData.value
        phase.value = 'REVEAL'
        break

      case 'GAME_OVER':
        stopTimer()
        gameOverScores.value = payload.scores as Record<string, number>
        phase.value = 'GAME_OVER'
        break
    }
  })
})

// ── Submit Answer ──
function submitAnswer(index: number) {
  if (locked.value) return
  selectedAnswer.value = index
  locked.value = true
  props.send({
    type: 'GAME_ACTION',
    action: 'SUBMIT_ANSWER',
    payload: { answerIndex: index },
  })
}

const answerClasses = ['a', 'b', 'c', 'd']

function getOptionClass(i: number): string[] {
  const classes = [answerClasses[i]]

  if (phase.value === 'REVEAL' && revealData.value) {
    if (i === revealData.value.correctIndex) {
      classes.push('correct')
    } else if (selectedAnswer.value === i) {
      classes.push('incorrect')
    } else {
      classes.push('incorrect')
    }
    if (selectedAnswer.value === i) classes.push('selected')
  } else if (locked.value && selectedAnswer.value === i) {
    classes.push('selected')
  }

  return classes
}
</script>

<template>
  <div class="controller-quiz">
    <!-- WAITING -->
    <template v-if="phase === 'WAITING'">
      <div class="waiting-screen">
        <div class="spinner"></div>
        <p class="text-muted mt-4">Get ready...</p>
      </div>
    </template>

    <!-- QUESTION PHASE -->
    <template v-else-if="phase === 'QUESTION' && currentQuestion">
      <div class="question-phase slide-up">
        <div class="q-header">
          <span class="q-counter">Q{{ currentQuestion.questionIndex + 1 }}/{{ currentQuestion.totalQuestions }}</span>
          <span class="q-timer">{{ Math.ceil(timeLeft) }}s</span>
        </div>

        <div class="timer-bar" style="margin-bottom: 8px;">
          <div class="timer-bar-fill" :style="{ width: timerPercentage + '%' }"></div>
        </div>

        <div v-if="locked" class="locked-message slide-up">
          <span style="font-size: 2rem;">🔒</span>
          <p style="font-weight: 700;">Answer locked!</p>
          <p class="text-muted" style="font-size: 0.85rem;">Waiting for others...</p>
        </div>

        <div class="answer-grid" :class="{ 'is-locked': locked }">
          <button
            v-for="(opt, i) in currentQuestion.options"
            :key="i"
            class="answer-btn"
            :class="getOptionClass(i)"
            :disabled="locked"
            @click="submitAnswer(i)"
          >
            {{ opt }}
          </button>
        </div>
      </div>
    </template>

    <!-- REVEAL PHASE -->
    <template v-else-if="phase === 'REVEAL' && revealData && currentQuestion">
      <div class="reveal-phase slide-up">
        <div
          v-if="selectedAnswer === revealData.correctIndex"
          class="result-banner correct-banner"
        >
          <span style="font-size: 2.5rem;">🎉</span>
          <h2>Correct!</h2>
        </div>
        <div v-else class="result-banner wrong-banner">
          <span style="font-size: 2.5rem;">😬</span>
          <h2>Wrong!</h2>
        </div>

        <div class="answer-grid is-locked">
          <button
            v-for="(opt, i) in currentQuestion.options"
            :key="i"
            class="answer-btn"
            :class="getOptionClass(i)"
            disabled
          >
            {{ opt }}
          </button>
        </div>

        <div class="my-score glass">
          <span class="text-muted" style="font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.1em;">Your Score</span>
          <span class="score-number text-gradient">{{ myScore }}</span>
        </div>
      </div>
    </template>

    <!-- GAME OVER -->
    <template v-else-if="phase === 'GAME_OVER'">
      <div class="game-over-phase slide-up">
        <span style="font-size: 3rem;">🏆</span>
        <h2 class="text-gradient" style="font-size: 1.8rem; font-weight: 900;">Game Over!</h2>

        <div class="my-score glass">
          <span class="text-muted" style="font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.1em;">Final Score</span>
          <span class="score-number text-gradient">{{ myScore }}</span>
        </div>

        <p class="text-muted">Look at the big screen for results!</p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.controller-quiz {
  min-height: 100vh;
  min-height: 100dvh;
  padding: 16px;
  display: flex;
  flex-direction: column;
}

.waiting-screen {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.question-phase,
.reveal-phase,
.game-over-phase {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.game-over-phase {
  align-items: center;
  justify-content: center;
  gap: 20px;
}

.q-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.q-counter {
  font-weight: 700;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}

.q-timer {
  font-size: 1.2rem;
  font-weight: 900;
  color: var(--color-accent-light);
}

.locked-message {
  text-align: center;
  padding: 16px;
}

.answer-grid.is-locked {
  pointer-events: none;
}

.result-banner {
  text-align: center;
  padding: 20px;
  border-radius: var(--radius);
}

.correct-banner {
  background: rgba(16, 185, 129, 0.15);
  border: 1px solid rgba(16, 185, 129, 0.3);
}

.correct-banner h2 {
  color: var(--color-success);
  font-size: 1.5rem;
  font-weight: 900;
}

.wrong-banner {
  background: rgba(239, 68, 68, 0.15);
  border: 1px solid rgba(239, 68, 68, 0.3);
}

.wrong-banner h2 {
  color: var(--color-danger);
  font-size: 1.5rem;
  font-weight: 900;
}

.my-score {
  text-align: center;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.score-number {
  font-size: 2.5rem;
  font-weight: 900;
}

.spinner {
  width: 40px;
  height: 40px;
  border: 4px solid var(--color-border);
  border-top-color: var(--color-primary);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}
</style>
