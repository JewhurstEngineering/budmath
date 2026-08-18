const {
    BAG_PREF_LABELS,
    BAG_PREFS,
    DEFAULT_BAG_PREF,
    DEFAULT_PREROLL_GRAMS,
    GRAMS_PER_EIGHTH,
    GRAMS_PER_HALF,
    GRAMS_PER_OZ,
    GRAMS_PER_QUARTER,
    PREROLL_SIZES,
    UNITS,
    UNIT_ORDER,
    compareDeals,
    convertAll,
    formatAmount,
    formatMoney,
    fromGrams,
    handoffCompareFromLasts,
    handoffLastsFromDeal,
    maxUnits,
    migrateHistoryEntry,
    preferredCombinations,
    resolveMode,
    stashStats,
    toGrams,
    validateThc,
    pushGTMEvent,
} = window.BudMath;

const HISTORY_KEY = 'calculationHistory';
const PREROLL_KEY = 'prerollGrams';
const BAG_PREF_KEY = 'preferredBag';
const BREAKDOWN_UNIT_KEY = 'portionUnit';
const MODE_LABELS = {
    compare: 'Compare',
    convert: 'Convert',
    breakdown: 'Breakdown',
    lasts: 'Lasts',
};
const MODE_TITLES = {
    breakdown: 'BudMath — Weed Calculator: Eighths, Ounces & $/g',
    convert: 'BudMath — Convert Eighths, Ounces & Grams',
    compare: 'BudMath — Compare Cannabis Price per Gram',
    lasts: 'BudMath — How Long Will This Last?',
};
const PRESETS = [
    { name: 'eighth', oz: 0.125 },
    { name: 'quarter', oz: 0.25 },
    { name: 'half', oz: 0.5 },
    { name: 'ounce', oz: 1 },
    { name: '2 oz', oz: 2 },
];
const YIELD_ROWS = [
    { key: 'ounces', name: 'ounce', each: `${GRAMS_PER_OZ} g each`, pref: 'ounces' },
    { key: 'halves', name: 'half', each: `${GRAMS_PER_HALF} g each`, pref: 'halves' },
    { key: 'quarters', name: 'quarter', each: `${GRAMS_PER_QUARTER} g each`, pref: 'quarters' },
    { key: 'eighths', name: 'eighth', each: `${GRAMS_PER_EIGHTH} g each`, pref: 'eighths' },
    { key: 'prerolls', name: 'preroll', each: null, pref: null },
];

const els = {};
let mode = 'breakdown';
let breakdownUnit = 'oz';
let prerollGrams = DEFAULT_PREROLL_GRAMS;
let preferredBag = DEFAULT_BAG_PREF;
let liveTimer = 0;
let lastHandoff = null;
let tapeDragging = false;
let tapeMax = 1;

function $(id) {
    return document.getElementById(id);
}

function debounceLive() {
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => render({ save: false }), 150);
}

function parseNumber(value) {
    if (value === '' || value === null || value === undefined) return null;
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : NaN;
}

const LOOKS = ['plain', 'acid', 'tetris', 'matrix'];
const LOOK_LABELS = { plain: 'Plain', acid: 'Acid', tetris: 'Tetris', matrix: 'Matrix' };
const LOOK_META = {
    plain: { day: '#efe9db', night: '#1b1913' },
    acid: { day: '#1a0820', night: '#07030f' },
    tetris: { day: '#eef3d6', night: '#0a0a12' },
    matrix: { day: '#031a0a', night: '#010301' },
};
const TETROMINOES = [
    { color: '#00f0f0', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
    { color: '#f0d000', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    { color: '#a000f0', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
    { color: '#00f000', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
    { color: '#f00000', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    { color: '#0000f0', cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
    { color: '#f0a000', cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
];
const MATRIX_GLYPHS = 'アァカサタナハマヤャラワガザダバパイィキシチニヒミリギジヂビピウゥクスツヌフムユュルグズブプエェケセテネヘメレゲゼデベペオォコソトノホモヨョロヲゴゾドボポヴッン0123456789';

function currentPaper() {
    return document.documentElement.classList.contains('dark') ? 'night' : 'day';
}

function currentLook() {
    return LOOKS.find((look) => look !== 'plain' && document.documentElement.classList.contains(`look-${look}`)) || 'plain';
}

function readStoredPaper() {
    const paper = localStorage.getItem('paper');
    if (paper === 'day' || paper === 'night') return paper;
    const theme = localStorage.getItem('theme');
    if (theme === 'night' || theme === 'acid') return 'night';
    return localStorage.getItem('darkMode') === 'enabled' ? 'night' : 'day';
}

function readStoredLook() {
    const look = localStorage.getItem('look');
    if (LOOKS.includes(look)) return look;
    if (look === 'simpsons' || look === 'kush') return 'plain';
    return localStorage.getItem('theme') === 'acid' ? 'acid' : 'plain';
}

function setThemeColor() {
    const meta = document.querySelector('meta[name="theme-color"]');
    const colors = LOOK_META[currentLook()] || LOOK_META.plain;
    if (meta) meta.setAttribute('content', colors[currentPaper()]);
}

function applyPaper(paper) {
    const next = paper === 'night' ? 'night' : 'day';
    document.documentElement.classList.toggle('dark', next === 'night');
    els.paperToggle.textContent = next === 'night' ? 'Day' : 'Night';
    els.paperToggle.setAttribute('aria-pressed', String(next === 'night'));
    els.paperToggle.setAttribute('aria-label', next === 'night' ? 'Switch to day paper' : 'Switch to night paper');
    localStorage.setItem('paper', next);
    setThemeColor();
}

function applyLook(look) {
    const next = LOOKS.includes(look) ? look : 'plain';
    LOOKS.forEach((name) => {
        if (name === 'plain') return;
        document.documentElement.classList.toggle(`look-${name}`, name === next);
    });
    els.lookLabel.textContent = LOOK_LABELS[next];
    els.lookList.querySelectorAll('[data-look]').forEach((btn) => {
        btn.setAttribute('aria-selected', String(btn.dataset.look === next));
    });
    localStorage.setItem('look', next);
    setThemeColor();
    syncFx();
}

function setLookMenuOpen(open) {
    els.lookToggle.setAttribute('aria-expanded', String(open));
    els.lookList.hidden = !open;
}

function initTheme() {
    applyPaper(readStoredPaper());
    applyLook(readStoredLook());
    els.paperToggle.addEventListener('click', () => {
        const next = currentPaper() === 'night' ? 'day' : 'night';
        applyPaper(next);
        pushGTMEvent('theme_change', { theme_mode: next === 'night' ? 'dark' : 'light', look: currentLook() });
    });
    els.lookToggle.addEventListener('click', (event) => {
        event.stopPropagation();
        setLookMenuOpen(els.lookList.hidden);
    });
    els.lookList.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-look]');
        if (!btn) return;
        applyLook(btn.dataset.look);
        setLookMenuOpen(false);
        pushGTMEvent('theme_change', { theme_mode: currentPaper() === 'night' ? 'dark' : 'light', look: currentLook() });
    });
    document.addEventListener('click', () => setLookMenuOpen(false));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setLookMenuOpen(false);
    });
}

let fxRaf = 0;
let fxMode = 'off';
let fxDrops = [];
let fxW = 0;
let fxH = 0;
let fxLast = 0;
let tetris = null;

function reduceMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function stopFx() {
    cancelAnimationFrame(fxRaf);
    fxRaf = 0;
    fxMode = 'off';
    tetris = null;
    fxLast = 0;
    if (!els.fx) return;
    els.fx.classList.add('is-off');
    const ctx = els.fx.getContext('2d');
    if (ctx) ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ctx) ctx.clearRect(0, 0, els.fx.width, els.fx.height);
    setTetrisPadVisible(false);
}

function sizeFx() {
    const canvas = els.fx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxW = w;
    fxH = h;
    return { ctx, w, h };
}

function rotateCells(cells, turns) {
    let out = cells.map((cell) => cell.slice());
    for (let i = 0; i < turns; i += 1) {
        out = out.map(([x, y]) => [y, -x]);
    }
    const minX = Math.min(...out.map((cell) => cell[0]));
    const minY = Math.min(...out.map((cell) => cell[1]));
    return out.map(([x, y]) => [x - minX, y - minY]);
}

function emptyBoard(rows, cols) {
    return Array.from({ length: rows }, () => Array(cols).fill(null));
}

function randomGlyph() {
    return MATRIX_GLYPHS[Math.floor(Math.random() * MATRIX_GLYPHS.length)];
}

function tetrisBlocks(piece) {
    return piece.cells.map(([cx, cy]) => ({ x: piece.x + cx, y: piece.y + cy }));
}

function tetrisHits(board, piece, cols, rows) {
    return tetrisBlocks(piece).some(({ x, y }) => (
        x < 0 || x >= cols || y >= rows || (y >= 0 && board[y][x])
    ));
}

function hitsLive(piece, ignore) {
    if (!tetris) return false;
    const blocks = tetrisBlocks(piece);
    return tetris.pieces.some((other) => {
        if (other === ignore) return false;
        const theirs = tetrisBlocks(other);
        return blocks.some((block) => theirs.some((cell) => cell.x === block.x && cell.y === block.y));
    });
}

function columnHeight(board, col) {
    for (let r = 0; r < board.length; r += 1) {
        if (board[r][col]) return board.length - r;
    }
    return 0;
}

function spawnTetromino(cols, board) {
    const shape = TETROMINOES[Math.floor(Math.random() * TETROMINOES.length)];
    const cells = rotateCells(shape.cells, Math.floor(Math.random() * 4));
    const width = 1 + Math.max(...cells.map((cell) => cell[0]));
    const maxX = Math.max(0, cols - width);
    let x;
    if (board && Math.random() < 0.65) {
        let best = [];
        let bestH = Infinity;
        for (let i = 0; i <= maxX; i += 1) {
            let height = 0;
            for (let k = 0; k < width; k += 1) height = Math.max(height, columnHeight(board, i + k));
            if (height < bestH) {
                bestH = height;
                best = [i];
            } else if (height === bestH) best.push(i);
        }
        x = best[Math.floor(Math.random() * best.length)];
    } else {
        x = Math.floor(Math.random() * (maxX + 1));
    }
    return {
        cells,
        color: shape.color,
        x,
        y: 0,
        dropAcc: 0,
        fast: false,
    };
}

function trySpawnPiece() {
    for (let i = 0; i < 10; i += 1) {
        const piece = spawnTetromino(tetris.cols, tetris.board);
        if (!tetrisHits(tetris.board, piece, tetris.cols, tetris.rows) && !hitsLive(piece)) {
            tetris.pieces.push(piece);
            tetris.controlled = piece;
            return true;
        }
    }
    tetris.board = emptyBoard(tetris.rows, tetris.cols);
    const piece = spawnTetromino(tetris.cols, tetris.board);
    tetris.pieces = [piece];
    tetris.controlled = piece;
    return true;
}

function nextSpawnWait() {
    return 1000 + Math.random() * 2000;
}

function lockTetromino(board, piece) {
    tetrisBlocks(piece).forEach(({ x, y }) => {
        if (y >= 0 && y < board.length && x >= 0 && x < board[0].length) {
            board[y][x] = piece.color;
        }
    });
}

function fullTetrisRows(board) {
    const rows = [];
    board.forEach((row, i) => {
        if (row.every(Boolean)) rows.push(i);
    });
    return rows;
}

function dropTetrisRows(board, cleared) {
    const cols = board[0].length;
    const keep = board.filter((_, i) => !cleared.includes(i));
    while (keep.length < board.length) keep.unshift(Array(cols).fill(null));
    return keep;
}

function startTetris(w, h) {
    const cell = 16;
    const cols = Math.max(8, Math.floor(w / cell));
    const rows = Math.max(12, Math.floor(h / cell));
    const board = emptyBoard(rows, cols);
    if (reduceMotion()) {
        const fill = Math.floor(rows * 0.3);
        for (let r = rows - fill; r < rows; r += 1) {
            for (let c = 0; c < cols; c += 1) {
                if (Math.random() > 0.2) board[r][c] = TETROMINOES[Math.floor(Math.random() * TETROMINOES.length)].color;
            }
        }
    }
    tetris = {
        cell,
        cols,
        rows,
        board,
        pieces: [],
        controlled: null,
        dropMs: 140,
        spawnIn: 280,
        clearing: [],
        clearMs: 0,
    };
    if (!reduceMotion()) trySpawnPiece();
}

let tetHold = { action: null, delay: 0, repeat: 0 };

function livePiece() {
    if (!tetris) return null;
    if (tetris.controlled && tetris.pieces.includes(tetris.controlled)) return tetris.controlled;
    return tetris.pieces[tetris.pieces.length - 1] || null;
}

function pieceLowestY(piece) {
    return Math.max(...tetrisBlocks(piece).map((block) => block.y));
}

function canSteer(piece) {
    if (!tetris || !tetrisPadOpen()) return true;
    return pieceLowestY(piece) < tetris.rows * 0.75;
}

function dropInterval(piece) {
    if (piece.fast) return 36;
    if (!tetrisPadOpen()) return tetris.dropMs;
    return canSteer(piece) ? 560 : 170;
}

function enterPlayMode() {
    if (!tetris) return;
    const keep = livePiece();
    tetris.pieces = keep ? [keep] : [];
    tetris.controlled = keep || null;
    tetris.spawnIn = keep ? 1e9 : 240;
}

function exitPlayMode() {
    if (!tetris) return;
    tetris.spawnIn = Math.min(tetris.spawnIn, 500);
}

function nudgeLive(dx, dy, rot) {
    const piece = livePiece();
    if (!piece || !tetris || tetris.clearing.length) return false;
    if (tetrisPadOpen() && !canSteer(piece) && (dx !== 0 || rot)) return false;
    let cells = piece.cells;
    if (rot) cells = rotateCells(cells, 1);
    const kicks = rot ? [0, -1, 1, -2, 2] : [0];
    return kicks.some((kick) => {
        const next = { ...piece, cells, x: piece.x + dx + kick, y: piece.y + dy };
        if (tetrisHits(tetris.board, next, tetris.cols, tetris.rows) || hitsLive(next, piece)) return false;
        piece.cells = cells;
        piece.x = next.x;
        piece.y = next.y;
        return true;
    });
}

function tetrisPadOpen() {
    return els.tetrisPad && !els.tetrisPad.hidden && els.tetrisPlay.getAttribute('aria-expanded') === 'true';
}

function setTetrisPadOpen(open) {
    if (!els.tetrisPlay) return;
    els.tetrisPlay.setAttribute('aria-expanded', String(open));
    els.tetrisPlay.textContent = open ? 'Hide' : 'Play';
    els.tetrisStick.hidden = !open;
    document.documentElement.classList.toggle('play-tetris', open);
    tetHold.action = null;
    if (open) enterPlayMode();
    else exitPlayMode();
}

function setTetrisPadVisible(on) {
    if (!els.tetrisPad) return;
    els.tetrisPad.hidden = !on;
    if (!on) setTetrisPadOpen(false);
    document.documentElement.classList.toggle('play-tetris', false);
}

function stepHold(dt) {
    if (!tetHold.action || tetHold.action === 'rotate') return;
    tetHold.delay += dt;
    if (tetHold.delay < 180) return;
    tetHold.repeat += dt;
    if (tetHold.repeat < 85) return;
    tetHold.repeat = 0;
    if (tetHold.action === 'left') nudgeLive(-1, 0, false);
    if (tetHold.action === 'right') nudgeLive(1, 0, false);
    if (tetHold.action === 'down') nudgeLive(0, 1, false);
}

function tetPress(action, down) {
    if (!tetris) return;
    if (action === 'rotate') {
        if (down) nudgeLive(0, 0, true);
        return;
    }
    if (down) {
        tetHold.action = action;
        tetHold.delay = 0;
        tetHold.repeat = 0;
        if (action === 'left') nudgeLive(-1, 0, false);
        if (action === 'right') nudgeLive(1, 0, false);
        if (action === 'down') {
            const piece = livePiece();
            if (piece) piece.fast = true;
            nudgeLive(0, 1, false);
        }
    } else if (tetHold.action === action) {
        tetHold.action = null;
        const piece = livePiece();
        if (piece) piece.fast = false;
    }
}

function stepTetris(dt) {
    if (!tetris) return;
    stepHold(dt);
    if (tetris.clearing.length) {
        tetris.clearMs -= dt;
        if (tetris.clearMs > 0) return;
        tetris.board = dropTetrisRows(tetris.board, tetris.clearing);
        tetris.clearing = [];
        tetris.spawnIn = Math.min(tetris.spawnIn, tetrisPadOpen() ? 500 : 400);
        return;
    }
    tetris.spawnIn -= dt;
    const maxLive = tetrisPadOpen() ? 1 : 4;
    if (tetris.spawnIn <= 0 && tetris.pieces.length < maxLive) {
        trySpawnPiece();
        tetris.spawnIn = tetrisPadOpen() ? 1e9 : nextSpawnWait();
    }
    const locked = [];
    tetris.pieces.forEach((piece) => {
        const interval = dropInterval(piece);
        piece.dropAcc += dt;
        while (piece.dropAcc >= interval) {
            piece.dropAcc -= interval;
            const fallen = { ...piece, y: piece.y + 1 };
            if (!tetrisHits(tetris.board, fallen, tetris.cols, tetris.rows) && !hitsLive(fallen, piece)) {
                piece.y += 1;
            } else {
                lockTetromino(tetris.board, piece);
                locked.push(piece);
                break;
            }
        }
    });
    if (!locked.length) return;
    tetris.pieces = tetris.pieces.filter((piece) => !locked.includes(piece));
    if (locked.includes(tetris.controlled)) {
        tetris.controlled = tetris.pieces[tetris.pieces.length - 1] || null;
    }
    if (tetrisPadOpen() && !tetris.pieces.length) {
        tetris.spawnIn = Math.min(tetris.spawnIn, 480);
    }
    const lines = fullTetrisRows(tetris.board);
    if (lines.length) {
        tetris.clearing = lines;
        tetris.clearMs = 160;
    }
}

function drawTetrominoBlock(ctx, x, y, size, color) {
    const s = size - 1;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, s, s);
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.fillRect(x, y, s, 2);
    ctx.fillRect(x, y, 2, s);
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillRect(x, y + s - 2, s, 2);
    ctx.fillRect(x + s - 2, y, 2, s);
}

function paintTetris(ctx, w, h) {
    if (!tetris) return;
    const { cell, cols, rows, board, pieces, clearing } = tetris;
    ctx.clearRect(0, 0, w, h);
    const flash = clearing.length && Math.floor(performance.now() / 80) % 2 === 0;
    for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
            const color = board[r][c];
            if (!color) continue;
            drawTetrominoBlock(ctx, c * cell, r * cell, cell, flash && clearing.includes(r) ? '#f4f4ff' : color);
        }
    }
    const live = livePiece();
    pieces.forEach((piece) => {
        tetrisBlocks(piece).forEach(({ x, y }) => {
            if (y < 0) return;
            const color = piece === live && tetrisPadOpen() && canSteer(piece) ? '#ffffff' : piece.color;
            drawTetrominoBlock(ctx, x * cell, y * cell, cell, color);
        });
    });
}

function seedMatrix(w, h, size) {
    const cols = Math.max(8, Math.floor(w / size));
    fxDrops = Array.from({ length: cols }, () => ({
        y: Math.random() * -30,
        speed: 0.12 + Math.random() * 0.28,
        glyphs: Array.from({ length: 14 }, randomGlyph),
        lastCell: -999,
    }));
}

function paintMatrix(ctx, w, h, size, moving) {
    ctx.fillStyle = 'rgba(1, 8, 1, 0.1)';
    ctx.fillRect(0, 0, w, h);
    ctx.font = `${size}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textBaseline = 'top';
    fxDrops.forEach((drop, i) => {
        const x = i * size;
        const cell = Math.floor(drop.y);
        if (moving && cell !== drop.lastCell) {
            drop.lastCell = cell;
            drop.glyphs.unshift(randomGlyph());
            drop.glyphs.pop();
        }
        drop.glyphs.forEach((glyph, t) => {
            ctx.globalAlpha = t === 0 ? 1 : Math.max(0, 1 - t / 13);
            ctx.fillStyle = t === 0 ? '#c8ffc8' : '#1a8a32';
            ctx.fillText(glyph, x, (drop.y - t) * size);
        });
        ctx.globalAlpha = 1;
        if (moving) {
            drop.y += drop.speed;
            if (drop.y * size > h + 16 * drop.glyphs.length && Math.random() > 0.97) {
                drop.y = -Math.random() * 18;
                drop.speed = 0.12 + Math.random() * 0.28;
            }
        }
    });
}

function tickFx(now) {
    if (fxMode === 'off' || !els.fx) return;
    const ctx = els.fx.getContext('2d');
    const moving = !reduceMotion();
    const t = now || performance.now();
    const dt = Math.min(48, t - (fxLast || t));
    fxLast = t;
    if (fxMode === 'tetris') {
        if (moving) stepTetris(dt);
        paintTetris(ctx, fxW, fxH);
    }
    if (fxMode === 'matrix') paintMatrix(ctx, fxW, fxH, 16, moving);
    if (moving) fxRaf = requestAnimationFrame(tickFx);
}

function syncFx() {
    const look = currentLook();
    if (look !== 'tetris' && look !== 'matrix') {
        stopFx();
        return;
    }
    cancelAnimationFrame(fxRaf);
    els.fx.classList.remove('is-off');
    const { ctx, w, h } = sizeFx();
    fxMode = look;
    fxLast = 0;
    if (look === 'tetris') {
        startTetris(w, h);
        setTetrisPadVisible(true);
    } else {
        setTetrisPadVisible(false);
    }
    if (look === 'matrix') {
        ctx.fillStyle = '#010301';
        ctx.fillRect(0, 0, w, h);
        seedMatrix(w, h, 16);
    }
    tickFx();
}

function initFx() {
    window.addEventListener('resize', () => {
        if (fxMode === 'off') return;
        syncFx();
    });
    bindTetrisPad();
    syncFx();
}

function bindTetrisPad() {
    if (!els.tetrisPlay) return;
    els.tetrisPlay.addEventListener('click', (event) => {
        event.stopPropagation();
        setTetrisPadOpen(!tetrisPadOpen());
    });
    els.tetrisStick.addEventListener('pointerdown', (event) => {
        const btn = event.target.closest('[data-tet]');
        if (!btn) return;
        event.preventDefault();
        event.stopPropagation();
        btn.setPointerCapture(event.pointerId);
        tetPress(btn.dataset.tet, true);
    });
    els.tetrisStick.addEventListener('pointerup', (event) => {
        const btn = event.target.closest('[data-tet]');
        if (!btn) return;
        tetPress(btn.dataset.tet, false);
    });
    els.tetrisStick.addEventListener('pointercancel', () => tetPress(tetHold.action, false));
    document.addEventListener('keydown', (event) => {
        if (!tetrisPadOpen()) return;
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        const action = ({
            ArrowLeft: 'left',
            ArrowRight: 'right',
            ArrowDown: 'down',
            ArrowUp: 'rotate',
            KeyX: 'rotate',
        })[event.code];
        if (!action) return;
        event.preventDefault();
        if (event.repeat && action === 'rotate') return;
        if (event.repeat) return;
        tetPress(action, true);
    });
    document.addEventListener('keyup', (event) => {
        if (!tetrisPadOpen()) return;
        const action = ({
            ArrowLeft: 'left',
            ArrowRight: 'right',
            ArrowDown: 'down',
        })[event.code];
        if (action) tetPress(action, false);
    });
}


function setSegment(container, attr, value) {
    container.querySelectorAll('.seg__btn').forEach((btn) => {
        const selected = btn.getAttribute(attr) === String(value);
        btn.setAttribute('aria-pressed', String(selected));
    });
}

function setMode(next, { updateHash = true } = {}) {
    const resolved = resolveMode(next) || 'breakdown';
    mode = resolved;
    if (updateHash && location.hash.replace('#', '') !== resolved) {
        history.replaceState(null, '', `#${resolved}`);
    }

    els.modeTabs.querySelectorAll('[role="tab"]').forEach((tab) => {
        const selected = tab.dataset.mode === resolved;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
    });

    document.querySelectorAll('[data-panel]').forEach((panel) => {
        const active = panel.dataset.panel === resolved;
        panel.hidden = !active;
        panel.classList.toggle('hidden', !active);
        panel.querySelectorAll('input, select, textarea, button').forEach((control) => {
            control.disabled = !active;
        });
    });

    document.title = MODE_TITLES[resolved] || MODE_TITLES.breakdown;
    els.result.classList.add('hidden');
    lastHandoff = null;
    if (els.resultContent) render({ save: false });
}

function showReceipt(html) {
    els.resultContent.innerHTML = html;
    els.result.classList.remove('hidden', 'result--error');
}

function showInvalid(message) {
    els.resultContent.innerHTML = `
        <p class="result__headline">Check the numbers</p>
        <p class="result__sub">${message}</p>`;
    els.result.classList.remove('hidden');
    els.result.classList.add('result--error');
    pushGTMEvent('calculation_error', { error_type: 'invalid_input', calculator_type: mode });
}

function plural(count, singular, pluralForm) {
    return `${count} ${count === 1 ? singular : (pluralForm || `${singular}s`)}`;
}

function comboParts(combo) {
    const parts = [];
    if (combo.ounces) parts.push(plural(combo.ounces, 'ounce'));
    if (combo.halves) parts.push(plural(combo.halves, 'half', 'halves'));
    if (combo.quarters) parts.push(plural(combo.quarters, 'quarter'));
    if (combo.eighths) parts.push(plural(combo.eighths, 'eighth'));
    if (combo.prerolls) parts.push(plural(combo.prerolls, 'preroll'));
    return parts;
}

function comboSentence(combo) {
    return comboParts(combo).join(' + ') || 'nothing yet';
}

function ledgerRows(rows) {
    return rows.map((row) => `
        <div class="ledger__row">
            <span class="ledger__name">${row.name}</span>
            ${row.each ? `<span class="ledger__each">${row.each}</span>` : '<span></span>'}
            <span class="ledger__count">${row.count}</span>
        </div>`).join('');
}

function leftoverTail(leftover) {
    if (!(leftover > 0)) return 'even';
    return `${formatAmount(leftover)} g left`;
}

function thcNote(breakdown) {
    if (!Number.isFinite(breakdown.perMg)) {
        return '<p class="card__note">Add label THC % for theoretical $/mg — not a dose.</p>';
    }
    return `<div class="ledger">${ledgerRows([
        { name: `${formatAmount(breakdown.totalMg, 1)} mg`, each: 'on the label', count: '' },
        { name: `$${formatMoney(breakdown.perMg)}`, each: '/ mg', count: '' },
        { name: `$${formatMoney(breakdown.perTenMg)}`, each: '/ 10 mg', count: '' },
    ])}</div>`;
}

function readCompareSide(prefix) {
    return {
        price: parseNumber(els[`${prefix}Price`].value),
        amount: parseNumber(els[`${prefix}Amount`].value),
        unit: els[`${prefix}Unit`].value || 'eighth',
        thcPercent: parseNumber(els[`${prefix}Thc`].value),
    };
}

function sideFilled(side) {
    return side.price !== null && side.amount !== null;
}

function currentBreakdownOz() {
    const amount = parseNumber(els.breakdownAmount.value);
    if (amount === null || !Number.isFinite(amount) || amount < 0) return 0;
    return toGrams(amount, breakdownUnit) / GRAMS_PER_OZ;
}

function writeBreakdownFromOz(oz) {
    const grams = Math.max(0, oz) * GRAMS_PER_OZ;
    const amount = fromGrams(grams, breakdownUnit);
    els.breakdownAmount.value = formatAmount(amount, breakdownUnit === 'g' ? 2 : 3);
}

function tapeMaxFor(oz) {
    return Math.max(1, Math.ceil(Math.max(oz, 0) - 1e-9) || 1);
}

function renderTape(oz) {
    tapeMax = tapeMaxFor(oz);
    const clamped = Math.min(Math.max(oz, 0), tapeMax);
    els.tape.dataset.max = String(tapeMax);
    els.tape.setAttribute('aria-valuemax', String(tapeMax));
    els.tape.setAttribute('aria-valuenow', String(Number(clamped.toFixed(3))));
    els.tape.setAttribute('aria-valuetext', `${formatAmount(clamped, 3)} oz`);

    const ticks = [];
    const steps = tapeMax * 16;
    for (let i = 0; i <= steps; i += 1) {
        const tOz = i / 16;
        const major = i % 8 === 0;
        const mid = i % 4 === 0;
        ticks.push(`<span class="tape__tick" style="left:${(tOz / tapeMax) * 100}%;height:${major ? 46 : mid ? 30 : 16}px;border-left-width:${major ? 2 : 1}px;opacity:${major ? 1 : 0.4}"></span>`);
    }

    const labels = [];
    function addLabel(markOz, name) {
        if (markOz > tapeMax + 1e-9) return;
        const pct = (markOz / tapeMax) * 100;
        const shift = markOz === 0 ? 'translateX(0)' : markOz === tapeMax ? 'translateX(-100%)' : 'translateX(-50%)';
        labels.push(`
            <div class="tape__label" style="left:${pct}%;transform:${shift}">
                <div class="tape__label-name">${name}</div>
                <div class="tape__label-oz">${formatAmount(markOz, 3)} oz</div>
            </div>`);
    }
    if (tapeMax === 1) {
        addLabel(0.25, 'qtr');
        addLabel(0.5, 'half');
        addLabel(1, 'oz');
    } else {
        if (tapeMax <= 2) addLabel(0.5, 'half');
        for (let n = 1; n <= tapeMax; n += 1) {
            addLabel(n, n === 1 ? 'oz' : `${n}`);
        }
    }

    const markerPct = (clamped / tapeMax) * 100;
    const flagShift = markerPct > 82 ? 'translateX(-100%)' : markerPct < 12 ? 'translateX(0)' : 'translateX(-50%)';
    els.tape.innerHTML = `
        ${ticks.join('')}
        ${labels.join('')}
        <span class="tape__marker" style="left:${markerPct}%"></span>
        <span class="tape__flag" style="left:${markerPct}%;transform:${flagShift}">${formatAmount(clamped, 3)} oz</span>`;
}

function ozFromPointer(event) {
    const rect = els.tape.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width);
    return (x / rect.width) * tapeMax;
}

function applyTapeOz(oz) {
    writeBreakdownFromOz(oz);
    render({ save: false });
}

function bindTape() {
    const onMove = (event) => {
        if (!tapeDragging) return;
        applyTapeOz(ozFromPointer(event));
    };
    const onUp = () => {
        tapeDragging = false;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
    };

    els.tape.addEventListener('pointerdown', (event) => {
        if (mode !== 'breakdown') return;
        event.preventDefault();
        tapeDragging = true;
        els.tape.setPointerCapture(event.pointerId);
        applyTapeOz(ozFromPointer(event));
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    });

    els.tape.addEventListener('keydown', (event) => {
        if (mode !== 'breakdown') return;
        const step = event.shiftKey ? 0.125 : 0.01;
        let oz = currentBreakdownOz();
        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') oz += step;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') oz -= step;
        else if (event.key === 'Home') oz = 0;
        else if (event.key === 'End') oz = tapeMaxFor(oz);
        else return;
        event.preventDefault();
        applyTapeOz(Math.max(0, oz));
    });
}

function renderPresets(currentOz) {
    els.presets.innerHTML = PRESETS.map((preset) => {
        const on = Math.abs(currentOz - preset.oz) < 1e-6 ? ' is-on' : '';
        return `<button type="button" class="preset${on}" data-oz="${preset.oz}">${preset.name}</button>`;
    }).join('');
}

function paintBreakdown(amount) {
    const empty = amount === null;
    const invalid = !empty && (!Number.isFinite(amount) || amount < 0);
    const grams = empty || invalid ? 0 : toGrams(amount, breakdownUnit);
    const oz = grams / GRAMS_PER_OZ;

    renderTape(oz);
    renderPresets(empty || invalid ? -1 : oz);

    if (empty) {
        els.verdict.textContent = 'Type or tap a weight';
        els.gramsLine.textContent = '';
        els.combos.hidden = true;
        els.combos.innerHTML = '';
        els.yields.innerHTML = '';
        els.breakdownNote.textContent = '';
        return false;
    }
    if (invalid) {
        els.verdict.textContent = 'Check the numbers';
        els.gramsLine.textContent = '';
        els.combos.hidden = true;
        els.combos.innerHTML = '';
        els.yields.innerHTML = '';
        els.breakdownNote.textContent = 'Enter a valid amount';
        return { error: 'Enter a valid amount' };
    }

    const max = maxUnits(grams, prerollGrams);
    const mixed = preferredCombinations(grams, {
        preferred: preferredBag,
        prerollGrams,
        maxResults: 4,
    });
    const bagLabel = BAG_PREF_LABELS[preferredBag] || preferredBag;
    const primary = mixed[0];

    els.gramsLine.textContent = `${formatAmount(grams)} g · 28 g ounce`;
    els.verdict.textContent = primary ? comboSentence(primary) : 'leftover only';

    const alts = mixed.slice(1);
    els.combos.hidden = alts.length === 0;
    els.combos.innerHTML = alts.length
        ? `<p class="kicker">Other ways</p>${alts.map((combo) => `
            <div class="combo">
                <div class="combo__row">
                    <span class="combo__text">${comboSentence(combo)}</span>
                    <span class="combo__tail">${leftoverTail(combo.leftover)}</span>
                </div>
            </div>`).join('')}`
        : '';

    els.yields.innerHTML = YIELD_ROWS.map((row) => {
        const count = max[row.key] || 0;
        const each = row.key === 'prerolls' ? `${prerollGrams} g each` : row.each;
        const pref = row.pref === preferredBag ? ' is-pref' : '';
        return `<div class="ledger__row${pref}">
            <span class="ledger__name">${row.name}</span>
            <span class="ledger__each">${each}</span>
            <span class="ledger__count">${count}</span>
        </div>`;
    }).join('');

    const leftover = primary ? primary.leftover : 0;
    els.breakdownNote.textContent = leftover > 0
        ? `${formatAmount(leftover)} g leftover`
        : '';

    lastHandoff = {
        convert: { amount, fromUnit: breakdownUnit, toUnit: 'g' },
    };

    return {
        mode: 'breakdown',
        inputs: { amount, unit: breakdownUnit, prerollGrams, preferredBag },
        summary: `${formatAmount(amount)} ${breakdownUnit} → ${formatAmount(grams)} g`,
        result: grams,
    };
}

function renderCompare() {
    const left = readCompareSide('compareA');
    const right = readCompareSide('compareB');
    const rightStarted = right.price !== null || right.amount !== null || right.thcPercent !== null;

    if (!sideFilled(left)) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(left.price) || left.price < 0 || !Number.isFinite(left.amount) || left.amount <= 0) {
        return { error: 'Enter a price and weight for option A' };
    }
    const leftThc = validateThc(left.thcPercent);
    if (!leftThc.ok) return { error: leftThc.error };
    if (rightStarted && (!Number.isFinite(right.price) || right.price < 0 || !Number.isFinite(right.amount) || right.amount <= 0)) {
        return { error: 'Finish option B or leave it blank' };
    }
    const rightThc = validateThc(right.thcPercent);
    if (rightStarted && !rightThc.ok) return { error: rightThc.error };

    const leftGrams = toGrams(left.amount, left.unit);
    const rightInput = sideFilled(right)
        ? { price: right.price, grams: toGrams(right.amount, right.unit), thcPercent: rightThc.value }
        : null;
    const { a, b, winner } = compareDeals(
        { price: left.price, grams: leftGrams, thcPercent: leftThc.value },
        rightInput,
    );

    function dealCard(label, side, breakdown, isWin) {
        const win = isWin ? ' card--win' : '';
        const sticker = isWin ? '<span class="win-mark">Better buy</span>' : '';
        return `<article class="card${win}">
            ${sticker}
            <div class="card__title"><span>${label}</span><span>${formatAmount(side.amount)} ${UNITS[side.unit].short}</span></div>
            <div class="card__price">$${formatMoney(breakdown.perGram)}/g</div>
            <p class="card__note">$${formatMoney(breakdown.perOz)} / oz · $${formatMoney(breakdown.price)} total</p>
            ${thcNote(breakdown)}
        </article>`;
    }

    const headline = b
        ? (winner === 'tie'
            ? 'Same $/g'
            : `${winner === 'a' ? 'A' : 'B'} is the better buy`)
        : `$${formatMoney(a.perGram)} / g`;
    const sub = b
        ? (winner === 'tie'
            ? 'Price per gram matches'
            : `Lower $/g wins · A $${formatMoney(a.perGram)} · B $${formatMoney(b.perGram)}`)
        : `$${formatMoney(a.perOz)} / oz · ${formatAmount(leftGrams)} g`;

    const cards = b
        ? `${dealCard('Option A', left, a, winner === 'a')}${dealCard('Option B', right, b, winner === 'b')}`
        : dealCard('Option A', left, a, false);

    const handoffSide = winner === 'b' ? 'b' : 'a';
    const handoffDeal = handoffSide === 'b' ? right : left;
    lastHandoff = {
        lasts: handoffLastsFromDeal({ price: handoffDeal.price, amount: handoffDeal.amount, unit: handoffDeal.unit }),
    };

    showReceipt(`
        <p class="result__headline">${headline}</p>
        <p class="result__sub">${sub}</p>
        <div class="result__grid${b ? ' result__grid--deals' : ''}">${cards}</div>
        <button type="button" class="handoff" data-handoff="lasts">How long will this last?</button>`);

    return {
        mode: 'compare',
        inputs: {
            left: { price: left.price, amount: left.amount, unit: left.unit, thcPercent: leftThc.value },
            right: sideFilled(right)
                ? { price: right.price, amount: right.amount, unit: right.unit, thcPercent: rightThc.value }
                : null,
        },
        summary: b
            ? `A $${formatMoney(a.perGram)}/g vs B $${formatMoney(b.perGram)}/g`
            : `$${formatMoney(a.perGram)}/g`,
        result: a.perGram,
    };
}

function renderConvert() {
    const amount = parseNumber(els.convertAmount.value);
    if (amount === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0) {
        return { error: 'Enter a valid amount' };
    }

    const fromUnit = els.convertFrom.value || 'oz';
    const toUnit = els.convertTo.value || 'g';
    const { grams, units } = convertAll(amount, fromUnit);
    const toValue = units[toUnit];

    const rows = UNIT_ORDER.map((key) => ({
        name: UNITS[key].label,
        each: UNITS[key].short,
        count: formatAmount(units[key]),
    }));

    lastHandoff = {
        breakdown: { amount, unit: fromUnit },
    };

    showReceipt(`
        <p class="result__headline">${formatAmount(amount)} ${UNITS[fromUnit].short} = ${formatAmount(toValue)} ${UNITS[toUnit].short}</p>
        <p class="result__sub">${formatAmount(grams)} g base · 28 g ounce</p>
        <div class="card">
            <div class="card__title"><span>All units</span></div>
            <div class="ledger">${ledgerRows(rows)}</div>
        </div>
        <button type="button" class="handoff" data-handoff="breakdown">Split this amount</button>`);

    return {
        mode: 'convert',
        inputs: { amount, fromUnit, toUnit },
        summary: `${formatAmount(amount)} ${fromUnit} → ${formatAmount(toValue)} ${toUnit}`,
        result: toValue,
    };
}

function renderBreakdown() {
    return paintBreakdown(parseNumber(els.breakdownAmount.value));
}

function renderLasts() {
    const amount = parseNumber(els.lastsAmount.value);
    const paid = parseNumber(els.lastsPaid.value);
    const daily = parseNumber(els.lastsDaily.value);

    if (amount === null || paid === null || daily === null) {
        els.result.classList.add('hidden');
        return false;
    }
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(paid) || paid < 0 || !Number.isFinite(daily) || daily <= 0) {
        return { error: 'Enter amount, what you paid, and daily grams' };
    }

    const unit = els.lastsUnit.value || 'g';
    const grams = toGrams(amount, unit);
    const stats = stashStats({ grams, totalPaid: paid, dailyGrams: daily });

    lastHandoff = {
        compare: handoffCompareFromLasts({ totalPaid: paid, amount, unit }),
    };

    showReceipt(`
        <p class="result__headline">${formatAmount(stats.daysLeft, 1)} days</p>
        <p class="result__sub">${formatAmount(grams)} g at ${formatAmount(daily)} g / day</p>
        <div class="card">
            <div class="card__title"><span>What it cost</span></div>
            <div class="ledger">${ledgerRows([
                { name: `$${formatMoney(stats.totalCost)}`, each: 'paid', count: '' },
                { name: `$${formatMoney(stats.pricePerGram)}`, each: '/ g', count: '' },
                { name: `$${formatMoney(stats.costPerOz)}`, each: '/ oz', count: '' },
            ])}</div>
        </div>
        <button type="button" class="handoff" data-handoff="compare">Compare this price</button>`);

    return {
        mode: 'lasts',
        inputs: {
            amount,
            unit,
            totalPaid: paid,
            dailyGrams: daily,
        },
        summary: `${formatAmount(stats.daysLeft, 1)} days`,
        result: stats.daysLeft,
    };
}

const RENDERERS = {
    compare: renderCompare,
    convert: renderConvert,
    breakdown: renderBreakdown,
    lasts: renderLasts,
};

function render({ save = false } = {}) {
    const payload = RENDERERS[mode]();
    if (!payload) return;
    if (payload.error) {
        if (save) showInvalid(payload.error);
        else if (mode !== 'breakdown') els.result.classList.add('hidden');
        return;
    }
    if (save) {
        pushGTMEvent('calculator_used', { calculator_type: mode });
        saveToHistory(payload);
    }
}

function loadHistoryRecords() {
    try {
        return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch {
        return [];
    }
}

function saveToHistory(payload) {
    const history = loadHistoryRecords();
    history.unshift({
        ...payload,
        timestamp: new Date().toLocaleString(undefined, {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }),
    });
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 5)));
    } catch {
        showInvalid('Could not save on this device');
        return;
    }
    loadHistory();
}

function fillCompareSide(prefix, side) {
    if (!side) {
        els[`${prefix}Price`].value = '';
        els[`${prefix}Amount`].value = '';
        els[`${prefix}Thc`].value = '';
        return;
    }
    els[`${prefix}Price`].value = side.price ?? '';
    els[`${prefix}Amount`].value = side.amount ?? '';
    els[`${prefix}Unit`].value = UNITS[side.unit] ? side.unit : 'eighth';
    els[`${prefix}Thc`].value = side.thcPercent ?? '';
}

function restoreEntry(entry) {
    const mapped = migrateHistoryEntry(entry) || entry;
    const nextMode = resolveMode(mapped.mode) || 'breakdown';
    setMode(nextMode);

    const inputs = mapped.inputs || {};
    if (nextMode === 'breakdown') {
        els.breakdownAmount.value = inputs.amount ?? '';
        breakdownUnit = UNITS[inputs.unit] ? inputs.unit : 'oz';
        prerollGrams = PREROLL_SIZES.includes(Number(inputs.prerollGrams))
            ? Number(inputs.prerollGrams)
            : prerollGrams;
        preferredBag = BAG_PREFS.includes(inputs.preferredBag) ? inputs.preferredBag : preferredBag;
        setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
        els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].label;
        localStorage.setItem(BREAKDOWN_UNIT_KEY, breakdownUnit);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
        localStorage.setItem(BAG_PREF_KEY, preferredBag);
    } else if (nextMode === 'convert') {
        els.convertAmount.value = inputs.amount ?? '';
        els.convertFrom.value = inputs.fromUnit || 'oz';
        els.convertTo.value = inputs.toUnit || 'g';
    } else if (nextMode === 'compare') {
        fillCompareSide('compareA', inputs.left);
        fillCompareSide('compareB', inputs.right);
    } else if (nextMode === 'lasts') {
        els.lastsAmount.value = inputs.amount ?? '';
        els.lastsUnit.value = inputs.unit || 'g';
        els.lastsPaid.value = inputs.totalPaid ?? '';
        els.lastsDaily.value = inputs.dailyGrams ?? '';
    }

    render({ save: false });
}

function loadHistory() {
    const history = loadHistoryRecords();
    els.historyList.replaceChildren();
    els.clearHistory.hidden = history.length === 0;

    if (history.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'history__empty';
        empty.textContent = 'No saved results yet.';
        els.historyList.appendChild(empty);
        return;
    }

    history.forEach((raw) => {
        const entry = migrateHistoryEntry(raw) || raw;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'history-row';

        const amount = document.createElement('span');
        amount.className = 'history-row__amount';
        const label = entry.summary || 'Saved result';
        const modeName = MODE_LABELS[entry.mode] || entry.mode || '';
        amount.textContent = modeName ? `${modeName} · ${label}` : label;
        item.setAttribute('aria-label', `Restore ${amount.textContent}`);

        const time = document.createElement('span');
        time.className = 'history-row__time';
        time.textContent = entry.timestamp || '';

        item.append(amount, time);
        item.addEventListener('click', () => {
            pushGTMEvent('history_restore', { calculator_type: entry.mode || 'breakdown' });
            const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
            restoreEntry(entry);
        });
        els.historyList.appendChild(item);
    });
}

function applyHandoff(target) {
    const payload = lastHandoff && lastHandoff[target];
    if (!payload) return;
    setMode(target);
    if (target === 'lasts') {
        els.lastsAmount.value = payload.amount ?? '';
        els.lastsUnit.value = payload.unit || 'g';
        els.lastsPaid.value = payload.totalPaid ?? '';
        els.lastsDaily.focus();
    } else if (target === 'compare') {
        fillCompareSide('compareA', payload.left);
        fillCompareSide('compareB', payload.right);
    } else if (target === 'breakdown') {
        els.breakdownAmount.value = payload.amount ?? '';
        if (UNITS[payload.unit]) {
            breakdownUnit = payload.unit;
            setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
            els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].label;
        }
    } else if (target === 'convert') {
        els.convertAmount.value = payload.amount ?? '';
        els.convertFrom.value = payload.fromUnit || 'oz';
        els.convertTo.value = payload.toUnit || 'g';
    }
    render({ save: false });
}

function bindSegments() {
    els.breakdownUnitSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-unit]');
        if (!btn) return;
        const nextUnit = btn.dataset.unit;
        const amount = parseNumber(els.breakdownAmount.value);
        if (amount !== null && Number.isFinite(amount) && amount >= 0) {
            const grams = toGrams(amount, breakdownUnit);
            els.breakdownAmount.value = formatAmount(fromGrams(grams, nextUnit), nextUnit === 'g' ? 2 : 3);
        }
        breakdownUnit = nextUnit;
        localStorage.setItem(BREAKDOWN_UNIT_KEY, breakdownUnit);
        setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
        els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].label;
        debounceLive();
    });

    els.prerollSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-preroll]');
        if (!btn) return;
        prerollGrams = Number(btn.dataset.preroll);
        localStorage.setItem(PREROLL_KEY, String(prerollGrams));
        setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
        debounceLive();
    });

    els.bagPrefSeg.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-bag]');
        if (!btn) return;
        preferredBag = btn.dataset.bag;
        localStorage.setItem(BAG_PREF_KEY, preferredBag);
        setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
        debounceLive();
    });

    els.presets.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-oz]');
        if (!btn) return;
        applyTapeOz(Number(btn.dataset.oz));
    });

    els.convertFlip.addEventListener('click', flipConvert);
    els.result.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-handoff]');
        if (!btn) return;
        applyHandoff(btn.dataset.handoff);
    });
    els.clearHistory.addEventListener('click', () => {
        localStorage.removeItem(HISTORY_KEY);
        loadHistory();
        pushGTMEvent('history_cleared', { calculator_type: mode });
    });
}

function flipConvert() {
    const fromUnit = els.convertFrom.value || 'oz';
    const toUnit = els.convertTo.value || 'g';
    els.convertFrom.value = toUnit;
    els.convertTo.value = fromUnit;
    debounceLive();
}

function bindModeTabs() {
    els.modeTabs.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-mode]');
        if (!tab) return;
        setMode(tab.dataset.mode);
    });

    els.modeTabs.addEventListener('keydown', (event) => {
        const tabs = [...els.modeTabs.querySelectorAll('[role="tab"]')];
        const index = tabs.findIndex((tab) => tab.dataset.mode === mode);
        if (index < 0) return;
        let next = index;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault();
        tabs[next].focus();
        setMode(tabs[next].dataset.mode);
    });
}

function scrollToAbout() {
    const about = document.getElementById('about');
    if (!about) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    about.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
}

function applyHash() {
    const hash = location.hash.replace('#', '').toLowerCase();
    const resolved = resolveMode(hash);
    if (resolved) {
        setMode(resolved, { updateHash: false });
        return;
    }
    if (hash === 'about') scrollToAbout();
}

function cacheEls() {
    els.paperToggle = $('paperToggle');
    els.lookToggle = $('lookToggle');
    els.lookLabel = $('lookLabel');
    els.lookList = $('lookList');
    els.fx = $('fx');
    els.tetrisPad = $('tetrisPad');
    els.tetrisPlay = $('tetrisPlay');
    els.tetrisStick = $('tetrisStick');
    els.modeTabs = $('modeTabs');
    els.breakdownAmount = $('breakdownAmount');
    els.breakdownUnitLabel = $('breakdownUnitLabel');
    els.breakdownUnitSeg = $('breakdownUnitSeg');
    els.bagPrefSeg = $('bagPrefSeg');
    els.prerollSeg = $('prerollSeg');
    els.verdict = $('verdict');
    els.gramsLine = $('gramsLine');
    els.tape = $('tape');
    els.combos = $('combos');
    els.yields = $('yields');
    els.breakdownNote = $('breakdownNote');
    els.presets = $('presets');
    els.convertAmount = $('convertAmount');
    els.convertFrom = $('convertFrom');
    els.convertTo = $('convertTo');
    els.convertFlip = $('convertFlip');
    els.compareAPrice = $('compareAPrice');
    els.compareAAmount = $('compareAAmount');
    els.compareAUnit = $('compareAUnit');
    els.compareAThc = $('compareAThc');
    els.compareBPrice = $('compareBPrice');
    els.compareBAmount = $('compareBAmount');
    els.compareBUnit = $('compareBUnit');
    els.compareBThc = $('compareBThc');
    els.lastsAmount = $('lastsAmount');
    els.lastsUnit = $('lastsUnit');
    els.lastsPaid = $('lastsPaid');
    els.lastsDaily = $('lastsDaily');
    els.calcForm = $('calcForm');
    els.result = $('result');
    els.resultContent = els.result.querySelector('.result__content');
    els.historyList = $('historyList');
    els.clearHistory = $('clearHistory');
}

function fillUnitSelects() {
    const options = UNIT_ORDER.map((key) =>
        `<option value="${key}">${UNITS[key].label}</option>`).join('');
    ['convertFrom', 'convertTo', 'compareAUnit', 'compareBUnit', 'lastsUnit'].forEach((id) => {
        els[id].innerHTML = options;
    });
    els.convertFrom.value = 'oz';
    els.convertTo.value = 'g';
    els.compareAUnit.value = 'eighth';
    els.compareBUnit.value = 'quarter';
    els.lastsUnit.value = 'g';
}

function bindLiveInputs() {
    const liveIds = [
        'breakdownAmount',
        'convertAmount',
        'convertFrom',
        'convertTo',
        'compareAPrice',
        'compareAAmount',
        'compareAUnit',
        'compareAThc',
        'compareBPrice',
        'compareBAmount',
        'compareBUnit',
        'compareBThc',
        'lastsAmount',
        'lastsUnit',
        'lastsPaid',
        'lastsDaily',
    ];
    liveIds.forEach((id) => {
        const node = $(id);
        node.addEventListener('input', debounceLive);
        node.addEventListener('change', debounceLive);
    });
}

function isHttp() {
    return location.protocol === 'http:' || location.protocol === 'https:';
}

function registerPwa() {
    if (!isHttp() || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').catch(function () {});
}

document.addEventListener('DOMContentLoaded', () => {
    cacheEls();
    fillUnitSelects();

    const savedUnit = localStorage.getItem(BREAKDOWN_UNIT_KEY);
    if (UNITS[savedUnit]) breakdownUnit = savedUnit;
    const savedPreroll = Number(localStorage.getItem(PREROLL_KEY));
    if (PREROLL_SIZES.includes(savedPreroll)) prerollGrams = savedPreroll;
    const savedBag = localStorage.getItem(BAG_PREF_KEY);
    if (BAG_PREFS.includes(savedBag)) preferredBag = savedBag;

    setSegment(els.breakdownUnitSeg, 'data-unit', breakdownUnit);
    setSegment(els.prerollSeg, 'data-preroll', prerollGrams);
    setSegment(els.bagPrefSeg, 'data-bag', preferredBag);
    els.breakdownUnitLabel.textContent = UNITS[breakdownUnit].label;

    initTheme();
    initFx();
    bindModeTabs();
    bindSegments();
    bindTape();
    bindLiveInputs();
    loadHistory();
    const hash = location.hash.replace('#', '').toLowerCase();
    if (hash === 'about') {
        setMode('breakdown', { updateHash: false });
        scrollToAbout();
    } else {
        setMode(resolveMode(hash) || 'breakdown');
    }

    els.calcForm.addEventListener('submit', (event) => {
        event.preventDefault();
        render({ save: true });
    });

    window.addEventListener('hashchange', () => {
        applyHash();
    });

    registerPwa();
});
