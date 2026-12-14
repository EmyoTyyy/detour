#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Super Tic-Tac-Toe — Pygame (Horloge + IA Tryhard, sans barres de progression)
- Menu (1P / 2P / Import .utt / Difficulté / Horloge / Temps / Bonus)
- Horloge optionnelle (temps total + incrément Fischer)
- IA :
    Facile    -> aléatoire (délai 0.5–1.5 s)
    Moyen     -> heuristique (délai 0.5–1.5 s)
    Difficile -> Alpha-Beta itératif **en thread**, sans délai (UI et horloges restent fluides)
- Indication discrète : “IA réfléchit…” centré entre les deux pendules (aucune barre ni profondeur).

Clavier : Clic pour jouer • U: annuler • T: exporter • R: menu • Q/Esc: quitter
"""

import pygame
import sys
import json
import os
import time
import random
import threading
from datetime import datetime
from collections import namedtuple, defaultdict
from random import shuffle, choice

# --------------------------- Config visuelle ---------------------------
W, H = 900, 980
BOARD_SIZE = 840
MARGIN = (W - BOARD_SIZE) // 2
TOP_UI = 130

BG = (250, 250, 250)
GRID = (40, 40, 40)
THICK = (20, 20, 20)
BLUE = (35, 105, 235)
RED = (230, 60, 60)
YELLOW = (240, 180, 40)
GREY = (120, 120, 120)
LBL = (60, 60, 60)
DARK = (30, 30, 30)

FPS = 60

BTN_BG = (245, 245, 245)
BTN_BG_HOVER = (230, 230, 230)
BTN_BORDER = (180, 180, 180)

# IA timing
AI_DELAY_MIN = 0.5
AI_DELAY_MAX = 1.5
HARD_TIME_LIMIT = 15.0   # secondes budget IA Difficile

# Horloge (valeurs par défaut)
CLOCK_ENABLED_DEFAULT = False
BASE_MINUTES_DEFAULT = 5
INCR_SECONDS_DEFAULT = 2

# --------------------------- Modèle du jeu -----------------------------
WIN_LINES = [
    [(0,0),(0,1),(0,2)],
    [(1,0),(1,1),(1,2)],
    [(2,0),(2,1),(2,2)],
    [(0,0),(1,0),(2,0)],
    [(0,1),(1,1),(2,1)],
    [(0,2),(1,2),(2,2)],
    [(0,0),(1,1),(2,2)],
    [(0,2),(1,1),(2,0)],
]

class SmallBoard:
    def __init__(self):
        self.cells = [[None]*3 for _ in range(3)]  # None, 'B', 'R'
        self.owner = None
        self.full = False

    def place(self, r, c, player):
        if self.cells[r][c] is not None:
            return False
        self.cells[r][c] = player
        self._refresh_status()
        return True

    def _refresh_status(self):
        if self.owner is None:
            for line in WIN_LINES:
                vals = [self.cells[r][c] for (r,c) in line]
                if vals[0] is not None and vals.count(vals[0]) == 3:
                    self.owner = vals[0]
                    break
        self.full = all(self.cells[r][c] is not None for r in range(3) for c in range(3))

    def has_empty(self):
        return any(self.cells[r][c] is None for r in range(3) for c in range(3))

class UltimateBoard:
    def __init__(self):
        self.boards = [[SmallBoard() for _ in range(3)] for _ in range(3)]
        self.winner = None

    def place(self, br, bc, sr, sc, player):
        return self.boards[br][bc].place(sr, sc, player)

    def target_has_space(self, br, bc):
        return self.boards[br][bc].has_empty()

    def compute_winner(self):
        meta = [[self.boards[r][c].owner for c in range(3)] for r in range(3)]
        for line in WIN_LINES:
            vals = [meta[r][c] for (r,c) in line]
            if vals[0] is not None and vals.count(vals[0]) == 3:
                self.winner = vals[0]
                return self.winner
        return None

    def is_full(self):
        return all(self.boards[r][c].full for r in range(3) for c in range(3))

# --------------------------- Utilitaires UI ----------------------------
def draw_x(surface, color, rect, thickness=7):
    x, y, w, h = rect
    pygame.draw.line(surface, color, (x+4, y+4), (x+w-4, y+h-4), thickness)
    pygame.draw.line(surface, color, (x+w-4, y+4), (x+4, y+h-4), thickness)

def button(surface, rect, text, font, mouse_pos):
    x, y, w, h = rect
    hovered = (x <= mouse_pos[0] <= x+w and y <= mouse_pos[1] <= y+h)
    pygame.draw.rect(surface, BTN_BG_HOVER if hovered else BTN_BG, rect, border_radius=10)
    pygame.draw.rect(surface, BTN_BORDER, rect, 2, border_radius=10)
    label = font.render(text, True, DARK)
    surface.blit(label, (x + (w - label.get_width())//2, y + (h - label.get_height())//2))
    return hovered

def fmt_time(seconds):
    seconds = max(0, int(seconds))
    m = seconds // 60
    s = seconds % 60
    return f"{m}:{s:02d}"

# --------------------------- Jeu + IA ---------------------------------
Move = namedtuple("Move", "br bc sr sc player")

class Game:
    def __init__(self):
        self.board = UltimateBoard()
        self.current = 'B'
        self.next_target = None
        self.history = []

    def reset(self):
        self.__init__()

    def legal(self, br, bc, sr, sc):
        if self.next_target is not None:
            tr, tc = self.next_target
            if (br, bc) != (tr, tc):
                if self.board.target_has_space(tr, tc):
                    return False, f"Tu dois jouer dans {tr+1},{tc+1}."
        if self.board.boards[br][bc].cells[sr][sc] is not None:
            return False, "Case déjà prise."
        return True, ""

    def apply(self, br, bc, sr, sc):
        ok = self.board.place(br, bc, sr, sc, self.current)
        if not ok:
            return False
        self.history.append(Move(br, bc, sr, sc, self.current))
        self.board.compute_winner()
        self.next_target = (sr, sc)
        if not self.board.target_has_space(sr, sc):
            self.next_target = None
        prev = self.current
        self.current = 'R' if self.current == 'B' else 'B'
        return True, prev  # return who just played (for increment)

    def undo(self):
        if not self.history:
            return
        self.history.pop()
        self.board = UltimateBoard()
        self.current = 'B'
        self.next_target = None
        for mv in self.history:
            self.board.place(mv.br, mv.bc, mv.sr, mv.sc, mv.player)
            self.board.compute_winner()
            self.next_target = (mv.sr, mv.sc)
            if not self.board.target_has_space(mv.sr, mv.sc):
                self.next_target = None
            self.current = 'R' if mv.player == 'B' else 'B'

    def export_moves(self, path=None):
        data = {"moves":[{"br":m.br,"bc":m.bc,"sr":m.sr,"sc":m.sc,"player":m.player} for m in self.history]}
        if path is None:
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            path = f"moves_{ts}.utt"
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return path

    def import_moves(self, path):
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        self.reset()
        for mv in data.get("moves", []):
            br, bc, sr, sc, pl = mv["br"], mv["bc"], mv["sr"], mv["sc"], mv["player"]
            self.current = pl
            self.apply(br, bc, sr, sc)

# ---------- IA Easy/Medium ----------
def enumerate_legal_moves(g: Game):
    moves = []
    if g.next_target is None:
        for br in range(3):
            for bc in range(3):
                sb = g.board.boards[br][bc]
                if sb.has_empty():
                    for sr in range(3):
                        for sc in range(3):
                            if sb.cells[sr][sc] is None:
                                moves.append((br,bc,sr,sc))
    else:
        tr, tc = g.next_target
        sb = g.board.boards[tr][tc]
        if sb.has_empty():
            for sr in range(3):
                for sc in range(3):
                    if sb.cells[sr][sc] is None:
                        moves.append((tr,tc,sr,sc))
        else:
            for br in range(3):
                for bc in range(3):
                    sb = g.board.boards[br][bc]
                    if sb.has_empty():
                        for sr in range(3):
                            for sc in range(3):
                                if sb.cells[sr][sc] is None:
                                    moves.append((br,bc,sr,sc))
    return moves

def smallboard_winning_move(sb: SmallBoard, player):
    for r in range(3):
        for c in range(3):
            if sb.cells[r][c] is None:
                sb.cells[r][c] = player
                won = False
                for line in WIN_LINES:
                    vals = [sb.cells[rr][cc] for (rr,cc) in line]
                    if vals[0] is not None and vals.count(vals[0]) == 3:
                        won = True
                        break
                sb.cells[r][c] = None
                if won: return (r,c)
    return None

def ai_choose_move_easy(g: Game):
    legal_moves = enumerate_legal_moves(g)
    shuffle(legal_moves)
    return legal_moves[0] if legal_moves else None

def ai_choose_move_medium(g: Game, ai_player='R'):
    legal_moves = enumerate_legal_moves(g)
    if not legal_moves: return None
    opp = 'B' if ai_player == 'R' else 'R'
    for (br,bc,sr,sc) in legal_moves:
        sb = g.board.boards[br][bc]
        if smallboard_winning_move(sb, ai_player) == (sr,sc):
            return (br,bc,sr,sc)
    for (br,bc,sr,sc) in legal_moves:
        sb = g.board.boards[br][bc]
        if smallboard_winning_move(sb, opp) == (sr,sc):
            return (br,bc,sr,sc)
    send_full = [(br,bc,sr,sc) for (br,bc,sr,sc) in legal_moves if not g.board.target_has_space(sr, sc)]
    if send_full:
        shuffle(send_full)
        return send_full[0]
    safe = []
    for (br,bc,sr,sc) in legal_moves:
        target = (sr, sc)
        sb = g.board.boards[target[0]][target[1]]
        if not sb.has_empty():
            safe.append((br,bc,sr,sc))
        else:
            if smallboard_winning_move(sb, opp) is None:
                safe.append((br,bc,sr,sc))
    if safe:
        shuffle(safe)
        return safe[0]
    shuffle(legal_moves)
    return legal_moves[0]

# ---------- IA Difficile Tryhard (Alpha-Beta + TT + heuristics) ----------
INF = 10**9

Z_KEYS = []
def init_zobrist():
    global Z_KEYS
    rng = random.Random(1337)
    cell_keys = [[[ [rng.getrandbits(64) for _ in range(2)] for _ in range(3)] for _ in range(3)] for _ in range(9)]
    owner_keys = [[rng.getrandbits(64) for _ in range(2)] for _ in range(9)]
    next_keys = [rng.getrandbits(64) for _ in range(10)]
    current_keys = [rng.getrandbits(64) for _ in range(2)]
    Z_KEYS = [cell_keys, owner_keys, next_keys, current_keys]

def zobrist_hash(g: Game):
    if not Z_KEYS:
        init_zobrist()
    cell_keys, owner_keys, next_keys, current_keys = Z_KEYS
    h = 0
    idx = 0
    for br in range(3):
        for bc in range(3):
            sb = g.board.boards[br][bc]
            for r in range(3):
                for c in range(3):
                    v = sb.cells[r][c]
                    if v is not None:
                        pidx = 0 if v=='B' else 1
                        h ^= cell_keys[idx][r][c][pidx]
            if sb.owner is not None:
                pidx = 0 if sb.owner=='B' else 1
                h ^= owner_keys[idx][pidx]
            idx += 1
    if g.next_target is None:
        h ^= next_keys[9]
    else:
        sbid = g.next_target[0]*3 + g.next_target[1]
        h ^= next_keys[sbid]
    h ^= current_keys[0 if g.current=='B' else 1]
    return h

def eval_meta_line(vals, me, opp):
    b = vals.count('B'); r = vals.count('R')
    if b == 3: return +20000 if me=='B' else -20000
    if r == 3: return +20000 if me=='R' else -20000
    score = 0
    if b == 2 and r == 0: score += 400 if me=='B' else -400
    if r == 2 and b == 0: score += 400 if me=='R' else -400
    if b == 1 and r == 0: score += 60 if me=='B' else -60
    if r == 1 and b == 0: score += 60 if me=='R' else -60
    return score

def eval_small_board(sb: SmallBoard, me, opp):
    if sb.owner == me: return 80
    if sb.owner == opp: return -80
    score = 0
    for line in WIN_LINES:
        cells = [sb.cells[r][c] for (r,c) in line]
        m = cells.count(me); o = cells.count(opp)
        if m > 0 and o == 0: score += (2 if m==1 else 6)
        elif o > 0 and m == 0: score -= (2 if o==1 else 6)
    if sb.cells[1][1] == me: score += 2
    if sb.cells[1][1] == opp: score -= 2
    for (r,c) in [(0,0),(0,2),(2,0),(2,2)]:
        if sb.cells[r][c] == me: score += 1
        if sb.cells[r][c] == opp: score -= 1
    return score

def evaluate(g: Game, me='R'):
    opp = 'B' if me=='R' else 'R'
    if g.board.winner == me: return +INF//2
    if g.board.winner == opp: return -INF//2
    meta = [[g.board.boards[r][c].owner for c in range(3)] for r in range(3)]
    score = 0
    for line in WIN_LINES:
        vals = [meta[r][c] for (r,c) in line]
        score += eval_meta_line(vals, me, opp)
    for br in range(3):
        for bc in range(3):
            score += 2.5 * eval_small_board(g.board.boards[br][bc], me, opp)
    if g.next_target is not None:
        tr, tc = g.next_target
        if not g.board.target_has_space(tr, tc):
            score += 10 if g.current == opp else -10
    return score

def enumerate_legal_moves_ordered(g: Game, me='R', killers=None, hist=None, ply=0):
    opp = 'B' if me=='R' else 'R'
    moves = enumerate_legal_moves(g)
    scored = []
    for (br,bc,sr,sc) in moves:
        sb = g.board.boards[br][bc]
        s = 0
        if killers and (br,bc,sr,sc) in killers.get(ply, set()): s += 1200
        if hist: s += hist[(br,bc,sr,sc)]
        if smallboard_winning_move(sb, me) == (sr,sc): s += 1000
        if smallboard_winning_move(sb, opp) == (sr,sc): s += 800
        if (br,bc) == (1,1): s += 40
        if (br,bc) in ((0,0),(0,2),(2,0),(2,2)): s += 20
        if (sr,sc) == (1,1): s += 30
        if (sr,sc) in ((0,0),(0,2),(2,0),(2,2)): s += 15
        if not g.board.target_has_space(sr, sc): s += 60
        scored.append((s,(br,bc,sr,sc)))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [mv for _, mv in scored]

TT_EXACT, TT_LOWER, TT_UPPER = 0, 1, 2

def clone_game(g: Game) -> Game:
    ng = Game()
    ng.current = g.current
    ng.next_target = None if g.next_target is None else (g.next_target[0], g.next_target[1])
    for br in range(3):
        for bc in range(3):
            nsb = ng.board.boards[br][bc]
            sb = g.board.boards[br][bc]
            for r in range(3):
                for c in range(3):
                    nsb.cells[r][c] = sb.cells[r][c]
            nsb.owner = sb.owner
            nsb.full = sb.full
    ng.board.winner = g.board.winner
    return ng

def alphabeta(g: Game, depth, alpha, beta, maximizing, me, start_time, time_limit, tt, killers, hist, ply):
    if time.time() - start_time >= time_limit:
        raise TimeoutError
    if g.board.winner is not None or g.board.is_full() or depth == 0:
        return evaluate(g, me), None

    key = (zobrist_hash(g), depth)
    entry = tt.get(key)
    if entry:
        etype, val, best = entry
        if etype == TT_EXACT:
            return val, best
        elif etype == TT_LOWER:
            alpha = max(alpha, val)
        elif etype == TT_UPPER:
            beta = min(beta, val)
        if alpha >= beta:
            return val, best

    legal = enumerate_legal_moves_ordered(g, me, killers, hist, ply)
    if not legal:
        return evaluate(g, me), None

    best_move = None
    orig_alpha, orig_beta = alpha, beta

    if maximizing:
        value = -INF
        for mv in legal:
            cg = clone_game(g)
            cg.apply(*mv)
            v, _ = alphabeta(cg, depth-1, alpha, beta, False, me, start_time, time_limit, tt, killers, hist, ply+1)
            if v > value:
                value, best_move = v, mv
            alpha = max(alpha, value)
            if alpha >= beta:
                killers.setdefault(ply, set()).add(mv)
                hist[mv] += depth*depth
                break
    else:
        value = INF
        for mv in legal:
            cg = clone_game(g)
            cg.apply(*mv)
            v, _ = alphabeta(cg, depth-1, alpha, beta, True, me, start_time, time_limit, tt, killers, hist, ply+1)
            if v < value:
                value, best_move = v, mv
            beta = min(beta, value)
            if alpha >= beta:
                killers.setdefault(ply, set()).add(mv)
                hist[mv] += depth*depth
                break

    etype = TT_EXACT
    if value <= orig_alpha: etype = TT_UPPER
    elif value >= orig_beta: etype = TT_LOWER
    tt[key] = (etype, value, best_move)
    return value, best_move

def aspirated_search(g: Game, depth, guess, window, me, start_time, time_limit, tt, killers, hist):
    alpha = guess - window
    beta = guess + window
    while True:
        try:
            maximizing = (g.current == me)
            val, mv = alphabeta(g, depth, alpha, beta, maximizing, me, start_time, time_limit, tt, killers, hist, 0)
            if val <= alpha:
                alpha -= window * 2
            elif val >= beta:
                beta += window * 2
            else:
                return val, mv
        except TimeoutError:
            raise

def ai_choose_move_hard(g: Game, ai_player='R', time_limit=HARD_TIME_LIMIT):
    start = time.time()
    best = None
    guess = 0
    tt = {}
    killers = {}
    hist = defaultdict(int)
    depth = 2
    window = 200
    while True:
        try:
            val, mv = aspirated_search(g, depth, guess, window, ai_player, start, time_limit, tt, killers, hist)
            if mv is not None:
                best = mv
                guess = val
            depth += 1
        except TimeoutError:
            break
        if time.time() - start >= time_limit:
            break
    if best is None:
        legal = enumerate_legal_moves(g)
        best = choice(legal) if legal else None
    return best

def ai_choose_move(g: Game, difficulty, ai_player='R'):
    if difficulty == "Facile":
        return ai_choose_move_easy(g)
    elif difficulty == "Moyen":
        return ai_choose_move_medium(g, ai_player=ai_player)
    else:
        return ai_choose_move_hard(g, ai_player=ai_player, time_limit=HARD_TIME_LIMIT)

# --------------------------- États UI + Horloge ------------------------
STATE_MENU = 0
STATE_PLAY = 1

MODE_2P = 0
MODE_1P = 1

def main():
    pygame.init()
    win = pygame.display.set_mode((W, H))
    pygame.display.set_caption("Super Tic-Tac-Toe — IA + Horloge (threaded AI, sans barres)")
    clock = pygame.time.Clock()

    font = pygame.font.SysFont("Segoe UI", 22)
    big = pygame.font.SysFont("Segoe UI", 30, bold=True)
    title_font = pygame.font.SysFont("Segoe UI", 36, bold=True)

    g = Game()
    state = STATE_MENU
    mode = MODE_2P
    human_plays = 'B'         # 1P: humain = Bleu, IA = Rouge
    difficulty = "Difficile"  # par défaut
    message = ""

    # Horloge paramètres (menu)
    clock_enabled = CLOCK_ENABLED_DEFAULT
    base_minutes = BASE_MINUTES_DEFAULT
    incr_seconds = INCR_SECONDS_DEFAULT

    # Horloge runtime
    time_left = {'B': base_minutes*60, 'R': base_minutes*60}
    last_clock_tick = time.time()

    # IA scheduling
    ai_pending = False          # for Easy/Medium (delay)
    ai_ready_time = 0.0
    ai_thread = None            # for Hard threaded compute
    ai_move_result = None
    ai_gen = 0                  # generation id to discard stale results
    ai_thinking = False

    cell_size_big = BOARD_SIZE // 3
    cell_size_small = cell_size_big // 3

    def init_clock_runtime():
        nonlocal time_left, last_clock_tick
        time_left = {'B': base_minutes*60, 'R': base_minutes*60}
        last_clock_tick = time.time()

    def on_move_applied(prev_player):
        nonlocal time_left
        if clock_enabled and prev_player in time_left:
            time_left[prev_player] += incr_seconds

    def tick_clock():
        nonlocal last_clock_tick
        if not clock_enabled:
            last_clock_tick = time.time()
            return
        if g.board.winner is not None or g.board.is_full() or state != STATE_PLAY:
            last_clock_tick = time.time()
            return
        now = time.time()
        dt = now - last_clock_tick
        last_clock_tick = now
        side = g.current
        time_left[side] -= dt
        if time_left[side] <= 0:
            g.board.winner = 'B' if side == 'R' else 'R'

    def screen_to_indices(px, py):
        if not (MARGIN <= px <= MARGIN+BOARD_SIZE and TOP_UI <= py <= TOP_UI+BOARD_SIZE):
            return None
        relx = px - MARGIN
        rely = py - TOP_UI
        bc = relx // cell_size_big
        br = rely // cell_size_big
        if bc < 0 or bc > 2 or br < 0 or br > 2:
            return None
        sx = relx - bc * cell_size_big
        sy = rely - br * cell_size_big
        sc = sx // cell_size_small
        sr = sy // cell_size_small
        return int(br), int(bc), int(sr), int(sc)

    def restart_to_menu():
        nonlocal state, message, ai_pending, ai_thread, ai_move_result, ai_gen, ai_thinking
        g.reset()
        state = STATE_MENU
        message = ""
        ai_pending = False
        ai_move_result = None
        ai_thinking = False
        ai_gen += 1  # invalidate any running AI result

    def start_hard_ai_thread(local_gen):
        nonlocal ai_thread, ai_thinking
        g_snapshot = clone_game(g)  # clone to avoid race
        ai_thinking = True
        ai_thread = threading.Thread(target=_thread_ai_compute, args=(g_snapshot, local_gen), daemon=True)
        ai_thread.start()

    def _thread_ai_compute(g_snapshot, local_gen):
        nonlocal ai_move_result, ai_gen, ai_thinking
        mv = ai_choose_move_hard(g_snapshot, ai_player='R', time_limit=HARD_TIME_LIMIT)
        if local_gen == ai_gen:
            ai_move_result = mv
        ai_thinking = False

    while True:
        dt_ms = clock.tick(FPS)
        tick_clock()

        mouse = pygame.mouse.get_pos()
        now = time.time()

        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                pygame.quit()
                sys.exit(0)
            elif event.type == pygame.KEYDOWN:
                if event.key in (pygame.K_ESCAPE, pygame.K_q):
                    if state == STATE_MENU:
                        pygame.quit()
                        sys.exit(0)
                    else:
                        restart_to_menu()
                elif event.key == pygame.K_r:
                    if state == STATE_MENU:
                        message = ""
                    else:
                        restart_to_menu()
                        init_clock_runtime()
                elif event.key == pygame.K_u and state == STATE_PLAY:
                    g.undo()
                    message = "Coup annulé."
                    ai_pending = False
                    ai_move_result = None
                    ai_thinking = False
                    ai_gen += 1  # invalidate AI result
                    init_clock_runtime()
                elif event.key == pygame.K_t and state == STATE_PLAY:
                    try:
                        path = g.export_moves()
                        message = f"Partie exportée : {path}"
                    except Exception as e:
                        message = f"Erreur export : {e}"

            elif event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
                if state == STATE_MENU:
                    by = 220
                    row_h = 64
                    b1 = pygame.Rect(MARGIN, by, BOARD_SIZE, row_h)           # 1 Joueur
                    b2 = pygame.Rect(MARGIN, by+row_h+10, BOARD_SIZE, row_h)  # 2 Joueurs
                    b3 = pygame.Rect(MARGIN, by+2*(row_h+10), BOARD_SIZE, row_h)  # Import
                    b4 = pygame.Rect(MARGIN, by+3*(row_h+10), BOARD_SIZE, row_h)  # Difficulté
                    b5 = pygame.Rect(MARGIN, by+4*(row_h+10), BOARD_SIZE, row_h)  # Horloge ON/OFF
                    b6 = pygame.Rect(MARGIN, by+5*(row_h+10), BOARD_SIZE, row_h)  # Temps total
                    b7 = pygame.Rect(MARGIN, by+6*(row_h+10), BOARD_SIZE, row_h)  # Bonus

                    if b1.collidepoint(event.pos):
                        g.reset()
                        state = STATE_PLAY
                        mode = MODE_1P
                        message = ""
                        ai_pending = False
                        ai_move_result = None
                        ai_thinking = False
                        ai_gen += 1
                        init_clock_runtime()
                    elif b2.collidepoint(event.pos):
                        g.reset()
                        state = STATE_PLAY
                        mode = MODE_2P
                        message = ""
                        ai_pending = False
                        ai_move_result = None
                        ai_thinking = False
                        ai_gen += 1
                        init_clock_runtime()
                    elif b3.collidepoint(event.pos):
                        try:
                            print("Chemin du fichier .utt à importer : ", end="")
                            sys.stdout.flush()
                            path = input().strip().strip('"')
                            if not os.path.exists(path):
                                message = "Fichier introuvable."
                            else:
                                g.reset()
                                g.import_moves(path)
                                state = STATE_PLAY
                                mode = MODE_2P
                                message = ""
                                ai_pending = False
                                ai_move_result = None
                                ai_thinking = False
                                ai_gen += 1
                                init_clock_runtime()
                        except Exception as e:
                            message = f"Échec import : {e}"
                    elif b4.collidepoint(event.pos):
                        if difficulty == "Facile":
                            difficulty = "Moyen"
                        elif difficulty == "Moyen":
                            difficulty = "Difficile"
                        else:
                            difficulty = "Facile"
                    elif b5.collidepoint(event.pos):
                        clock_enabled = not clock_enabled
                        init_clock_runtime()
                    elif b6.collidepoint(event.pos):
                        options = [3,5,10,15,30]
                        i = options.index(base_minutes) if base_minutes in options else 1
                        base_minutes = options[(i+1)%len(options)]
                        init_clock_runtime()
                    elif b7.collidepoint(event.pos):
                        options = [0,2,5,10]
                        i = options.index(incr_seconds) if incr_seconds in options else 1
                        incr_seconds = options[(i+1)%len(options)]
                        init_clock_runtime()

                elif state == STATE_PLAY:
                    if g.board.winner is None and not g.board.is_full():
                        idx = screen_to_indices(*event.pos)
                        if idx is not None:
                            br, bc, sr, sc = idx
                            if mode == MODE_1P and g.current != human_plays:
                                message = "Patiente, c'est au tour de l'IA."
                            else:
                                legal, msg = g.legal(br, bc, sr, sc)
                                if legal:
                                    ok, prev = g.apply(br, bc, sr, sc)
                                    on_move_applied(prev)
                                    ai_move_result = None
                                    ai_thinking = False
                                    ai_gen += 1  # new node
                                    if mode == MODE_1P and g.current != human_plays and g.board.winner is None and not g.board.is_full():
                                        if difficulty == "Difficile":
                                            start_hard_ai_thread(ai_gen)  # no delay
                                        else:
                                            ai_pending = True
                                            ai_ready_time = now + (AI_DELAY_MIN + (AI_DELAY_MAX-AI_DELAY_MIN)*random.random())
                                else:
                                    message = msg

        # --- IA (1P) management ---
        if state == STATE_PLAY and mode == MODE_1P and g.board.winner is None and not g.board.is_full():
            if g.current != human_plays:
                if difficulty == "Difficile":
                    if (ai_thread is None or not ai_thread.is_alive()) and ai_move_result is None and not ai_thinking:
                        start_hard_ai_thread(ai_gen)
                    if ai_move_result is not None:
                        mv = ai_move_result
                        ai_move_result = None
                        ok, prev = g.apply(*mv)
                        on_move_applied(prev)
                        ai_gen += 1  # new node
                        ai_thinking = False
                else:
                    if not ai_pending:
                        ai_pending = True
                        ai_ready_time = now + (AI_DELAY_MIN + (AI_DELAY_MAX-AI_DELAY_MIN)*random.random())
                    if ai_pending and now >= ai_ready_time:
                        mv = ai_choose_move(g, difficulty, ai_player='R')
                        if mv:
                            ok, prev = g.apply(*mv)
                            on_move_applied(prev)
                        ai_pending = False

        # ----------- Rendu -----------
        win.fill(BG)

        if state == STATE_MENU:
            title = title_font.render("Super Tic-Tac-Toe — Menu principal", True, DARK)
            win.blit(title, (MARGIN + (BOARD_SIZE - title.get_width())//2, 90))

            info = font.render("Choisis un mode. Régle l'horloge si tu veux jouer avec un temps.", True, LBL)
            win.blit(info, (MARGIN, 140))

            by = 220
            row_h = 64
            b1 = pygame.Rect(MARGIN, by, BOARD_SIZE, row_h)
            b2 = pygame.Rect(MARGIN, by+row_h+10, BOARD_SIZE, row_h)
            b3 = pygame.Rect(MARGIN, by+2*(row_h+10), BOARD_SIZE, row_h)
            b4 = pygame.Rect(MARGIN, by+3*(row_h+10), BOARD_SIZE, row_h)
            b5 = pygame.Rect(MARGIN, by+4*(row_h+10), BOARD_SIZE, row_h)
            b6 = pygame.Rect(MARGIN, by+5*(row_h+10), BOARD_SIZE, row_h)
            b7 = pygame.Rect(MARGIN, by+6*(row_h+10), BOARD_SIZE, row_h)

            button(win, b1, "1 Joueur (Tu es Bleu) — IA = Rouge", big, mouse)
            button(win, b2, "2 Joueurs (local)", big, mouse)
            button(win, b3, "Importer une partie (.utt)", big, mouse)
            button(win, b4, f"Difficulté IA : {difficulty}  (cliquer pour changer)", big, mouse)
            button(win, b5, f"Horloge : {'Activée' if clock_enabled else 'Désactivée'} (cliquer pour basculer)", big, mouse)
            button(win, b6, f"Temps total : {base_minutes} min (cliquer pour changer)", big, mouse)
            button(win, b7, f"Bonus (incrément) : {incr_seconds} s (cliquer pour changer)", big, mouse)

            bottom = "En jeu : Clic pour jouer — U: annuler — T: exporter — R: menu — Q/Esc: quitter"
            win.blit(font.render(bottom, True, GREY), (MARGIN, H-36))

        elif state == STATE_PLAY:
            if g.board.winner is not None:
                txt = f"Victoire {'Bleu' if g.board.winner=='B' else 'Rouge'} !  (R pour menu)"
                col = BLUE if g.board.winner == 'B' else RED
                win.blit(big.render(txt, True, col), (MARGIN, 24))
            elif g.board.is_full():
                win.blit(big.render("Match nul. (R pour menu)", True, LBL), (MARGIN, 24))
            else:
                turn_txt = f"Au tour de {'Bleu' if g.current=='B' else 'Rouge'}"
                col = BLUE if g.current == 'B' else RED
                win.blit(big.render(turn_txt, True, col), (MARGIN, 18))
                if g.next_target is None:
                    note = "(Tu peux jouer dans n'importe quelle petite grille)"
                else:
                    tr, tc = g.next_target
                    own = g.board.boards[tr][tc].owner
                    own_str = ""
                    if own == 'B':
                        own_str = " — contrôlée par Bleu"
                    elif own == 'R':
                        own_str = " — contrôlée par Rouge"
                    note = f"(Tu dois jouer dans la petite grille {tr+1},{tc+1}{own_str})"
                win.blit(font.render(note, True, LBL), (MARGIN, 56))

            # Clocks display
            if clock_enabled:
                box_w = 260
                box_h = 44
                pad = 12
                # Bleu
                bx = MARGIN
                by = 80
                pygame.draw.rect(win, BTN_BG, (bx, by, box_w, box_h), border_radius=8)
                pygame.draw.rect(win, BLUE, (bx, by, box_w, box_h), 2, border_radius=8)
                win.blit(font.render(f"Bleu: {fmt_time(time_left['B'])}", True, DARK), (bx+pad, by+10))
                # Rouge
                rx = MARGIN + BOARD_SIZE - box_w
                ry = 80
                pygame.draw.rect(win, BTN_BG, (rx, ry, box_w, box_h), border_radius=8)
                pygame.draw.rect(win, RED, (rx, ry, box_w, box_h), 2, border_radius=8)
                win.blit(font.render(f"Rouge: {fmt_time(time_left['R'])}", True, DARK), (rx+pad, ry+10))

                # IA thinking text centered between clocks (no bar)
                if mode == MODE_1P and difficulty == "Difficile" and g.current != human_plays and ai_thinking and g.board.winner is None:
                    gap_w = BOARD_SIZE - 2*box_w
                    center_x = MARGIN + box_w + gap_w // 2
                    thinking_text = "IA réfléchit…"
                    ts = font.render(thinking_text, True, GREY)
                    text_y = 80 + (box_h - ts.get_height()) // 2
                    win.blit(ts, (center_x - ts.get_width() // 2, text_y))

            # Board + highlight
            cell_size_big = BOARD_SIZE // 3
            cell_size_small = cell_size_big // 3

            if g.next_target is not None and g.board.winner is None:
                tr, tc = g.next_target
                tx = MARGIN + tc * cell_size_big
                ty = TOP_UI + tr * cell_size_big
                highlight = pygame.Surface((cell_size_big, cell_size_big), pygame.SRCALPHA)
                highlight.fill((YELLOW[0], YELLOW[1], YELLOW[2], 140))
                win.blit(highlight, (tx, ty))
                pygame.draw.rect(win, YELLOW, (tx+2, ty+2, cell_size_big-4, cell_size_big-4), 3, border_radius=8)

            for br in range(3):
                for bc in range(3):
                    x0 = MARGIN + bc * cell_size_big
                    y0 = TOP_UI + br * cell_size_big
                    sb = g.board.boards[br][bc]

                    if sb.owner is not None:
                        color = BLUE if sb.owner == 'B' else RED
                        pygame.draw.rect(win, color, (x0+2, y0+2, cell_size_big-4, cell_size_big-4), 6, border_radius=10)

                    for k in range(1, 3):
                        x = x0 + k * cell_size_small
                        pygame.draw.line(win, GRID, (x, y0), (x, y0 + cell_size_big), 2)
                        y = y0 + k * cell_size_small
                        pygame.draw.line(win, GRID, (x0, y), (x0 + cell_size_big, y), 2)

                    for sr in range(3):
                        for sc in range(3):
                            owner = sb.cells[sr][sc]
                            if owner is None:
                                continue
                            color = BLUE if owner == 'B' else RED
                            cx = x0 + sc * cell_size_small
                            cy = y0 + sr * cell_size_small
                            rect = (cx+10, cy+10, cell_size_small-20, cell_size_small-20)
                            draw_x(win, color, rect, thickness=7)

            for k in range(4):
                x = MARGIN + k * cell_size_big
                pygame.draw.line(win, THICK, (x, TOP_UI), (x, TOP_UI + BOARD_SIZE), 4 if k in (0,3) else 6)
                y = TOP_UI + k * cell_size_big
                pygame.draw.line(win, THICK, (MARGIN, y), (MARGIN + BOARD_SIZE, y), 4 if k in (0,3) else 6)

            bottom = "Clic: jouer    U: annuler    T: exporter    R: menu    Q/Esc: quitter"
            win.blit(font.render(bottom, True, GREY), (MARGIN, H-36))

        pygame.display.flip()

if __name__ == "__main__":
    main()
