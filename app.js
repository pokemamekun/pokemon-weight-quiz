// ===== ポケモン体重比較クイズ =====

const TYPE_JP = {
  normal:'ノーマル', fire:'ほのお', water:'みず', electric:'でんき',
  grass:'くさ', ice:'こおり', fighting:'かくとう', poison:'どく',
  ground:'じめん', flying:'ひこう', psychic:'エスパー', bug:'むし',
  rock:'いわ', ghost:'ゴースト', dragon:'ドラゴン', dark:'あく',
  steel:'はがね', fairy:'フェアリー'
};

const MAX_POKEMON_ID = 898; // Gen1-8
const TOTAL_ROUNDS = 10;

// ===== State =====
let state = {
  difficulty: 'normal',
  round: 0,
  score: 0,
  streak: 0,
  bestStreak: 0,
  pokemonLeft: null,
  pokemonRight: null,
  answered: false,
  startTime: null,
  cache: new Map()
};

// ===== DOM =====
const $ = id => document.getElementById(id);

const dom = {
  startScreen: $('start-screen'),
  gameScreen: $('game-screen'),
  resultScreen: $('result-screen'),
  startBtn: $('start-btn'),
  retryBtn: $('retry-btn'),
  homeBtn: $('home-btn'),
  nextBtn: $('next-btn'),
  scoreValue: $('score-value'),
  roundValue: $('round-value'),
  streakValue: $('streak-value'),
  questionText: $('question-text'),
  questionHint: $('question-hint'),
  pokemonLeft: $('pokemon-left'),
  pokemonRight: $('pokemon-right'),
  imgLeft: $('img-left'),
  imgRight: $('img-right'),
  nameLeft: $('name-left'),
  nameRight: $('name-right'),
  typesLeft: $('types-left'),
  typesRight: $('types-right'),
  weightLeft: $('weight-left'),
  weightRight: $('weight-right'),
  loadingLeft: $('loading-left'),
  loadingRight: $('loading-right'),
  overlayLeft: $('overlay-left'),
  overlayRight: $('overlay-right'),
  resultArea: $('result-area'),
  resultMessage: $('result-message'),
  answerEffect: $('answer-effect'),
  effectText: $('effect-text'),
  resultTrophy: $('result-trophy'),
  resultTitle: $('result-title'),
  finalScoreNum: $('final-score-num'),
  scoreProgress: $('score-progress'),
  statCorrect: $('stat-correct'),
  statBestStreak: $('stat-best-streak'),
  statTime: $('stat-time'),
  resultComment: $('result-comment'),
  battleArea: $('battle-area')
};

// ===== API =====
async function fetchPokemon(id) {
  if (state.cache.has(id)) return state.cache.get(id);
  try {
    const [dataRes, speciesRes] = await Promise.all([
      fetch(`https://pokeapi.co/api/v2/pokemon/${id}`),
      fetch(`https://pokeapi.co/api/v2/pokemon-species/${id}`)
    ]);
    const data = await dataRes.json();
    const species = await speciesRes.json();
    const jpName = species.names.find(n => n.language.name === 'ja')?.name
      || species.names.find(n => n.language.name === 'ja-Hrkt')?.name
      || data.name;
    const pokemon = {
      id: data.id,
      name: jpName,
      enName: data.name,
      weight: data.weight / 10, // hectograms → kg
      types: data.types.map(t => t.type.name),
      sprite: data.sprites.other['official-artwork'].front_default
        || data.sprites.front_default
    };
    state.cache.set(id, pokemon);
    return pokemon;
  } catch (e) {
    console.error('Fetch error:', e);
    return null;
  }
}

function getRandomId() {
  if (state.difficulty === 'easy') {
    return Math.floor(Math.random() * 151) + 1;
  }
  return Math.floor(Math.random() * MAX_POKEMON_ID) + 1;
}

async function getRandomPair() {
  let p1 = null, p2 = null, attempts = 0;
  while (attempts < 20) {
    attempts++;
    const id1 = getRandomId();
    let id2 = getRandomId();
    while (id2 === id1) id2 = getRandomId();
    [p1, p2] = await Promise.all([fetchPokemon(id1), fetchPokemon(id2)]);
    if (!p1 || !p2 || !p1.sprite || !p2.sprite) continue;
    if (p1.weight === p2.weight) continue;
    if (state.difficulty === 'hard') {
      const ratio = Math.min(p1.weight, p2.weight) / Math.max(p1.weight, p2.weight);
      if (ratio < 0.6) continue; // 体重が近いペアのみ
    }
    return [p1, p2];
  }
  return [p1, p2];
}

// ===== Screen Management =====
function showScreen(screen) {
  [dom.startScreen, dom.gameScreen, dom.resultScreen].forEach(s => s.classList.remove('active'));
  screen.classList.add('active');
}

// ===== Difficulty =====
document.querySelectorAll('.difficulty-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.difficulty-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    state.difficulty = btn.dataset.difficulty;
  });
});

// ===== Game Flow =====
async function startGame() {
  state.round = 0;
  state.score = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.startTime = Date.now();
  updateHeader();
  showScreen(dom.gameScreen);
  await nextRound();
}

async function nextRound() {
  state.round++;
  state.answered = false;

  if (state.round > TOTAL_ROUNDS) {
    showResults();
    return;
  }

  // Reset UI
  dom.resultArea.classList.remove('show');
  dom.pokemonLeft.classList.remove('correct', 'wrong', 'heavier', 'disabled');
  dom.pokemonRight.classList.remove('correct', 'wrong', 'heavier', 'disabled');
  dom.overlayLeft.textContent = '';
  dom.overlayRight.textContent = '';
  dom.weightLeft.classList.remove('show');
  dom.weightRight.classList.remove('show');
  dom.questionText.textContent = 'どちらが重い？';
  dom.questionHint.textContent = 'ポケモンをクリックして選ぼう！';

  // Show loading
  dom.imgLeft.style.opacity = '0';
  dom.imgRight.style.opacity = '0';
  dom.loadingLeft.classList.remove('hidden');
  dom.loadingRight.classList.remove('hidden');
  dom.nameLeft.textContent = '???';
  dom.nameRight.textContent = '???';
  dom.typesLeft.innerHTML = '';
  dom.typesRight.innerHTML = '';
  dom.weightLeft.querySelector('.weight-value').textContent = '??.? kg';
  dom.weightRight.querySelector('.weight-value').textContent = '??.? kg';

  updateHeader();

  const pair = await getRandomPair();
  if (!pair[0] || !pair[1]) {
    dom.questionText.textContent = '読み込みエラー。もう一度お試しください。';
    return;
  }

  state.pokemonLeft = pair[0];
  state.pokemonRight = pair[1];

  // Preload images
  await Promise.all([
    loadImage(dom.imgLeft, pair[0].sprite, dom.loadingLeft),
    loadImage(dom.imgRight, pair[1].sprite, dom.loadingRight)
  ]);

  // Show info
  dom.nameLeft.textContent = pair[0].name;
  dom.nameRight.textContent = pair[1].name;
  dom.typesLeft.innerHTML = pair[0].types.map(t =>
    `<span class="type-badge type-${t}">${TYPE_JP[t] || t}</span>`
  ).join('');
  dom.typesRight.innerHTML = pair[1].types.map(t =>
    `<span class="type-badge type-${t}">${TYPE_JP[t] || t}</span>`
  ).join('');
  dom.weightLeft.querySelector('.weight-value').textContent = `${pair[0].weight} kg`;
  dom.weightRight.querySelector('.weight-value').textContent = `${pair[1].weight} kg`;
}

function loadImage(imgEl, src, loader) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      imgEl.src = src;
      imgEl.style.opacity = '1';
      loader.classList.add('hidden');
      resolve();
    };
    img.onerror = () => {
      imgEl.src = '';
      loader.classList.add('hidden');
      resolve();
    };
    img.src = src;
  });
}

function handleAnswer(side) {
  if (state.answered || !state.pokemonLeft || !state.pokemonRight) return;
  state.answered = true;

  const left = state.pokemonLeft;
  const right = state.pokemonRight;
  const heavierSide = left.weight > right.weight ? 'left' : 'right';
  const isCorrect = side === heavierSide;

  // Update score
  if (isCorrect) {
    state.score++;
    state.streak++;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;
  } else {
    state.streak = 0;
  }

  // Show weights
  dom.weightLeft.classList.add('show');
  dom.weightRight.classList.add('show');

  // Mark cards
  dom.pokemonLeft.classList.add('disabled');
  dom.pokemonRight.classList.add('disabled');

  const chosenCard = side === 'left' ? dom.pokemonLeft : dom.pokemonRight;
  const otherCard = side === 'left' ? dom.pokemonRight : dom.pokemonLeft;
  const heavierCard = heavierSide === 'left' ? dom.pokemonLeft : dom.pokemonRight;

  if (isCorrect) {
    chosenCard.classList.add('correct');
    dom[`overlay${capitalize(side)}`].textContent = '⭕';
  } else {
    chosenCard.classList.add('wrong');
    dom[`overlay${capitalize(side)}`].textContent = '❌';
    heavierCard.classList.add('heavier');
  }

  // Effect
  showAnswerEffect(isCorrect);

  // Result message
  const diff = Math.abs(left.weight - right.weight);
  const heavierName = heavierSide === 'left' ? left.name : right.name;
  const lighterName = heavierSide === 'left' ? right.name : left.name;
  const heavierWeight = heavierSide === 'left' ? left.weight : right.weight;
  const lighterWeight = heavierSide === 'left' ? right.weight : left.weight;

  if (isCorrect) {
    dom.resultMessage.innerHTML = `<span style="color:var(--accent-green)">🎉 正解！</span><br>${heavierName}（${heavierWeight}kg）は ${lighterName}（${lighterWeight}kg）より <strong>${diff.toFixed(1)}kg</strong> 重い！`;
  } else {
    dom.resultMessage.innerHTML = `<span style="color:var(--accent-red)">😢 残念…</span><br>${heavierName}（${heavierWeight}kg）の方が ${lighterName}（${lighterWeight}kg）より <strong>${diff.toFixed(1)}kg</strong> 重かった！`;
  }

  // Update header
  updateHeader();

  // Show result area
  setTimeout(() => {
    dom.resultArea.classList.add('show');
    if (state.round >= TOTAL_ROUNDS) {
      dom.nextBtn.querySelector('span').textContent = '結果を見る';
    } else {
      dom.nextBtn.querySelector('span').textContent = '次のポケモン';
    }
  }, 600);
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function showAnswerEffect(isCorrect) {
  dom.effectText.textContent = isCorrect ? '⭕' : '❌';
  dom.effectText.style.color = isCorrect ? 'var(--accent-green)' : 'var(--accent-red)';
  dom.answerEffect.classList.remove('show');
  void dom.answerEffect.offsetWidth; // force reflow
  dom.answerEffect.classList.add('show');
  setTimeout(() => dom.answerEffect.classList.remove('show'), 900);
}

function updateHeader() {
  dom.scoreValue.textContent = state.score;
  dom.roundValue.textContent = Math.min(state.round, TOTAL_ROUNDS);
  dom.streakValue.textContent = state.streak;
}

// ===== Results Screen =====
function showResults() {
  showScreen(dom.resultScreen);

  const elapsed = Math.floor((Date.now() - state.startTime) / 1000);
  const mins = Math.floor(elapsed / 60);
  const secs = elapsed % 60;
  const timeStr = mins > 0 ? `${mins}分${secs}秒` : `${secs}秒`;
  const pct = state.score / TOTAL_ROUNDS;

  // Trophy
  if (pct === 1) dom.resultTrophy.textContent = '👑';
  else if (pct >= 0.8) dom.resultTrophy.textContent = '🏆';
  else if (pct >= 0.6) dom.resultTrophy.textContent = '🥈';
  else if (pct >= 0.4) dom.resultTrophy.textContent = '🥉';
  else dom.resultTrophy.textContent = '💪';

  // Title
  if (pct === 1) dom.resultTitle.textContent = 'パーフェクト！🎉';
  else if (pct >= 0.8) dom.resultTitle.textContent = 'すごい！';
  else if (pct >= 0.6) dom.resultTitle.textContent = 'いい感じ！';
  else dom.resultTitle.textContent = 'ドンマイ！';

  // Stats
  dom.finalScoreNum.textContent = state.score;
  dom.statCorrect.textContent = state.score;
  dom.statBestStreak.textContent = state.bestStreak;
  dom.statTime.textContent = timeStr;

  // Comment
  const comments = {
    10: 'ポケモン博士レベル！全問正解おめでとう！🎊',
    9: 'あと1問でパーフェクトだった！惜しい！',
    8: 'ポケモンの知識がすごい！素晴らしい結果です！',
    7: 'なかなかの実力！もう少しで上級者！',
    6: '半分以上正解！いい調子です！',
    5: 'まずまずの結果！もう一回挑戦しよう！',
  };
  dom.resultComment.textContent = comments[state.score]
    || (state.score >= 6 ? comments[6] : 'ポケモンの体重は奥が深い！もう一度チャレンジ！');

  // Animate score circle
  setTimeout(() => {
    const circumference = 2 * Math.PI * 54; // r=54
    const offset = circumference * (1 - pct);
    dom.scoreProgress.style.strokeDashoffset = offset;
  }, 300);
}

// ===== Event Listeners =====
dom.pokemonLeft.addEventListener('click', () => handleAnswer('left'));
dom.pokemonRight.addEventListener('click', () => handleAnswer('right'));
dom.startBtn.addEventListener('click', startGame);
dom.nextBtn.addEventListener('click', nextRound);
dom.retryBtn.addEventListener('click', () => {
  dom.scoreProgress.style.strokeDashoffset = 339.292;
  startGame();
});
dom.homeBtn.addEventListener('click', () => {
  dom.scoreProgress.style.strokeDashoffset = 339.292;
  showScreen(dom.startScreen);
});

// Keyboard support
document.addEventListener('keydown', (e) => {
  if (!dom.gameScreen.classList.contains('active')) return;
  if (e.key === 'ArrowLeft' || e.key === '1') handleAnswer('left');
  if (e.key === 'ArrowRight' || e.key === '2') handleAnswer('right');
  if (e.key === 'Enter' && state.answered) nextRound();
});
