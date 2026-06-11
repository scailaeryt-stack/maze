// Лабиринты задаются символами:
// - # стена (непроходимо)
// - . проход
// - S старт
// - E выход
//
// Уровни ниже генерируются детерминированно (одинаковы при каждом запуске),
// но выглядят как "настоящие" лабиринты: множество поворотов и развилок.
// Это убирает ситуацию, когда можно просто идти вправо/вниз.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeMazeLevel({ w, h, seed, loops, name }) {
  if (w < 9 || h < 9) throw new Error("Слишком маленький уровень");
  if (w % 2 === 0) w += 1;
  if (h % 2 === 0) h += 1;

  const rand = mulberry32(seed);

  /** @type {string[][]} */
  const g = Array.from({ length: h }, () => Array.from({ length: w }, () => "#"));
  const visited = Array.from({ length: h }, () => Array.from({ length: w }, () => false));

  function inBounds(x, y) {
    return x > 0 && y > 0 && x < w - 1 && y < h - 1;
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function carveCell(x, y) {
    if (!inBounds(x, y)) return;
    g[y][x] = ".";
  }

  // Генерация "идеального" лабиринта DFS (каждая клетка соединена, без циклов).
  // Работает по нечётным координатам, стены между клетками — чётные.
  const stack = [{ x: 1, y: 1 }];
  visited[1][1] = true;
  carveCell(1, 1);

  const dirs = [
    { dx: 2, dy: 0 },
    { dx: -2, dy: 0 },
    { dx: 0, dy: 2 },
    { dx: 0, dy: -2 },
  ];

  while (stack.length) {
    const cur = stack[stack.length - 1];
    const order = shuffle(dirs.slice());
    let moved = false;

    for (const d of order) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inBounds(nx, ny)) continue;
      if (visited[ny][nx]) continue;

      // Пробиваем стену между cur и nx/ny
      carveCell(cur.x + d.dx / 2, cur.y + d.dy / 2);
      carveCell(nx, ny);
      visited[ny][nx] = true;
      stack.push({ x: nx, y: ny });
      moved = true;
      break;
    }

    if (!moved) stack.pop();
  }

  // Добавляем "циклы" (лишние проходы), чтобы лабиринт был более запутанным.
  // Это ломает простое правило "всегда держись стены" и делает выбор сложнее.
  const openings = Math.max(0, Math.floor(loops));
  for (let i = 0; i < openings; i++) {
    const x = 1 + Math.floor(rand() * (w - 2));
    const y = 1 + Math.floor(rand() * (h - 2));
    if (g[y][x] !== "#") continue;
    // открываем только те стены, которые разделяют два прохода (чтобы не сделать дырку в границе)
    const neighbors = [
      { x: x + 1, y },
      { x: x - 1, y },
      { x, y: y + 1 },
      { x, y: y - 1 },
    ].filter((p) => inBounds(p.x, p.y) && g[p.y][p.x] === ".");
    if (neighbors.length >= 2) g[y][x] = ".";
  }

  // Старт/выход: противоположные углы внутри рамки.
  g[1][1] = "S";
  g[h - 2][w - 2] = "E";

  return { name, grid: g.map((row) => row.join("")) };
}

window.LEVELS = [
  // Уровни 1–3 постепенно растут.
  makeMazeLevel({ w: 15, h: 11, seed: 101, loops: 6, name: "Уровень 1 — разогрев" }),
  makeMazeLevel({ w: 19, h: 13, seed: 202, loops: 16, name: "Уровень 2 — повороты" }),
  makeMazeLevel({ w: 23, h: 15, seed: 303, loops: 28, name: "Уровень 3 — коридоры" }),

  // Уровни 4–5 НЕ увеличиваем по размеру (предел как у 3-го),
  // усложняем за счёт большего числа циклов/развилок.
  makeMazeLevel({ w: 23, h: 15, seed: 404, loops: 44, name: "Уровень 4 — ловушки" }),
  makeMazeLevel({ w: 23, h: 15, seed: 505, loops: 62, name: "Уровень 5 — финал" }),
];

