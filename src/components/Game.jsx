"use client";

import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { Check, X, RotateCcw, BookOpen, Clock, GraduationCap, Dumbbell, Search, Flame, Layers } from "lucide-react";
import { WORDS } from "@/lib/words";
import { storageGet, storageSet } from "@/lib/storage";

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --- Deterministisk slump för Dagens utmaning: samma 10 ord hela dagen ---
function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function seededShuffle(arr, seedStr) {
  const rand = hashSeed(seedStr);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function buildRoundSeeded(entry, seedStr) {
  const [word, correct, ...wrongs] = entry;
  const used = new Set([correct, ...wrongs]);
  const rand = hashSeed(seedStr + word);
  const extra = pickCloseFiller(used, correct, rand);
  const options = seededShuffle([correct, ...wrongs, extra || "annat"], seedStr + word + "opt");
  return { word, correct, options };
}

const ALL_CORRECT = WORDS.map((w) => w[1]);

// Väljer det femte "fyllnads"-alternativet så att det inte sticker ut som
// uppenbart fel: vi tar ett litet urval slumpade ord och väljer det vars
// längd ligger närmast det korrekta svaret, ungefär som på riktiga
// högskoleprovet där distraktorer sällan avslöjar sig genom att se
// annorlunda ut än det rätta svaret.
function pickCloseFiller(usedSet, correctWord, randFn) {
  let best = null;
  let bestDiff = Infinity;
  for (let i = 0; i < 12; i++) {
    const candidate = ALL_CORRECT[Math.floor(randFn() * ALL_CORRECT.length)];
    if (usedSet.has(candidate)) continue;
    const diff = Math.abs(candidate.length - correctWord.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
    if (diff === 0) break;
  }
  return best;
}

// Bygger en fråga med FEM svarsalternativ (A–E), precis som på riktiga ORD-delen:
// de tre handplockade felalternativen + ett extra ord som valts för att inte
// vara ett uppenbart udda alternativ.
function buildRound(entry) {
  const [word, correct, ...wrongs] = entry;
  const used = new Set([correct, ...wrongs]);
  const extra = pickCloseFiller(used, correct, Math.random);
  const options = shuffle([correct, ...wrongs, extra || "annat"]);
  return { word, correct, options };
}

const PRACTICE_LENGTH = 20;
const PASS_LENGTH = 10; // som på riktiga provet: 10 uppgifter per provpass
const PASS_SECONDS = 180; // 3 minuter per provpass, exakt som högskoleprovet
const STATS_KEY = "ordforstaelse:stats:v2";

const DEFAULT_STATS = {
  practice: { gamesPlayed: 0, bestScore: 0, bestStreak: 0 },
  exam: { examsPlayed: 0, bestScore: 0 },
  missed: {},
  daily: { streak: 0, lastCompletedDate: null, bestStreak: 0, history: {} },
  activity: { streak: 0, bestStreak: 0, lastActiveDate: null, log: {} },
};

async function loadStats() {
  try {
    const res = await storageGet(STATS_KEY);
    if (res && res.value) {
      const parsed = JSON.parse(res.value);
      return {
        practice: { ...DEFAULT_STATS.practice, ...(parsed.practice || {}) },
        exam: { ...DEFAULT_STATS.exam, ...(parsed.exam || {}) },
        missed: parsed.missed || {},
        daily: { ...DEFAULT_STATS.daily, ...(parsed.daily || {}) },
        activity: { ...DEFAULT_STATS.activity, ...(parsed.activity || {}) },
      };
    }
  } catch (e) {
    // inga sparade stats ännu
  }
  return JSON.parse(JSON.stringify(DEFAULT_STATS));
}

async function saveStats(stats) {
  try {
    await storageSet(STATS_KEY, JSON.stringify(stats));
  } catch (e) {
    // tyst fallback om lagring misslyckas
  }
}

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Räknar upp den generella aktivitetsstreaken: en dag räknas så fort
// användaren avslutar VILKEN övning som helst (prov, övning, dagens
// utmaning, repetition eller flashkort).
function bumpActivity(s) {
  const key = todayKey();
  const activity = s.activity || DEFAULT_STATS.activity;
  if (activity.lastActiveDate === key) return s;
  const yKey = yesterdayKey();
  const kept = activity.lastActiveDate === yKey ? activity.streak : 0;
  const streak = kept + 1;
  const log = { ...(activity.log || {}) };
  log[key] = true;
  // behåll bara de senaste 60 dagarna så lagringen inte växer obegränsat
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 60);
  Object.keys(log).forEach((k) => {
    if (new Date(k) < cutoff) delete log[k];
  });
  return {
    ...s,
    activity: {
      streak,
      bestStreak: Math.max(activity.bestStreak || 0, streak),
      lastActiveDate: key,
      log,
    },
  };
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function OrdforstaelseGame() {
  const [phase, setPhase] = useState("mode");
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // Övningsläge
  const [pPool, setPPool] = useState([]);
  const [pIndex, setPIndex] = useState(0);
  const [pRound, setPRound] = useState(null);
  const [pScore, setPScore] = useState(0);
  const [pStreak, setPStreak] = useState(0);
  const [pBestStreak, setPBestStreak] = useState(0);
  const [pSelected, setPSelected] = useState(null);
  const [pMark, setPMark] = useState(null);
  const [pWrong, setPWrong] = useState([]);

  // Provläge
  const [examPool, setExamPool] = useState([]);
  const [examAnswers, setExamAnswers] = useState([]);
  const [passNum, setPassNum] = useState(0);
  const [currentQ, setCurrentQ] = useState(0);
  const [timeLeft, setTimeLeft] = useState(PASS_SECONDS);
  const timerRef = useRef(null);

  // Repetitionsläge (tränar bara ord du fått fel tidigare)
  const [rPool, setRPool] = useState([]);
  const [rIndex, setRIndex] = useState(0);
  const [rRound, setRRound] = useState(null);
  const [rScore, setRScore] = useState(0);
  const [rSelected, setRSelected] = useState(null);
  const [rMark, setRMark] = useState(null);
  const [rCleared, setRCleared] = useState([]); // ord som klarades av och plockas bort ur repetitionslistan
  const [rStillMissed, setRStillMissed] = useState([]);

  // Dagens utmaning (samma 10 ord för alla, en gång per dag)
  const [dPool, setDPool] = useState([]);
  const [dIndex, setDIndex] = useState(0);
  const [dRound, setDRound] = useState(null);
  const [dScore, setDScore] = useState(0);
  const [dSelected, setDSelected] = useState(null);
  const [dMark, setDMark] = useState(null);
  const [dAlreadyDone, setDAlreadyDone] = useState(false);
  const [dWrong, setDWrong] = useState([]);

  // Flashkort
  const [fPool, setFPool] = useState([]);
  const [fIndex, setFIndex] = useState(0);
  const [fFlipped, setFFlipped] = useState(false);
  const [fKnew, setFKnew] = useState([]);
  const [fMissed, setFMissed] = useState([]);

  useEffect(() => {
    loadStats().then((s) => {
      setStats(s);
      setStatsLoading(false);
    });
  }, []);

  useEffect(() => {
    if (phase !== "mode" || stats) return;
    loadStats().then((s) => {
      setStats(s);
      setStatsLoading(false);
    });
  }, [phase, stats]);

  // --- Övningsläge: logik ---
  const startPractice = useCallback(() => {
    const missedWords = stats ? Object.keys(stats.missed) : [];
    const reviewEntries = shuffle(WORDS.filter((w) => missedWords.includes(w[0]))).slice(0, 5);
    const reviewSet = new Set(reviewEntries.map((w) => w[0]));
    const restEntries = shuffle(WORDS.filter((w) => !reviewSet.has(w[0])));
    const p = [...reviewEntries, ...restEntries].slice(0, PRACTICE_LENGTH);
    const finalPool = shuffle(p);
    setPPool(finalPool);
    setPIndex(0);
    setPScore(0);
    setPStreak(0);
    setPBestStreak(0);
    setPWrong([]);
    setPSelected(null);
    setPMark(null);
    setPRound(buildRound(finalPool[0]));
    setPhase("practice-playing");
  }, [stats]);

  useEffect(() => {
    if (phase === "practice-playing" && pPool[pIndex]) {
      setPRound(buildRound(pPool[pIndex]));
      setPSelected(null);
      setPMark(null);
    }
  }, [pIndex, pPool, phase]);

  const handlePracticeAnswer = (opt) => {
    if (pSelected) return;
    setPSelected(opt);
    const isCorrect = opt === pRound.correct;
    setPMark(isCorrect ? "ratt" : "fel");
    if (isCorrect) {
      setPScore((s) => s + 1);
      setPStreak((s) => {
        const n = s + 1;
        setPBestStreak((b) => Math.max(b, n));
        return n;
      });
    } else {
      setPStreak(0);
      setPWrong((w) => [...w, { word: pRound.word, correct: pRound.correct }]);
    }
    setTimeout(() => {
      if (pIndex + 1 >= pPool.length) setPhase("practice-done");
      else setPIndex((i) => i + 1);
    }, 900);
  };

  useEffect(() => {
    if (phase !== "practice-done" || !stats) return;
    const newMissed = { ...stats.missed };
    pWrong.forEach((w) => {
      newMissed[w.word] = (newMissed[w.word] || 0) + 1;
    });
    const updated = bumpActivity({
      ...stats,
      practice: {
        gamesPlayed: stats.practice.gamesPlayed + 1,
        bestScore: Math.max(stats.practice.bestScore, pScore),
        bestStreak: Math.max(stats.practice.bestStreak, pBestStreak),
      },
      missed: newMissed,
    });
    setStats(updated);
    saveStats(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // --- Repetitionsläge: logik ---
  const startReview = useCallback(() => {
    if (!stats) return;
    const missedWords = Object.entries(stats.missed).sort((a, b) => b[1] - a[1]);
    const entries = missedWords
      .map(([word]) => WORDS.find((w) => w[0] === word))
      .filter(Boolean)
      .slice(0, 20);
    setRPool(entries);
    setRIndex(0);
    setRScore(0);
    setRCleared([]);
    setRStillMissed([]);
    setRSelected(null);
    setRMark(null);
    setRRound(buildRound(entries[0]));
    setPhase("review-playing");
  }, [stats]);

  useEffect(() => {
    if (phase === "review-playing" && rPool[rIndex]) {
      setRRound(buildRound(rPool[rIndex]));
      setRSelected(null);
      setRMark(null);
    }
  }, [rIndex, rPool, phase]);

  const handleReviewAnswer = (opt) => {
    if (rSelected) return;
    setRSelected(opt);
    const isCorrect = opt === rRound.correct;
    setRMark(isCorrect ? "ratt" : "fel");
    if (isCorrect) {
      setRScore((s) => s + 1);
      setRCleared((c) => [...c, rRound.word]);
    } else {
      setRStillMissed((c) => [...c, rRound.word]);
    }
    setTimeout(() => {
      if (rIndex + 1 >= rPool.length) setPhase("review-done");
      else setRIndex((i) => i + 1);
    }, 900);
  };

  useEffect(() => {
    if (phase !== "review-done" || !stats) return;
    const newMissed = { ...stats.missed };
    rCleared.forEach((word) => {
      // ett rätt svar minskar räknaren; vid 0 eller lägre plockas ordet bort helt
      const next = (newMissed[word] || 1) - 1;
      if (next <= 0) delete newMissed[word];
      else newMissed[word] = next;
    });
    rStillMissed.forEach((word) => {
      newMissed[word] = (newMissed[word] || 0) + 1;
    });
    const updated = bumpActivity({ ...stats, missed: newMissed });
    setStats(updated);
    saveStats(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // --- Dagens utmaning: logik ---
  const startDaily = useCallback(() => {
    if (!stats) return;
    const key = todayKey();
    const done = stats.daily.history && stats.daily.history[key] != null;
    const pool = seededShuffle(WORDS, key).slice(0, PASS_LENGTH);
    setDPool(pool);
    setDIndex(0);
    setDScore(0);
    setDSelected(null);
    setDMark(null);
    setDWrong([]);
    setDAlreadyDone(done);
    setDRound(buildRoundSeeded(pool[0], key));
    setPhase("daily-intro");
  }, [stats]);

  const beginDaily = useCallback(() => {
    setPhase("daily-playing");
  }, []);

  useEffect(() => {
    if (phase === "daily-playing" && dPool[dIndex]) {
      setDRound(buildRoundSeeded(dPool[dIndex], todayKey()));
      setDSelected(null);
      setDMark(null);
    }
  }, [dIndex, dPool, phase]);

  const handleDailyAnswer = (opt) => {
    if (dSelected) return;
    setDSelected(opt);
    const isCorrect = opt === dRound.correct;
    setDMark(isCorrect ? "ratt" : "fel");
    if (isCorrect) setDScore((s) => s + 1);
    else setDWrong((w) => [...w, dRound.word]);
    setTimeout(() => {
      if (dIndex + 1 >= dPool.length) setPhase("daily-done");
      else setDIndex((i) => i + 1);
    }, 900);
  };

  useEffect(() => {
    if (phase !== "daily-done" || !stats || dAlreadyDone) return;
    const key = todayKey();
    const yKey = yesterdayKey();
    const keptStreak = stats.daily.lastCompletedDate === yKey ? stats.daily.streak : 0;
    const newStreak = keptStreak + 1;
    const newMissed = { ...stats.missed };
    dWrong.forEach((word) => {
      newMissed[word] = (newMissed[word] || 0) + 1;
    });
    const updated = bumpActivity({
      ...stats,
      missed: newMissed,
      daily: {
        streak: newStreak,
        bestStreak: Math.max(stats.daily.bestStreak || 0, newStreak),
        lastCompletedDate: key,
        history: { ...(stats.daily.history || {}), [key]: dScore },
      },
    });
    setStats(updated);
    saveStats(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // --- Flashkort: logik ---
  const startFlash = useCallback(() => {
    const pool = shuffle(WORDS).slice(0, 15);
    setFPool(pool);
    setFIndex(0);
    setFFlipped(false);
    setFKnew([]);
    setFMissed([]);
    setPhase("flash-playing");
  }, []);

  const flipFlash = () => setFFlipped(true);

  const gradeFlash = (knew) => {
    const word = fPool[fIndex][0];
    if (knew) setFKnew((k) => [...k, word]);
    else setFMissed((m) => [...m, word]);
    if (fIndex + 1 >= fPool.length) setPhase("flash-done");
    else {
      setFIndex((i) => i + 1);
      setFFlipped(false);
    }
  };

  useEffect(() => {
    if (phase !== "flash-done" || !stats) return;
    const newMissed = { ...stats.missed };
    fMissed.forEach((word) => {
      newMissed[word] = (newMissed[word] || 0) + 1;
    });
    const updated = bumpActivity({ ...stats, missed: newMissed });
    setStats(updated);
    saveStats(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const startExam = useCallback(() => {
    const pool = shuffle(WORDS).slice(0, PRACTICE_LENGTH).map(buildRound);
    setExamPool(pool);
    setExamAnswers(new Array(PRACTICE_LENGTH).fill(null));
    setPassNum(0);
    setCurrentQ(0);
    setTimeLeft(PASS_SECONDS);
    setPhase("exam-intro");
  }, []);

  const beginPass = useCallback(() => {
    setTimeLeft(PASS_SECONDS);
    setCurrentQ(0);
    setPhase("exam-pass");
  }, []);

  const finishPass = useCallback(() => {
    clearInterval(timerRef.current);
    setPassNum((p) => {
      if (p === 0) {
        setPhase("exam-break");
        return 1;
      } else {
        setPhase("exam-done");
        return p;
      }
    });
  }, []);

  useEffect(() => {
    if (phase !== "exam-pass") return;
    timerRef.current = setInterval(() => {
      setTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(timerRef.current);
          finishPass();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [phase, finishPass]);

  const selectExamAnswer = (opt) => {
    const globalIdx = passNum * PASS_LENGTH + currentQ;
    setExamAnswers((prev) => {
      const next = [...prev];
      next[globalIdx] = opt;
      return next;
    });
  };

  useEffect(() => {
    if (phase !== "exam-done" || !stats || examPool.length === 0) return;
    let score = 0;
    const newMissed = { ...stats.missed };
    examPool.forEach((q, i) => {
      if (examAnswers[i] === q.correct) score++;
      else newMissed[q.word] = (newMissed[q.word] || 0) + 1;
    });
    const updated = bumpActivity({
      ...stats,
      exam: {
        examsPlayed: stats.exam.examsPlayed + 1,
        bestScore: Math.max(stats.exam.bestScore, score),
      },
      missed: newMissed,
    });
    setStats(updated);
    saveStats(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const examScore = useMemo(() => {
    if (phase !== "exam-done") return 0;
    return examPool.reduce((acc, q, i) => acc + (examAnswers[i] === q.correct ? 1 : 0), 0);
  }, [phase, examPool, examAnswers]);

  return (
    <div style={styles.page}>
      <div style={styles.shell}>
        <div style={styles.topBar}>
          <span style={styles.brand}>📖 Synonymträning</span>
          {phase !== "mode" && phase !== "gate" && (
            <button style={styles.menuLink} className="opt-btn" onClick={() => setPhase("mode")}>
              ← Meny
            </button>
          )}
        </div>

      {phase === "mode" && (
        <ModeScreen
          stats={stats}
          loading={statsLoading}
          onPractice={startPractice}
          onExam={startExam}
          onReview={startReview}
          onBrowse={() => setPhase("browse")}
          onDaily={startDaily}
          onFlash={startFlash}
        />
      )}
      {phase === "browse" && <BrowseScreen />}

      {phase === "daily-intro" && (
        <DailyIntro
          alreadyDone={dAlreadyDone}
          todayScore={stats && stats.daily.history ? stats.daily.history[todayKey()] : undefined}
          streak={stats ? stats.daily.streak : 0}
          onBegin={beginDaily}
          onMenu={() => setPhase("mode")}
        />
      )}
      {phase === "daily-playing" && dRound && (
        <DailyScreen
          round={dRound}
          qIndex={dIndex}
          total={dPool.length}
          score={dScore}
          selected={dSelected}
          mark={dMark}
          onAnswer={handleDailyAnswer}
        />
      )}
      {phase === "daily-done" && (
        <DailyDone
          score={dScore}
          total={dPool.length}
          wrongList={dWrong}
          stats={stats}
          alreadyDone={dAlreadyDone}
          onMenu={() => setPhase("mode")}
        />
      )}

      {phase === "flash-playing" && fPool[fIndex] && (
        <FlashScreen
          entry={fPool[fIndex]}
          index={fIndex}
          total={fPool.length}
          flipped={fFlipped}
          onFlip={flipFlash}
          onGrade={gradeFlash}
        />
      )}
      {phase === "flash-done" && (
        <FlashDone
          total={fPool.length}
          knew={fKnew}
          missed={fMissed}
          onRestart={startFlash}
          onMenu={() => setPhase("mode")}
        />
      )}

      {phase === "practice-playing" && pRound && (
        <PracticeScreen
          round={pRound}
          qIndex={pIndex}
          total={pPool.length}
          score={pScore}
          streak={pStreak}
          selected={pSelected}
          mark={pMark}
          onAnswer={handlePracticeAnswer}
        />
      )}
      {phase === "practice-done" && (
        <PracticeDone
          score={pScore}
          total={pPool.length}
          bestStreak={pBestStreak}
          wrongList={pWrong}
          stats={stats}
          onRestart={startPractice}
          onMenu={() => setPhase("mode")}
        />
      )}

      {phase === "exam-intro" && (
        <ExamIntro passNum={0} onBegin={beginPass} onMenu={() => setPhase("mode")} />
      )}
      {phase === "exam-pass" && examPool.length > 0 && (
        <ExamPass
          question={examPool[passNum * PASS_LENGTH + currentQ]}
          passNum={passNum}
          currentQ={currentQ}
          answers={examAnswers}
          timeLeft={timeLeft}
          onSelect={selectExamAnswer}
          onNav={setCurrentQ}
          onFinishPass={finishPass}
        />
      )}
      {phase === "exam-break" && (
        <ExamIntro passNum={1} onBegin={beginPass} onMenu={() => setPhase("mode")} />
      )}
      {phase === "exam-done" && (
        <ExamDone
          examPool={examPool}
          examAnswers={examAnswers}
          score={examScore}
          stats={stats}
          onRestart={startExam}
          onMenu={() => setPhase("mode")}
        />
      )}

      {phase === "review-playing" && rRound && (
        <ReviewScreen
          round={rRound}
          qIndex={rIndex}
          total={rPool.length}
          score={rScore}
          selected={rSelected}
          mark={rMark}
          onAnswer={handleReviewAnswer}
        />
      )}
      {phase === "review-done" && (
        <ReviewDone
          score={rScore}
          total={rPool.length}
          cleared={rCleared}
          stillMissed={rStillMissed}
          stats={stats}
          onRestart={startReview}
          onMenu={() => setPhase("mode")}
        />
      )}
      </div>
    </div>
  );
}

function BrowseScreen() {
  const [query, setQuery] = useState("");
  const sorted = useMemo(() => [...WORDS].sort((a, b) => a[0].localeCompare(b[0], "sv")), []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(([word, correct]) => word.toLowerCase().includes(q) || correct.toLowerCase().includes(q));
  }, [query, sorted]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>ORDLISTA · {filtered.length} / {WORDS.length} ORD</div>
        <h1 style={styles.title}>Bläddra & sök</h1>
        <p style={styles.subtitle}>
          Skumma igenom hela banken innan du testar dig själv, eller sök på
          ett ord eller en synonym du undrar över.
        </p>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Sök ord eller betydelse…"
          style={{ ...styles.codeInput, marginBottom: 16 }}
        />
        <div style={styles.browseList}>
          {filtered.length === 0 && (
            <p style={styles.prompt}>Inga träffar. Testa ett annat sökord.</p>
          )}
          {filtered.map(([word, correct], i) => (
            <div key={word + i} style={styles.browseRow}>
              <span style={styles.browseWord}>{word}</span>
              <span style={styles.browseSyn}>{correct}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ModeScreen({ stats, loading, onPractice, onExam, onReview, onBrowse, onDaily, onFlash }) {
  const missedCount = stats ? Object.keys(stats.missed).length : 0;
  const dailyStreak = stats ? stats.daily.streak || 0 : 0;
  const activityStreak = stats ? stats.activity.streak || 0 : 0;
  const doneToday = stats && stats.daily.history ? stats.daily.history[todayKey()] != null : false;

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>ORDFÖRSTÅELSE · HÖGSKOLEPROVET</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <BookOpen size={30} color="#C0392B" strokeWidth={1.4} />
          <h1 style={styles.title}>Synonymträning</h1>
        </div>
        <p style={styles.subtitle}>
          Bygger på det verkliga ORD-delens format: fem svarsalternativ (A–E),
          {" "}{WORDS.length} klassiska HP-ord i banken och samma tidspress som
          på provet — 3 minuter per provpass om 10 uppgifter.
        </p>

        {!loading && stats && (activityStreak > 0 || Object.keys(stats.activity.log || {}).length > 0) && (
          <div style={styles.streakCard}>
            <div style={styles.streakCardTop}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Flame size={18} color="#C0392B" />
                <span style={styles.streakCardNum}>{activityStreak}</span>
                <span style={styles.streakCardLabel}>
                  {activityStreak === 1 ? "dag i rad" : "dagar i rad"}
                </span>
              </div>
              {stats.activity.bestStreak > activityStreak && (
                <span style={styles.streakBest}>Rekord: {stats.activity.bestStreak}</span>
              )}
            </div>
            <StreakCalendar log={stats.activity.log} />
          </div>
        )}

        {!loading && stats && (stats.practice.gamesPlayed > 0 || stats.exam.examsPlayed > 0) && (
          <div style={styles.statsRow}>
            <div style={styles.statBox}>
              <div style={styles.statNum}>{stats.exam.bestScore}/20</div>
              <div style={styles.statLabel}>Bästa provresultat</div>
            </div>
            <div style={styles.statBox}>
              <div style={styles.statNum}>{stats.practice.bestScore}/20</div>
              <div style={styles.statLabel}>Bästa övningsresultat</div>
            </div>
            <div style={styles.statBox}>
              <div style={styles.statNum}>{missedCount}</div>
              <div style={styles.statLabel}>Ord att repetera</div>
            </div>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <ModeCard
            icon={Flame}
            accent="#C0392B"
            title="Dagens utmaning"
            subtitle="10 ord, samma för alla — en gång per dag"
            badge={doneToday ? "Klar" : dailyStreak > 0 ? `${dailyStreak} i rad` : "Ny"}
            badgeAccent={doneToday ? "#2E7D32" : "#C0392B"}
            onClick={onDaily}
            disabled={loading}
          />
          <ModeCard
            icon={GraduationCap}
            title="Provläge"
            subtitle="2 × 10 uppgifter, 3 minuter vardera — precis som provet"
            onClick={onExam}
            disabled={loading}
          />
          <ModeCard
            icon={Dumbbell}
            title="Övningsläge"
            subtitle="20 ord, direkt rättning, ingen tidspress"
            onClick={onPractice}
            disabled={loading}
          />
          <ModeCard
            icon={Layers}
            title="Flashkort"
            subtitle="15 ord, vänd och självskatta"
            onClick={onFlash}
            disabled={loading}
          />
          <ModeCard
            icon={RotateCcw}
            accent={missedCount > 0 ? "#C0392B" : undefined}
            title="Repetera svåra ord"
            subtitle={missedCount > 0 ? "Ord du missat tidigare" : "Låses upp så fort du missar ett ord"}
            badge={missedCount > 0 ? String(missedCount) : undefined}
            badgeAccent="#C0392B"
            onClick={onReview}
            disabled={loading || missedCount === 0}
          />
          <ModeCard
            icon={Search}
            title="Bläddra i ordlistan"
            subtitle={`${WORDS.length} ord totalt — sök fritt`}
            onClick={onBrowse}
            disabled={loading}
          />
        </div>
        <p style={{ ...styles.prompt, marginTop: 16 }}>
          Provläge: två provpass à 10 uppgifter, 3 minuter vardera, ingen
          rättning förrän du är klar — precis som på riktiga provtillfället.
        </p>
      </div>
    </div>
  );
}

function StreakCalendar({ log }) {
  const cells = [];
  const dayLetters = ["S", "M", "T", "O", "T", "F", "L"];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    cells.push({
      key,
      active: !!(log && log[key]),
      label: dayLetters[d.getDay()],
      isToday: i === 0,
    });
  }
  return (
    <div style={styles.calendarRow}>
      {cells.map((c) => (
        <div key={c.key} style={styles.calendarCell}>
          <div
            style={{
              ...styles.calendarDot,
              background: c.active ? "#C0392B" : "transparent",
              borderColor: c.isToday ? "#1a1a1a" : c.active ? "#C0392B" : "#1a1a1a26",
            }}
          />
          <span style={{ ...styles.calendarLabel, fontWeight: c.isToday ? 700 : 500 }}>{c.label}</span>
        </div>
      ))}
    </div>
  );
}

function ModeCard({ icon: Icon, title, subtitle, badge, badgeAccent, accent, onClick, disabled }) {
  const tint = accent || "#1a1a1a";
  return (
    <button
      className="opt-btn mode-card"
      style={{ ...styles.modeCard, opacity: disabled ? 0.45 : 1, cursor: disabled ? "default" : "pointer" }}
      onClick={onClick}
      disabled={disabled}
    >
      <div style={{ ...styles.modeCardIcon, background: `${tint}14`, color: tint }}>
        <Icon size={18} />
      </div>
      <div style={styles.modeCardText}>
        <div style={styles.modeCardTitle}>{title}</div>
        {subtitle && <div style={styles.modeCardSubtitle}>{subtitle}</div>}
      </div>
      {badge && (
        <div style={{ ...styles.modeCardBadge, background: `${badgeAccent || "#1a1a1a"}1A`, color: badgeAccent || "#1a1a1a" }}>
          {badge}
        </div>
      )}
    </button>
  );
}

function OptionsList({ options, selected, correct, onAnswer, disabled, revealed }) {
  return (
    <div style={styles.optionsCol}>
      {options.map((opt, i) => {
        const isSelected = selected === opt;
        const isCorrectOpt = opt === correct;
        let bg = "transparent";
        let borderColor = "#00000022";
        let color = "#1a1a1a";
        if (revealed) {
          if (isCorrectOpt) {
            bg = "#2E7D3212";
            borderColor = "#2E7D32";
            color = "#2E7D32";
          } else if (isSelected) {
            bg = "#C0392B12";
            borderColor = "#C0392B";
            color = "#C0392B";
          } else {
            color = "#1a1a1a55";
          }
        } else if (isSelected) {
          bg = "#1a1a1a0d";
          borderColor = "#1a1a1a";
        }
        return (
          <button
            key={opt}
            disabled={disabled}
            onClick={() => onAnswer(opt)}
            className="opt-btn"
            style={{
              ...styles.optionBtn,
              background: bg,
              borderColor,
              color,
              cursor: disabled ? "default" : "pointer",
            }}
          >
            <span style={styles.optLetter}>{String.fromCharCode(65 + i)}</span>
            {opt}
            {revealed && isCorrectOpt && <Check size={17} style={{ marginLeft: "auto" }} />}
            {revealed && isSelected && !isCorrectOpt && <X size={17} style={{ marginLeft: "auto" }} />}
          </button>
        );
      })}
    </div>
  );
}

function PracticeScreen({ round, qIndex, total, score, streak, selected, mark, onAnswer }) {
  useEffect(() => {
    const handler = (e) => {
      const key = e.key.toLowerCase();
      const numIdx = ["1", "2", "3", "4", "5"].indexOf(key);
      const letterIdx = ["a", "b", "c", "d", "e"].indexOf(key);
      const idx = numIdx !== -1 ? numIdx : letterIdx;
      if (idx !== -1 && round.options[idx]) onAnswer(round.options[idx]);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [round, onAnswer]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.topRow}>
          <span>Övning · {qIndex + 1} / {total}</span>
          <span>Rätt: {score}</span>
        </div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${(qIndex / total) * 100}%` }} />
        </div>

        {streak >= 3 && <div style={styles.streakBadge}>{streak} rätt i rad</div>}

        <div style={{ margin: "22px 0 20px" }}>
          <div style={styles.eyebrow}>ORD {qIndex + 1}</div>
          <h2 style={styles.word}>{round.word}</h2>
          <p style={styles.prompt}>
            Vilket ord betyder ungefär detsamma? <span style={{ opacity: 0.6 }}>(tryck 1–5)</span>
          </p>
        </div>

        <OptionsList
          options={round.options}
          selected={selected}
          correct={round.correct}
          onAnswer={onAnswer}
          disabled={!!selected}
          revealed={!!selected}
        />

        {mark && (
          <div className="mark-anim" style={{ ...styles.markBox, color: mark === "ratt" ? "#2E7D32" : "#C0392B" }}>
            {mark === "ratt" ? "✓ Rätt" : "✗ Fel"}
          </div>
        )}
      </div>
    </div>
  );
}

function PracticeDone({ score, total, bestStreak, wrongList, stats, onRestart, onMenu }) {
  const pct = Math.round((score / total) * 100);
  let verdict = "Fortsätt öva — ordförrådet växer med repetition.";
  if (pct === 100) verdict = "Full pott. Provmoget ordförråd.";
  else if (pct >= 80) verdict = "Starkt resultat, nära provnivå.";
  else if (pct >= 50) verdict = "Bra grund, några ord att repetera.";
  const isNewRecord = stats && score >= stats.practice.bestScore && stats.practice.gamesPlayed > 1;

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>RÄTTNING · ÖVNINGSLÄGE</div>
        <h1 style={styles.title}>{score} / {total} rätt</h1>
        <p style={styles.subtitle}>{verdict}{isNewRecord && " Nytt personbästa! 🎉"}</p>

        <div style={styles.statsRow}>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{pct}%</div>
            <div style={styles.statLabel}>Andel rätt</div>
          </div>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{bestStreak}</div>
            <div style={styles.statLabel}>Bästa svit</div>
          </div>
          {stats && (
            <div style={styles.statBox}>
              <div style={styles.statNum}>{stats.practice.gamesPlayed}</div>
              <div style={styles.statLabel}>Omgångar</div>
            </div>
          )}
        </div>

        {wrongList.length > 0 && (
          <div style={styles.reviewBox}>
            <div style={styles.eyebrow}>ATT REPETERA</div>
            {wrongList.map((w, i) => (
              <div key={i} style={styles.reviewRow}>
                <span>{w.word}</span>
                <span style={{ color: "#C0392B" }}>{w.correct}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <button style={styles.primaryBtn} className="opt-btn" onClick={onRestart}>
            <RotateCcw size={15} style={{ marginRight: 8, verticalAlign: "-3px" }} />
            Ny omgång
          </button>
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            Till menyn
          </button>
        </div>
      </div>
    </div>
  );
}

function ReviewScreen({ round, qIndex, total, score, selected, mark, onAnswer }) {
  useEffect(() => {
    const handler = (e) => {
      const key = e.key.toLowerCase();
      const numIdx = ["1", "2", "3", "4", "5"].indexOf(key);
      const letterIdx = ["a", "b", "c", "d", "e"].indexOf(key);
      const idx = numIdx !== -1 ? numIdx : letterIdx;
      if (idx !== -1 && round.options[idx]) onAnswer(round.options[idx]);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [round, onAnswer]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={{ ...styles.marginLine, background: "#C0392B88" }} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.topRow}>
          <span>Repetition · {qIndex + 1} / {total}</span>
          <span>Rätt: {score}</span>
        </div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${(qIndex / total) * 100}%` }} />
        </div>

        <div style={{ margin: "22px 0 20px" }}>
          <div style={styles.eyebrow}>TIDIGARE MISSAT ORD</div>
          <h2 style={styles.word}>{round.word}</h2>
          <p style={styles.prompt}>
            Vilket ord betyder ungefär detsamma? <span style={{ opacity: 0.6 }}>(tryck 1–5)</span>
          </p>
        </div>

        <OptionsList
          options={round.options}
          selected={selected}
          correct={round.correct}
          onAnswer={onAnswer}
          disabled={!!selected}
          revealed={!!selected}
        />

        {mark && (
          <div className="mark-anim" style={{ ...styles.markBox, color: mark === "ratt" ? "#2E7D32" : "#C0392B" }}>
            {mark === "ratt" ? "✓ Rätt — plockas bort från listan" : "✗ Fel — stannar kvar för repetition"}
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewDone({ score, total, cleared, stillMissed, stats, onRestart, onMenu }) {
  const remaining = stats ? Object.keys(stats.missed).length : 0;
  return (
    <div style={styles.sheet} className="fade-up">
      <div style={{ ...styles.marginLine, background: "#C0392B88" }} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>RÄTTNING · REPETITION</div>
        <h1 style={styles.title}>{score} / {total} rätt</h1>
        <p style={styles.subtitle}>
          {cleared.length} ord är nu avklarade och borta från din repetitionslista.
          {stillMissed.length > 0 && ` ${stillMissed.length} ord behöver mer träning.`}
        </p>

        <div style={styles.statsRow}>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{cleared.length}</div>
            <div style={styles.statLabel}>Avklarade</div>
          </div>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{remaining}</div>
            <div style={styles.statLabel}>Kvar att repetera</div>
          </div>
        </div>

        {stillMissed.length > 0 && (
          <div style={styles.reviewBox}>
            <div style={styles.eyebrow}>TRÄNA VIDARE PÅ</div>
            {stillMissed.map((word, i) => (
              <div key={i} style={styles.reviewRow}>
                <span>{word}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          {remaining > 0 ? (
            <button style={styles.primaryBtn} className="opt-btn" onClick={onRestart}>
              <RotateCcw size={15} style={{ marginRight: 8, verticalAlign: "-3px" }} />
              Repetera igen
            </button>
          ) : (
            <button style={styles.primaryBtn} className="opt-btn" onClick={onMenu}>
              Bra jobbat — till menyn
            </button>
          )}
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            Till menyn
          </button>
        </div>
      </div>
    </div>
  );
}

function DailyIntro({ alreadyDone, todayScore, streak, onBegin, onMenu }) {
  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>DAGENS UTMANING</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
          <Flame size={28} color="#C0392B" strokeWidth={1.4} />
          <h1 style={styles.title}>{alreadyDone ? "Redan avklarad idag" : "10 ord, en gång per dag"}</h1>
        </div>
        <p style={styles.subtitle}>
          {alreadyDone
            ? `Du fick ${todayScore} / 10 rätt på dagens utmaning. Kom tillbaka imorgon för att bygga vidare på din svit.`
            : "Samma tio ord som alla andra får idag. Klara den varje dag för att bygga en svit — bra träning för att hålla igång ordförrådet inför provet."}
        </p>
        {streak > 0 && (
          <p style={{ ...styles.prompt, marginBottom: 18 }}>
            Nuvarande svit: <strong>{streak} {streak === 1 ? "dag" : "dagar"}</strong> i rad.
          </p>
        )}
        <div style={{ display: "flex", gap: 10 }}>
          {!alreadyDone && (
            <button style={styles.primaryBtn} className="opt-btn" onClick={onBegin}>
              Starta dagens utmaning
            </button>
          )}
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            {alreadyDone ? "Till menyn" : "Avbryt"}
          </button>
        </div>
      </div>
    </div>
  );
}

function DailyScreen({ round, qIndex, total, score, selected, mark, onAnswer }) {
  useEffect(() => {
    const handler = (e) => {
      const key = e.key.toLowerCase();
      const numIdx = ["1", "2", "3", "4", "5"].indexOf(key);
      const letterIdx = ["a", "b", "c", "d", "e"].indexOf(key);
      const idx = numIdx !== -1 ? numIdx : letterIdx;
      if (idx !== -1 && round.options[idx]) onAnswer(round.options[idx]);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [round, onAnswer]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={{ ...styles.marginLine, background: "#C0392B" }} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.topRow}>
          <span>Dagens utmaning · {qIndex + 1} / {total}</span>
          <span>Rätt: {score}</span>
        </div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${(qIndex / total) * 100}%` }} />
        </div>

        <div style={{ margin: "22px 0 20px" }}>
          <div style={styles.eyebrow}>ORD {qIndex + 1}</div>
          <h2 style={styles.word}>{round.word}</h2>
          <p style={styles.prompt}>
            Vilket ord betyder ungefär detsamma? <span style={{ opacity: 0.6 }}>(tryck 1–5)</span>
          </p>
        </div>

        <OptionsList
          options={round.options}
          selected={selected}
          correct={round.correct}
          onAnswer={onAnswer}
          disabled={!!selected}
          revealed={!!selected}
        />

        {mark && (
          <div className="mark-anim" style={{ ...styles.markBox, color: mark === "ratt" ? "#2E7D32" : "#C0392B" }}>
            {mark === "ratt" ? "✓ Rätt" : "✗ Fel"}
          </div>
        )}
      </div>
    </div>
  );
}

function DailyDone({ score, total, wrongList, stats, alreadyDone, onMenu }) {
  const streak = stats ? stats.daily.streak || 0 : 0;
  const best = stats ? stats.daily.bestStreak || 0 : 0;
  return (
    <div style={styles.sheet} className="fade-up">
      <div style={{ ...styles.marginLine, background: "#C0392B" }} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>RÄTTNING · DAGENS UTMANING</div>
        <h1 style={styles.title}>{score} / {total} rätt</h1>
        <p style={styles.subtitle}>
          {alreadyDone
            ? "Detta försök räknades inte — du har redan klarat dagens utmaning idag."
            : "Bra jobbat! Kom tillbaka imorgon för att fortsätta din svit."}
        </p>

        <div style={styles.statsRow}>
          <div style={styles.statBox}>
            <Flame size={18} color="#C0392B" style={{ marginBottom: 4 }} />
            <div style={styles.statNum}>{streak}</div>
            <div style={styles.statLabel}>Dagar i rad</div>
          </div>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{best}</div>
            <div style={styles.statLabel}>Längsta svit</div>
          </div>
        </div>

        {wrongList.length > 0 && (
          <div style={styles.reviewBox}>
            <div style={styles.eyebrow}>ATT REPETERA</div>
            {wrongList.map((word, i) => (
              <div key={i} style={styles.reviewRow}>
                <span>{word}</span>
              </div>
            ))}
          </div>
        )}

        <button style={styles.primaryBtn} className="opt-btn" onClick={onMenu}>
          Till menyn
        </button>
      </div>
    </div>
  );
}

function FlashScreen({ entry, index, total, flipped, onFlip, onGrade }) {
  const [word, correct] = entry;

  useEffect(() => {
    const handler = (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        if (!flipped) onFlip();
      } else if (flipped && (e.key === "1" || e.key.toLowerCase() === "j")) {
        onGrade(true);
      } else if (flipped && (e.key === "2" || e.key.toLowerCase() === "n")) {
        onGrade(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [flipped, onFlip, onGrade]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.topRow}>
          <span>Flashkort · {index + 1} / {total}</span>
          <span></span>
        </div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${(index / total) * 100}%` }} />
        </div>

        <div style={{ margin: "18px 0" }}>
          <div style={styles.eyebrow}>{flipped ? "SYNONYM" : "ORD — TRYCK FÖR ATT VISA"}</div>
          <div style={styles.flashCard} onClick={!flipped ? onFlip : undefined}>
            <h2 style={{ ...styles.word, color: flipped ? "#2E7D32" : "#1a1a1a" }}>
              {flipped ? correct : word}
            </h2>
            {!flipped && <p style={styles.prompt}>Klicka på kortet eller tryck mellanslag</p>}
          </div>
        </div>

        {flipped && (
          <div style={{ display: "flex", gap: 10 }}>
            <button
              style={{ ...styles.secondaryBtn, borderColor: "#C0392B", color: "#C0392B" }}
              className="opt-btn"
              onClick={() => onGrade(false)}
            >
              <X size={15} style={{ marginRight: 6, verticalAlign: "-3px" }} />
              Visste inte
            </button>
            <button
              style={{ ...styles.primaryBtn, boxShadow: "0 3px 0 #2E7D32" }}
              className="opt-btn"
              onClick={() => onGrade(true)}
            >
              <Check size={15} style={{ marginRight: 6, verticalAlign: "-3px" }} />
              Kunde det
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FlashDone({ total, knew, missed, onRestart, onMenu }) {
  const pct = Math.round((knew.length / total) * 100);
  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>FLASHKORT · SAMMANFATTNING</div>
        <h1 style={styles.title}>{knew.length} / {total} kunde du</h1>
        <p style={styles.subtitle}>
          {pct >= 80
            ? "Starkt! Ordförrådet sitter."
            : "Bra genomkört — de missade orden läggs till i din repetitionslista."}
        </p>

        {missed.length > 0 && (
          <div style={styles.reviewBox}>
            <div style={styles.eyebrow}>ATT REPETERA</div>
            {missed.map((word, i) => (
              <div key={i} style={styles.reviewRow}>
                <span>{word}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <button style={styles.primaryBtn} className="opt-btn" onClick={onRestart}>
            <RotateCcw size={15} style={{ marginRight: 8, verticalAlign: "-3px" }} />
            Nya 15 kort
          </button>
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            Till menyn
          </button>
        </div>
      </div>
    </div>
  );
}

function ExamIntro({ passNum, onBegin, onMenu }) {
  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>PROVLÄGE · PROVPASS {passNum + 1} AV 2</div>
        <h1 style={styles.title}>{passNum === 0 ? "Redo för provpass 1?" : "Provpass 1 avklarat"}</h1>
        <p style={styles.subtitle}>
          {passNum === 0
            ? "10 uppgifter, fem svarsalternativ (A–E) vardera. Du har 3 minuter på hela provpasset — precis som på riktiga högskoleprovet. Ingen rättning visas förrän provet är slut. Du kan hoppa fritt mellan frågorna med sifferrutorna."
            : "Bra jobbat! Nu kör vi provpass 2 med 10 nya uppgifter och ytterligare 3 minuter på klockan."}
        </p>
        <p style={styles.prompt}>Inga minuspoäng för fel svar — gissa alltid om du är osäker.</p>
        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button style={styles.primaryBtn} className="opt-btn" onClick={onBegin}>
            {passNum === 0 ? "Starta provpass 1" : "Starta provpass 2"}
          </button>
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            Avbryt
          </button>
        </div>
      </div>
    </div>
  );
}

function ExamPass({ question, passNum, currentQ, answers, timeLeft, onSelect, onNav, onFinishPass }) {
  const globalIdx = passNum * PASS_LENGTH + currentQ;
  const selected = answers[globalIdx];
  const answeredInPass = Array.from({ length: PASS_LENGTH }, (_, i) => answers[passNum * PASS_LENGTH + i] !== null);
  const urgent = timeLeft <= 30;

  useEffect(() => {
    const handler = (e) => {
      const key = e.key.toLowerCase();
      const letterIdx = ["a", "b", "c", "d", "e"].indexOf(key);
      const numIdx = ["1", "2", "3", "4", "5"].indexOf(key);
      const idx = numIdx !== -1 ? numIdx : letterIdx;
      if (idx !== -1 && question.options[idx]) onSelect(question.options[idx]);
      if (key === "arrowright") onNav(Math.min(PASS_LENGTH - 1, currentQ + 1));
      if (key === "arrowleft") onNav(Math.max(0, currentQ - 1));
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [question, currentQ, onSelect, onNav]);

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.topRow}>
          <span>Provpass {passNum + 1} · Uppgift {currentQ + 1} / {PASS_LENGTH}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 5, color: urgent ? "#C0392B" : "#6b6148", fontWeight: 700 }}>
            <Clock size={13} /> {formatTime(timeLeft)}
          </span>
        </div>
        <div style={styles.progressTrack}>
          <div style={{ ...styles.progressFill, width: `${(timeLeft / PASS_SECONDS) * 100}%`, background: urgent ? "#C0392B" : "#C0392B" }} />
        </div>

        <div style={styles.navDots}>
          {answeredInPass.map((answered, i) => (
            <button
              key={i}
              onClick={() => onNav(i)}
              className="opt-btn"
              style={{
                ...styles.navDot,
                background: i === currentQ ? "#1a1a1a" : answered ? "#2E7D3222" : "transparent",
                color: i === currentQ ? "#FDFBF5" : answered ? "#2E7D32" : "#1a1a1a99",
                borderColor: answered ? "#2E7D32" : "#1a1a1a33",
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>

        <div style={{ margin: "20px 0" }}>
          <div style={styles.eyebrow}>ORD</div>
          <h2 style={styles.word}>{question.word}</h2>
          <p style={styles.prompt}>Vilket alternativ motsvarar ordets innebörd bäst?</p>
        </div>

        <OptionsList
          options={question.options}
          selected={selected}
          correct={question.correct}
          onAnswer={onSelect}
          disabled={false}
          revealed={false}
        />

        <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
          <button
            style={styles.secondaryBtn}
            className="opt-btn"
            onClick={() => onNav(Math.max(0, currentQ - 1))}
            disabled={currentQ === 0}
          >
            Föregående
          </button>
          {currentQ < PASS_LENGTH - 1 ? (
            <button style={styles.primaryBtn} className="opt-btn" onClick={() => onNav(currentQ + 1)}>
              Nästa
            </button>
          ) : (
            <button style={styles.primaryBtn} className="opt-btn" onClick={onFinishPass}>
              Lämna in provpasset
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ExamDone({ examPool, examAnswers, score, stats, onRestart, onMenu }) {
  const pct = Math.round((score / examPool.length) * 100);
  let verdict = "Bra träning — repetera de missade orden inför nästa försök.";
  if (pct === 100) verdict = "Perfekt resultat på hela provet!";
  else if (pct >= 80) verdict = "Mycket starkt provresultat.";
  else if (pct >= 60) verdict = "Godkänd nivå, men det finns mer att hämta.";
  const isNewRecord = stats && score >= stats.exam.bestScore && stats.exam.examsPlayed > 1;

  return (
    <div style={styles.sheet} className="fade-up">
      <div style={styles.marginLine} />
      <div style={{ paddingLeft: 34 }}>
        <div style={styles.eyebrow}>RÄTTNING · PROVLÄGE</div>
        <h1 style={styles.title}>{score} / {examPool.length} rätt</h1>
        <p style={styles.subtitle}>
          {verdict}
          {isNewRecord && " Nytt personbästa! 🎉"}
          {" "}Observera: detta är en råpoäng, inte den normerade poängskalan (0.0–2.0) som används på riktiga provet.
        </p>

        <div style={styles.statsRow}>
          <div style={styles.statBox}>
            <div style={styles.statNum}>{pct}%</div>
            <div style={styles.statLabel}>Andel rätt</div>
          </div>
          {stats && (
            <>
              <div style={styles.statBox}>
                <div style={styles.statNum}>{stats.exam.bestScore}/20</div>
                <div style={styles.statLabel}>Personbästa</div>
              </div>
              <div style={styles.statBox}>
                <div style={styles.statNum}>{stats.exam.examsPlayed}</div>
                <div style={styles.statLabel}>Prov gjorda</div>
              </div>
            </>
          )}
        </div>

        <div style={styles.reviewBox}>
          <div style={styles.eyebrow}>FACIT</div>
          {examPool.map((q, i) => {
            const yourAnswer = examAnswers[i];
            const isCorrect = yourAnswer === q.correct;
            return (
              <div key={i} style={styles.reviewRow}>
                <span>{q.word}</span>
                <span style={{ color: isCorrect ? "#2E7D32" : "#C0392B" }}>
                  {yourAnswer ? yourAnswer : "(inget svar)"}
                  {!isCorrect && <span style={{ opacity: 0.7 }}> · rätt: {q.correct}</span>}
                </span>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <button style={styles.primaryBtn} className="opt-btn" onClick={onRestart}>
            <RotateCcw size={15} style={{ marginRight: 8, verticalAlign: "-3px" }} />
            Nytt prov
          </button>
          <button style={styles.secondaryBtn} className="opt-btn" onClick={onMenu}>
            Till menyn
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    width: "100%",
    background:
      "radial-gradient(circle at 15% 0%, #F4EFE1 0%, #EDE7D9 45%, #E4DCC8 100%)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "24px 16px",
    fontFamily: "var(--font-jetbrains), monospace",
  },
  shell: {
    width: "100%",
    maxWidth: 500,
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  topBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 4px",
  },
  brand: {
    fontSize: 13,
    fontWeight: 700,
    color: "#1a1a1a99",
    letterSpacing: "0.04em",
  },
  menuLink: {
    background: "transparent",
    border: "none",
    color: "#C0392B",
    fontFamily: "var(--font-jetbrains), monospace",
    fontSize: 12.5,
    fontWeight: 700,
    cursor: "pointer",
    padding: "4px 8px",
  },
  sheet: {
    width: "100%",
    maxWidth: 500,
    background: "#FDFBF5",
    borderRadius: 6,
    padding: "34px 26px 34px 0",
    boxShadow:
      "0 24px 60px -12px rgba(26,26,26,0.22), 0 2px 6px rgba(26,26,26,0.08), inset 0 0 0 1px rgba(192,57,43,0.06)",
    position: "relative",
  },
  marginLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 26,
    width: 1.5,
    background: "#C0392B44",
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: "0.14em",
    color: "#C0392B",
    marginBottom: 10,
    fontWeight: 700,
  },
  title: {
    fontFamily: "var(--font-caveat), cursive",
    fontSize: 40,
    fontWeight: 700,
    color: "#1a1a1a",
    margin: "0 0 10px 0",
  },
  word: {
    fontFamily: "var(--font-caveat), cursive",
    fontSize: 44,
    fontWeight: 700,
    color: "#1a1a1a",
    margin: "0 0 6px 0",
  },
  subtitle: {
    fontSize: 13.5,
    color: "#4a4232",
    lineHeight: 1.6,
    marginBottom: 18,
  },
  prompt: {
    fontSize: 12.5,
    color: "#6b6148",
    margin: 0,
  },
  codeInput: {
    width: "100%",
    padding: "12px 14px",
    fontSize: 15,
    fontFamily: "var(--font-jetbrains), monospace",
    fontWeight: 700,
    letterSpacing: "0.08em",
    border: "1.5px solid #1a1a1a33",
    borderRadius: 4,
    background: "#FFFFFF",
    color: "#1a1a1a",
    outline: "none",
  },
  browseList: {
    maxHeight: 420,
    overflowY: "auto",
    border: "1px solid #C0392B22",
    borderRadius: 4,
  },
  browseRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 12,
    padding: "10px 14px",
    borderBottom: "1px dashed #C0392B1a",
    fontSize: 13,
  },
  browseWord: {
    fontWeight: 700,
    color: "#1a1a1a",
  },
  browseSyn: {
    color: "#6b6148",
    textAlign: "right",
  },
  primaryBtn: {
    background: "#1a1a1a",
    color: "#FDFBF5",
    border: "none",
    padding: "12px 22px",
    borderRadius: 4,
    fontFamily: "var(--font-jetbrains), monospace",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: "0.03em",
    cursor: "pointer",
    flex: 1,
    boxShadow: "0 3px 0 #C0392B",
  },
  secondaryBtn: {
    background: "transparent",
    color: "#1a1a1a",
    border: "1.5px solid #1a1a1a33",
    padding: "12px 22px",
    borderRadius: 4,
    fontFamily: "var(--font-jetbrains), monospace",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: "0.03em",
    cursor: "pointer",
    flex: 1,
  },
  topRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 11.5,
    color: "#6b6148",
    marginBottom: 8,
  },
  progressTrack: {
    height: 3,
    background: "#C0392B22",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    background: "#C0392B",
    transition: "width .3s linear",
  },
  streakBadge: {
    display: "inline-block",
    fontSize: 11.5,
    color: "#2E7D32",
    marginTop: 10,
    fontWeight: 700,
  },
  navDots: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 14,
  },
  navDot: {
    width: 26,
    height: 26,
    borderRadius: "50%",
    border: "1.5px solid",
    fontFamily: "var(--font-jetbrains), monospace",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  optionsCol: {
    display: "flex",
    flexDirection: "column",
    gap: 0,
  },
  optionBtn: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "13px 4px",
    border: "none",
    borderBottom: "1px solid",
    fontFamily: "var(--font-jetbrains), monospace",
    fontSize: 15,
    fontWeight: 500,
    textAlign: "left",
    width: "100%",
  },
  optLetter: {
    fontSize: 11,
    fontWeight: 700,
    color: "#00000055",
    width: 16,
  },
  markBox: {
    marginTop: 18,
    fontFamily: "var(--font-caveat), cursive",
    fontSize: 28,
    fontWeight: 700,
    transform: "rotate(-8deg)",
    display: "inline-block",
  },
  statsRow: {
    display: "flex",
    gap: 12,
    marginBottom: 22,
  },
  streakCard: {
    border: "1px solid #C0392B26",
    borderRadius: 8,
    padding: "14px 16px 12px",
    marginBottom: 20,
    background: "#C0392B08",
  },
  streakCardTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  streakCardNum: {
    fontFamily: "var(--font-caveat), cursive",
    fontSize: 26,
    fontWeight: 700,
    color: "#1a1a1a",
    lineHeight: 1,
  },
  streakCardLabel: {
    fontSize: 11.5,
    color: "#6b6148",
    fontWeight: 700,
  },
  streakBest: {
    fontSize: 10.5,
    color: "#6b6148",
  },
  calendarRow: {
    display: "flex",
    justifyContent: "space-between",
  },
  calendarCell: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 4,
  },
  calendarDot: {
    width: 20,
    height: 20,
    borderRadius: "50%",
    border: "1.5px solid",
  },
  calendarLabel: {
    fontSize: 9.5,
    color: "#6b6148",
  },
  modeCard: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    textAlign: "left",
    padding: "12px 12px",
    border: "1.5px solid #1a1a1a14",
    borderRadius: 8,
    background: "#FFFFFF99",
    fontFamily: "var(--font-jetbrains), monospace",
  },
  modeCardIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  modeCardText: {
    flex: 1,
    minWidth: 0,
  },
  modeCardTitle: {
    fontSize: 13.5,
    fontWeight: 700,
    color: "#1a1a1a",
  },
  modeCardSubtitle: {
    fontSize: 10.5,
    color: "#6b6148",
    marginTop: 2,
  },
  modeCardBadge: {
    fontSize: 10,
    fontWeight: 700,
    padding: "4px 9px",
    borderRadius: 999,
    flexShrink: 0,
    whiteSpace: "nowrap",
  },
  flashCard: {
    minHeight: 180,
    border: "1.5px solid #C0392B33",
    borderRadius: 6,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    padding: "26px 16px",
    cursor: "pointer",
    marginBottom: 18,
    background: "#FFFFFF",
  },
  statBox: {
    flex: 1,
    border: "1px solid #C0392B22",
    borderRadius: 4,
    padding: "14px 8px",
    background: "#C0392B06",
  },
  statNum: {
    fontFamily: "var(--font-caveat), cursive",
    fontSize: 28,
    fontWeight: 700,
    color: "#1a1a1a",
  },
  statLabel: {
    fontSize: 10.5,
    color: "#6b6148",
    marginTop: 2,
  },
  reviewBox: {
    textAlign: "left",
    border: "1px solid #C0392B22",
    borderRadius: 4,
    padding: "14px 16px",
    marginBottom: 22,
    maxHeight: 220,
    overflowY: "auto",
  },
  reviewRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: 10,
    fontSize: 12.5,
    padding: "5px 0",
    borderBottom: "1px dashed #C0392B22",
  },
};
