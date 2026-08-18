(function () {
    const LOOKS = ['plain', 'tetris', 'matrix'];
    const LOOK_LABELS = { plain: 'Default', tetris: 'Tetris', matrix: 'Matrix' };
    const LOOK_COLORS = {
        plain: { day: '#ffffff', night: '#111827' },
        tetris: { day: '#7a9a2e', night: '#0a0a12' },
        matrix: { day: '#010301', night: '#010301' },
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

    const els = {};
    let fxRaf = 0;
    let fxMode = 'off';
    let fxDrops = [];
    let fxW = 0;
    let fxH = 0;
    let fxLast = 0;
    let tetris = null;
    let tetHold = { action: null, delay: 0, repeat: 0 };

    function reduceMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function currentLook() {
        return LOOKS.find((look) => look !== 'plain' && document.documentElement.classList.contains(`look-${look}`)) || 'plain';
    }

    function readStoredLook() {
        const look = localStorage.getItem('look');
        if (look === 'tetris' || look === 'matrix' || look === 'plain') return look;
        return 'plain';
    }

    function setThemeColor() {
        const meta = document.querySelector('meta[name="theme-color"]');
        const colors = LOOK_COLORS[currentLook()] || LOOK_COLORS.plain;
        const paper = document.documentElement.classList.contains('dark') ? 'night' : 'day';
        if (meta) meta.setAttribute('content', colors[paper]);
    }

    function applyLook(look) {
        const next = LOOKS.includes(look) ? look : 'plain';
        LOOKS.forEach((name) => {
            if (name === 'plain') return;
            document.documentElement.classList.toggle(`look-${name}`, name === next);
        });
        if (els.lookLabel) els.lookLabel.textContent = LOOK_LABELS[next];
        if (els.lookList) {
            els.lookList.querySelectorAll('[data-look]').forEach((btn) => {
                btn.setAttribute('aria-selected', String(btn.dataset.look === next));
            });
        }
        localStorage.setItem('look', next);
        setThemeColor();
        syncFx();
    }

    function setLookMenuOpen(open) {
        if (!els.lookToggle) return;
        els.lookToggle.setAttribute('aria-expanded', String(open));
        els.lookList.hidden = !open;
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
        const cell = 32;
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

    function livePiece() {
        if (!tetris) return null;
        if (tetris.controlled && tetris.pieces.includes(tetris.controlled)) return tetris.controlled;
        return tetris.pieces[tetris.pieces.length - 1] || null;
    }

    function dropInterval(piece) {
        if (piece.fast) return 36;
        if (!tetrisPadOpen()) return tetris.dropMs;
        return 560;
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
                const color = piece === live && tetrisPadOpen() ? '#ffffff' : piece.color;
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
        ctx.font = `${size}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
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

    function bindLookMenu() {
        applyLook(readStoredLook());
        els.lookToggle.addEventListener('click', (event) => {
            event.stopPropagation();
            setLookMenuOpen(els.lookList.hidden);
        });
        els.lookList.addEventListener('click', (event) => {
            const btn = event.target.closest('[data-look]');
            if (!btn) return;
            applyLook(btn.dataset.look);
            setLookMenuOpen(false);
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({
                event: 'look_change',
                look: currentLook(),
                theme_mode: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
            });
        });
        document.addEventListener('click', () => setLookMenuOpen(false));
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') setLookMenuOpen(false);
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        els.fx = document.getElementById('fx');
        els.lookToggle = document.getElementById('lookToggle');
        els.lookLabel = document.getElementById('lookLabel');
        els.lookList = document.getElementById('lookList');
        els.tetrisPad = document.getElementById('tetrisPad');
        els.tetrisPlay = document.getElementById('tetrisPlay');
        els.tetrisStick = document.getElementById('tetrisStick');
        if (!els.fx || !els.lookToggle) return;
        bindLookMenu();
        bindTetrisPad();
        window.addEventListener('resize', () => {
            if (fxMode === 'off') return;
            syncFx();
        });
        new MutationObserver(() => setThemeColor()).observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
        });
        syncFx();
    });
}());
