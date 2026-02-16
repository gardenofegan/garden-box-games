/* ──────────────────────────────────────────────────────────
   Quiz Game — Server-side Plugin
   ────────────────────────────────────────────────────────── */

import type {
    GamePluginServer,
    GamePluginContext,
    GameManifest,
    Player,
} from "../../shared/types";

// ── Manifest ──

export const quizManifest: GameManifest = {
    id: "quiz",
    name: "Trivia Showdown",
    description: "Answer questions fast to score points!",
    minPlayers: 1,
    maxPlayers: 8,
    icon: "🧠",
};

// ── Question bank ──

interface Question {
    question: string;
    options: string[];
    correctIndex: number;
}

const QUESTION_BANK: Question[] = [
    {
        question: "What planet is known as the Red Planet?",
        options: ["Venus", "Mars", "Jupiter", "Saturn"],
        correctIndex: 1,
    },
    {
        question: "What is the largest ocean on Earth?",
        options: ["Atlantic", "Indian", "Arctic", "Pacific"],
        correctIndex: 3,
    },
    {
        question: "Which element has the symbol 'O'?",
        options: ["Gold", "Osmium", "Oxygen", "Iron"],
        correctIndex: 2,
    },
    {
        question: "Who painted the Mona Lisa?",
        options: ["Van Gogh", "Picasso", "Da Vinci", "Rembrandt"],
        correctIndex: 2,
    },
    {
        question: "What is the speed of light in km/s (approx)?",
        options: ["150,000", "300,000", "450,000", "600,000"],
        correctIndex: 1,
    },
    {
        question: "Which country has the most people?",
        options: ["USA", "India", "China", "Indonesia"],
        correctIndex: 1,
    },
    {
        question: "What year did the Titanic sink?",
        options: ["1905", "1912", "1920", "1898"],
        correctIndex: 1,
    },
    {
        question: "What is the hardest natural substance?",
        options: ["Gold", "Iron", "Diamond", "Quartz"],
        correctIndex: 2,
    },
    {
        question: "Which language has the most native speakers?",
        options: ["English", "Spanish", "Hindi", "Mandarin"],
        correctIndex: 3,
    },
    {
        question: "What is the smallest prime number?",
        options: ["0", "1", "2", "3"],
        correctIndex: 2,
    },
];

// ── Quiz State ──

export interface QuizGameState {
    phase: "SHOWING_QUESTION" | "REVEALING_ANSWER" | "GAME_OVER";
    currentQuestionIndex: number;
    questions: Question[];
    answers: Record<string, number | null>; // playerId → selected option index
    scores: Record<string, number>;
    questionStartTime: number;
    questionDuration: number; // seconds
    totalQuestions: number;
}

// ── Helpers ──

function shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function sendQuestionToAll(ctx: GamePluginContext) {
    const gs = ctx.gameState as unknown as QuizGameState;
    const q = gs.questions[gs.currentQuestionIndex];
    ctx.broadcast({
        type: "GAME_EVENT",
        event: "NEW_QUESTION",
        payload: {
            questionIndex: gs.currentQuestionIndex,
            totalQuestions: gs.totalQuestions,
            question: q.question,
            options: q.options,
            duration: gs.questionDuration,
        },
    });
}

// ── Plugin Implementation ──

export const quizServerPlugin: GamePluginServer = {
    setup(players: Record<string, Player>): Record<string, unknown> {
        const totalQ = 5;
        const questions = shuffle(QUESTION_BANK).slice(0, totalQ);
        const scores: Record<string, number> = {};
        for (const id of Object.keys(players)) {
            scores[id] = 0;
        }
        const state: QuizGameState = {
            phase: "SHOWING_QUESTION",
            currentQuestionIndex: 0,
            questions,
            answers: {},
            scores,
            questionStartTime: Date.now(),
            questionDuration: 15,
            totalQuestions: totalQ,
        };
        return state as unknown as Record<string, unknown>;
    },

    onMessage(
        action: string,
        payload: Record<string, unknown>,
        senderId: string,
        ctx: GamePluginContext
    ) {
        const gs = ctx.gameState as unknown as QuizGameState;

        switch (action) {
            case "SUBMIT_ANSWER": {
                if (gs.phase !== "SHOWING_QUESTION") return;
                if (gs.answers[senderId] !== undefined) return; // already answered

                const selectedIndex = payload.answerIndex as number;
                gs.answers[senderId] = selectedIndex;

                const q = gs.questions[gs.currentQuestionIndex];
                if (selectedIndex === q.correctIndex) {
                    // Speed bonus: up to 100 bonus points based on time remaining
                    const elapsed = (Date.now() - gs.questionStartTime) / 1000;
                    const remaining = Math.max(0, gs.questionDuration - elapsed);
                    const speedBonus = Math.round(
                        (remaining / gs.questionDuration) * 100
                    );
                    gs.scores[senderId] = (gs.scores[senderId] || 0) + 100 + speedBonus;
                }

                // Notify host that someone answered
                ctx.broadcast({
                    type: "GAME_EVENT",
                    event: "PLAYER_ANSWERED",
                    payload: {
                        playerId: senderId,
                        answeredCount: Object.keys(gs.answers).length,
                        totalPlayers: Object.keys(ctx.players).length,
                    },
                });

                // Check if everyone answered
                const activePlayers = Object.values(ctx.players).filter(
                    (p) => p.connected && !p.isHost
                );
                const allAnswered = activePlayers.every(
                    (p) => gs.answers[p.id] !== undefined
                );

                if (allAnswered) {
                    revealAnswer(gs, ctx);
                }

                ctx.updateGameState(gs as unknown as Record<string, unknown>);
                break;
            }

            case "TIME_UP": {
                if (gs.phase !== "SHOWING_QUESTION") return;
                revealAnswer(gs, ctx);
                ctx.updateGameState(gs as unknown as Record<string, unknown>);
                break;
            }

            case "NEXT_QUESTION": {
                if (gs.phase !== "REVEALING_ANSWER") return;
                gs.currentQuestionIndex++;

                if (gs.currentQuestionIndex >= gs.totalQuestions) {
                    // Game over
                    gs.phase = "GAME_OVER";
                    ctx.broadcast({
                        type: "GAME_EVENT",
                        event: "GAME_OVER",
                        payload: { scores: gs.scores },
                    });
                    ctx.updateGameState(gs as unknown as Record<string, unknown>);
                    ctx.endGame();
                } else {
                    gs.phase = "SHOWING_QUESTION";
                    gs.answers = {};
                    gs.questionStartTime = Date.now();
                    ctx.updateGameState(gs as unknown as Record<string, unknown>);
                    sendQuestionToAll(ctx);
                }
                break;
            }

            case "START_QUESTIONS": {
                // Host triggers the first question broadcast
                sendQuestionToAll(ctx);
                break;
            }
        }
    },
};

function revealAnswer(gs: QuizGameState, ctx: GamePluginContext) {
    gs.phase = "REVEALING_ANSWER";
    const q = gs.questions[gs.currentQuestionIndex];
    ctx.broadcast({
        type: "GAME_EVENT",
        event: "REVEAL_ANSWER",
        payload: {
            correctIndex: q.correctIndex,
            answers: gs.answers,
            scores: gs.scores,
            questionIndex: gs.currentQuestionIndex,
            totalQuestions: gs.totalQuestions,
        },
    });
}
