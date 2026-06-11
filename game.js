(() => {
  /** @type {HTMLDivElement} */
  const boardEl = document.getElementById("board");
  const hudLevelEl = document.getElementById("hudLevel");
  const hudCoinsEl = document.getElementById("hudCoins");
  const hudMovesEl = document.getElementById("hudMoves");
  const hudTimeEl = document.getElementById("hudTime");

  const btnRestart = document.getElementById("btnRestart");
  const btnPrev = document.getElementById("btnPrev");
  const btnNext = document.getElementById("btnNext");

  const modalEl = document.getElementById("modal");
  const modalTextEl = document.getElementById("modalText");
  const btnModalNext = document.getElementById("btnModalNext");
  const btnModalClose = document.getElementById("btnModalClose");

  /** @type {{name: string, grid: string[]}[]} */
  const LEVELS = Array.isArray(window.LEVELS) ? window.LEVELS : [];

  if (!LEVELS.length) {
    boardEl.textContent = "Не найдены уровни (levels.js).";
    return;
  }

  const CELL_GAP = 6;
  const CELL_SIZE = () => (window.matchMedia("(max-width: 420px)").matches ? 30 : 34);

  /** @type {{levelIdx: number, w: number, h: number, walls: boolean[][], start: {x:number,y:number}, exit: {x:number,y:number}, player: {x:number,y:number}, coins: boolean[][], coinsTotal: number, coinsCollected: number, moves: number, startedAtMs: number, timerId: number | null, finished: boolean}} */
  const state = {
    levelIdx: 0,
    w: 0,
    h: 0,
    walls: [],
    start: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
    player: { x: 0, y: 0 },
    coins: [],
    coinsTotal: 0,
    coinsCollected: 0,
    moves: 0,
    startedAtMs: 0,
    timerId: null,
    finished: false,
  };

  /** @type {HTMLDivElement[]} */
  let cellEls = [];

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function fmtTime(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${pad2(m)}:${pad2(s)}`;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setModal(open, text) {
    if (open) {
      modalEl.classList.add("modal--open");
      modalEl.setAttribute("aria-hidden", "false");
      if (text) modalTextEl.textContent = text;
    } else {
      modalEl.classList.remove("modal--open");
      modalEl.setAttribute("aria-hidden", "true");
    }
  }

  function stopTimer() {
    if (state.timerId != null) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    state.startedAtMs = Date.now();
    state.timerId = window.setInterval(() => {
      if (state.finished) return;
      hudTimeEl.textContent = fmtTime(Date.now() - state.startedAtMs);
    }, 250);
  }

  function parseLevel(levelIdx) {
    const level = LEVELS[levelIdx];
    const rows = level.grid.slice();
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));

    const walls = Array.from({ length: h }, () => Array.from({ length: w }, () => true));
    let start = null;
    let exit = null;

    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        const ch = row[x] ?? "#";
        if (ch === "#") walls[y][x] = true;
        else walls[y][x] = false;

        if (ch === "S") start = { x, y };
        if (ch === "E") exit = { x, y };
      }
    }

    if (!start || !exit) {
      throw new Error(`Уровень ${levelIdx + 1}: нет S или E`);
    }
    if (walls[start.y][start.x]) throw new Error(`Уровень ${levelIdx + 1}: S стоит в стене`);
    if (walls[exit.y][exit.x]) throw new Error(`Уровень ${levelIdx + 1}: E стоит в стене`);

    // Гарантия проходимости: проверяем, что существует путь от S до E.
    // Если в карте ошибка (например, закрытый выход), пользователь сразу увидит понятную проблему.
    const q = [{ x: start.x, y: start.y }];
    const seen = Array.from({ length: h }, () => Array.from({ length: w }, () => false));
    seen[start.y][start.x] = true;
    let ok = false;
    for (let qi = 0; qi < q.length; qi++) {
      const p = q[qi];
      if (p.x === exit.x && p.y === exit.y) {
        ok = true;
        break;
      }
      const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
      ];
      for (const d of dirs) {
        const nx = p.x + d.dx;
        const ny = p.y + d.dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (walls[ny][nx]) continue;
        if (seen[ny][nx]) continue;
        seen[ny][nx] = true;
        q.push({ x: nx, y: ny });
      }
    }
    if (!ok) throw new Error(`Уровень ${levelIdx + 1}: нет пути от S до E`);

    return { w, h, walls, start, exit };
  }

  function buildCoins({ w, h, walls, start, exit, levelIdx }) {
    const coins = Array.from({ length: h }, () => Array.from({ length: w }, () => false));
    const rand = mulberry32(9001 + levelIdx * 1337);

    const candidates = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (walls[y][x]) continue;
        if (x === start.x && y === start.y) continue;
        if (x === exit.x && y === exit.y) continue;
        candidates.push({ x, y });
      }
    }

    // Количество монет растёт с уровнем, но не перегружает поле.
    const desired = Math.min(
      candidates.length,
      Math.max(4, Math.floor((w * h) / 35) + levelIdx * 2)
    );

    // Выбираем уникальные позиции монет.
    for (let i = 0; i < desired && candidates.length > 0; i++) {
      const j = Math.floor(rand() * candidates.length);
      const p = candidates.splice(j, 1)[0];
      coins[p.y][p.x] = true;
    }

    return { coins, coinsTotal: desired };
  }

  function rebuildBoard() {
    const { w, h } = state;
    const cell = CELL_SIZE();
    boardEl.style.gridTemplateColumns = `repeat(${w}, ${cell}px)`;
    boardEl.style.gridTemplateRows = `repeat(${h}, ${cell}px)`;
    boardEl.style.gap = `${CELL_GAP}px`;

    boardEl.innerHTML = "";
    cellEls = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = document.createElement("div");
        d.className = "cell";
        d.dataset.x = String(x);
        d.dataset.y = String(y);
        boardEl.appendChild(d);
        cellEls.push(d);
      }
    }
  }

  function idx(x, y) {
    return y * state.w + x;
  }

  function renderCell(x, y) {
    const el = cellEls[idx(x, y)];
    const isWall = state.walls[y][x];
    el.classList.toggle("cell--wall", isWall);
    el.classList.toggle("cell--floor", !isWall);

    const isExit = x === state.exit.x && y === state.exit.y;
    el.classList.toggle("cell--exit", isExit);
    el.classList.toggle("cell--exitLocked", isExit && state.coinsCollected < state.coinsTotal);

    const isPlayer = x === state.player.x && y === state.player.y;
    el.classList.toggle("cell--player", isPlayer);

    const hasCoin = !isWall && state.coins?.[y]?.[x] === true;
    el.classList.toggle("cell--coin", hasCoin);
  }

  function renderAll() {
    for (let y = 0; y < state.h; y++) {
      for (let x = 0; x < state.w; x++) renderCell(x, y);
    }
  }

  function renderHud() {
    hudLevelEl.textContent = String(state.levelIdx + 1);
    hudCoinsEl.textContent = `${state.coinsCollected}/${state.coinsTotal}`;
    hudMovesEl.textContent = String(state.moves);
    hudTimeEl.textContent = fmtTime(Date.now() - state.startedAtMs);

    btnPrev.disabled = state.levelIdx === 0;
    btnNext.disabled = state.levelIdx === LEVELS.length - 1;
  }

  function loadLevel(levelIdx) {
    const parsed = parseLevel(levelIdx);
    state.levelIdx = levelIdx;
    state.w = parsed.w;
    state.h = parsed.h;
    state.walls = parsed.walls;
    state.start = parsed.start;
    state.exit = parsed.exit;
    state.player = { ...parsed.start };
    const coinsBuilt = buildCoins({ ...parsed, levelIdx });
    state.coins = coinsBuilt.coins;
    state.coinsTotal = coinsBuilt.coinsTotal;
    state.coinsCollected = 0;
    state.moves = 0;
    state.finished = false;

    rebuildBoard();
    renderAll();
    renderHud();
    setModal(false);
    startTimer();
  }

  function tryMove(dx, dy) {
    if (state.finished) return;
    const nx = state.player.x + dx;
    const ny = state.player.y + dy;
    if (nx < 0 || ny < 0 || nx >= state.w || ny >= state.h) return;
    if (state.walls[ny][nx]) return;

    const prev = { ...state.player };
    state.player = { x: nx, y: ny };
    state.moves += 1;

    // Сбор монеты
    if (state.coins?.[ny]?.[nx]) {
      state.coins[ny][nx] = false;
      state.coinsCollected += 1;
    }

    renderCell(prev.x, prev.y);
    renderCell(state.player.x, state.player.y);
    // Обновляем выход, потому что он может "открыться" после последней монеты
    renderCell(state.exit.x, state.exit.y);
    renderHud();

    const exitUnlocked = state.coinsCollected >= state.coinsTotal;
    if (nx === state.exit.x && ny === state.exit.y && exitUnlocked) {
      state.finished = true;
      stopTimer();
      const timeMs = Date.now() - state.startedAtMs;
      const levelName = LEVELS[state.levelIdx]?.name ? ` (${LEVELS[state.levelIdx].name})` : "";
      setModal(
        true,
        `Ты прошёл уровень ${state.levelIdx + 1}${levelName}. Монеты: ${state.coinsCollected}/${state.coinsTotal}. Ходы: ${state.moves}. Время: ${fmtTime(timeMs)}.`
      );
      btnModalNext.disabled = state.levelIdx === LEVELS.length - 1;
    }
  }

  function keyToDir(e) {
    const k = e.key;
    if (k === "ArrowUp" || k === "w" || k === "W" || k === "ц" || k === "Ц") return { dx: 0, dy: -1 };
    if (k === "ArrowDown" || k === "s" || k === "S" || k === "ы" || k === "Ы") return { dx: 0, dy: 1 };
    if (k === "ArrowLeft" || k === "a" || k === "A" || k === "ф" || k === "Ф") return { dx: -1, dy: 0 };
    if (k === "ArrowRight" || k === "d" || k === "D" || k === "в" || k === "В") return { dx: 1, dy: 0 };
    return null;
  }

  window.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dir = keyToDir(e);
    if (!dir) return;
    e.preventDefault();
    tryMove(dir.dx, dir.dy);
  });

  btnRestart.addEventListener("click", () => loadLevel(state.levelIdx));
  btnPrev.addEventListener("click", () => loadLevel(Math.max(0, state.levelIdx - 1)));
  btnNext.addEventListener("click", () => loadLevel(Math.min(LEVELS.length - 1, state.levelIdx + 1)));

  btnModalClose.addEventListener("click", () => setModal(false));
  btnModalNext.addEventListener("click", () => {
    if (state.levelIdx < LEVELS.length - 1) loadLevel(state.levelIdx + 1);
  });

  modalEl.addEventListener("click", (e) => {
    if (e.target === modalEl) setModal(false);
  });

  document.querySelectorAll("[data-dir]").forEach((el) => {
    el.addEventListener("click", () => {
      const dir = el.getAttribute("data-dir");
      if (dir === "up") tryMove(0, -1);
      if (dir === "down") tryMove(0, 1);
      if (dir === "left") tryMove(-1, 0);
      if (dir === "right") tryMove(1, 0);
    });
  });

  window.addEventListener("resize", () => {
    // пересобираем только размеры, чтобы не сбрасывать прогресс
    const prevW = state.w;
    const prevH = state.h;
    if (!prevW || !prevH) return;
    rebuildBoard();
    renderAll();
  });

  loadLevel(0);
})();

