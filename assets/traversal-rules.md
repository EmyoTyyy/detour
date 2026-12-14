# Traversal: Complete Rules

Rules of the two-player 3D strategy board game *Traversal* (Traversal Game Company LLC, traversalgame.com), reorganised from the official "How to Play" page, with every diagram transcribed.

## How to read this document

The official page leaves some points open or contradicts itself. Every statement that is not plainly official carries a tag:

| Tag | Meaning |
| --- | --- |
| *(no tag)* | Stated by the official page |
| **[Diagram]** | Shown only in an official diagram, not in its text |
| **[Inferred]** | Deduced logically from official rules or examples, not stated outright |
| **[Unofficial]** | Not covered officially. Behaviour taken from an independent open-source remake (see §12), which may differ from the real game |

All open questions are collected in §11.

---

## 1. Overview

| Item | Value |
| --- | --- |
| Players | 2 |
| Board | 10×10 grid of squares with varying heights |
| Pieces per player | 6 (2 of each of 3 types) |
| Goal | Move pieces across the board and off the opposite edge to score |
| Normal game end | As soon as any 2 pieces in total have finished, whoever owns them |
| Instant win | The very first piece to finish, for either player, is a Sentinel: its owner wins |
| Winner otherwise | Highest score |

Each finished piece scores points equal to its Strength. Players race in opposite directions, so they must fight for position, capture enemy pieces and protect their own.

---

## 2. The board

### 2.1 Terrain

- Each square has a **height value**.
- **Orthogonally adjacent squares differ by at most 2 height units.** The terrain is therefore always traversable, with no impassable cliffs. **[Inferred]** The adjacency meant here is orthogonal, since that is how pieces normally move.
- Every game uses a different board. Boards are generated to be fair, so neither side gets a significant advantage.
- Players may choose a terrain mode before the game.
- Owners of a physical edition can use the online **Board Generator** to create a board and assist setup.

The minimum and maximum heights are not given.

### 2.2 Terrain modes

| Mode | Description |
| --- | --- |
| Random | Balanced variety of terrain |
| Mountains | Dramatic central peaks |
| Valleys | Deep basins with ridges |
| Highlands | Mountains and valleys combined |
| Woodlands | Mostly flat, gentle hills |
| Desert | Flat expanses, rare spikes |

### 2.3 Coordinates used in this document

Rows are numbered as in the official Scoring section:

- **Row 1** is the bottom edge, Player 1's side.
- **Row 10** is the top edge, Player 2's side.

Columns are numbered 1 to 10 from left to right as seen from Player 1's side. This column numbering is this document's own convention (see §3.3 for why).

---

## 3. Pieces and setup

### 3.1 Piece table

| Piece | Physical shape | Top-down icon | Movement | Strength / points | Special ability |
| --- | --- | --- | --- | --- | --- |
| **Explorer** | Pentagon cone | Pentagon | 5 | 1 | Diagonal step or orthogonal leap (§4.4) |
| **Vanguard** | Diamond wedge | Square with a central line | 4 | 2 | +1 attack on a full 4-Movement charge (§5.5) |
| **Sentinel** | Triangular prism | Triangle | 3 | 3 | Wins instantly if it is the first piece to finish (§6.3) |

Design rules:

- **Movement** equals the number of sides of the piece's base.
- **Strength** equals the number of points around its top.
- Movement + Strength = 6 for every piece: faster pieces are weaker, and stronger pieces are slower.

### 3.2 Starting setup

Each player's six pieces go on their home row, arranged symmetrically across the centre:

```text
              Column:   1   2   3   4   5   6   7   8   9  10
Player 2 (Blue) Row 10: .   .   S   V   E   E   V   S   .   .     moves DOWN
                                  (rows 9 to 2 start empty)
Player 1 (Red)  Row 1:  .   .   S   V   E   E   V   S   .   .     moves UP

S = Sentinel, V = Vanguard, E = Explorer, . = empty square
```

From the left, each player's order reads **Sentinel, Vanguard, Explorer, Explorer, Vanguard, Sentinel**. This order is the same read from either side, so the two lines mirror each other.

**Transcription of the official setup diagram [Diagram]:**

- Top line: "Player 2" in blue, with six blue icons in the order triangle, square, pentagon, pentagon, square, triangle. The blue icons are drawn pointing down, towards Player 1.
- Centre: "P2 goal", an arrow, "10 × 10 terrain grid", an arrow, "P1 goal".
- Bottom line: "Player 1" in red, with six red icons in the same order, pointing up.
- Caption: "Columns 2-7 · Pieces arranged symmetrically".

### 3.3 Two labelling problems in the official diagram

**Columns.** The caption says columns 2-7. With columns numbered 1 to 10, that block would sit off-centre, contradicting "symmetrically". With columns numbered 0 to 9 it is exactly centred, leaving 2 empty squares on each side.

**[Inferred]** The caption uses 0-based numbering, so in the 1-to-10 numbering used here the pieces occupy **columns 3 to 8**. The remake's source code also uses columns 2-7 with 0-based indexing.

**Rows.** The small labels beside the diagram are blurred and cut off, but they appear to say Player 2 "Top Row: 1" and Player 1 "Bottom Row: 10". That is the reverse of the Scoring section, where Player 1 starts on row 1 at the bottom. Both sources agree on the geometry (Player 1 bottom, Player 2 top), so this only affects the labels. This document follows the Scoring section.

---

## 4. Turns and movement

### 4.1 Turn structure

Players alternate turns. On your turn, you select **one** of your pieces and do exactly **one** of the following:

1. **Move** it to an empty square (§4.2 to §4.4).
2. **Attack** with it (§5).
3. **Finish** with it by stepping off the board (§6.1).

Your turn then ends.

Who moves first is not stated officially. **[Unofficial]** In the remake, Player 1 moves first.

### 4.2 Normal movement

- Pieces move **orthogonally only**: forward, backward, left or right.
- A piece may move to any square reachable within its Movement, and it may change direction during the move.
- **You cannot pass through any piece, friend or foe.** You must go around.
- **You cannot return to the square you started from** in the same turn.
- **[Inferred]** A piece does not have to spend all its Movement, and unused Movement is lost at the end of the turn. It does not carry over.
- **[Inferred]** A normal move must end on an empty square, as there is no stacking.

### 4.3 Movement costs

Moving from a square of height $h_1$ to an orthogonally adjacent square of height $h_2$ costs:

$$
\text{cost}(h_1, h_2) =
\begin{cases}
1 & \text{if } h_1 = h_2 \\
|h_2 - h_1| + 1 & \text{if } h_1 \neq h_2
\end{cases}
$$

**Going up and going down cost the same.** Moving from height 2 to height 4 costs 3, and dropping from height 4 to height 2 also costs 3.

The cost of a path is the sum of its step costs, and that sum may not exceed the piece's Movement.

| Height difference | Cost of the step |
| --- | --- |
| 0 | 1 |
| 1 | 2 |
| 2 (the maximum between adjacent squares) | 3 |

**[Inferred]** Since no step costs more than 3, terrain alone can never stop a piece from taking one step, even a Sentinel.

**Official terrain cross-section diagram [Diagram].** It shows five adjacent squares in profile, with an arc for each step. The numbers above the arcs are blurred in the screenshot, but they match the formula.

| Square | A | B | C | D | E |
| --- | --- | --- | --- | --- | --- |
| Height | 2 | 2 | 4 | 3 | 1 |

| Step | Arc label | Cost |
| --- | --- | --- |
| A → B | flat | 1 |
| B → C | +2 up | 3 |
| C → D | −1 down | 2 |
| D → E | −2 down | 3 |

```text
height
  4              ┌───┐
  3              │ C ├───┐
  2      ┌───┬───┤   │ D │
  1      │ A │ B │   │   ├───┐
         │   │   │   │   │ E │
         └───┴───┴───┴───┴───┘
step cost:  1    3   2   3
```

Caption: any change in elevation costs the height difference + 1, and flat ground costs 1.

**[Inferred]** The whole A → E path would cost $1 + 3 + 2 + 3 = 9$, more than any piece's Movement. The diagram illustrates step costs, not a single legal turn.

### 4.4 Explorer special movement

Instead of normal movement, an Explorer may make **one** of these moves from wherever it stands at the start of that turn:

| Special move | Effect |
| --- | --- |
| **Diagonal step** | Move 1 square diagonally, regardless of the height difference |
| **Orthogonal leap** | Jump exactly 2 squares in a straight line (forward, backward, left or right), ignoring height cost |

- These are **standalone moves**: they cannot be combined with normal movement in the same turn.
- "Starting position" on the official page means the position at the start of the turn, because the ability is available "each turn". It does not mean the setup square. **[Inferred]**

```text
Explorer special destinations (E = Explorer, d = diagonal step, L = leap)

.  .  L  .  .
.  d  .  d  .
L  .  E  .  L
.  d  .  d  .
.  .  L  .  .
```

---

## 5. Combat

### 5.1 Basic procedure

1. You declare an attack with one piece **instead of** moving it to an empty square.
2. Combat resolves immediately by comparing effective strengths; there is no randomness.
3. If $\text{Attacker} \geq \text{Defender}$, the defender is captured and permanently removed from the game. **Ties go to the attacker.**
4. If $\text{Attacker} < \text{Defender}$, the attack would fail, so **it is not allowed at all**. There are no failed attacks, and attackers are never lost in combat.
5. Attacking ends your turn. The piece cannot move further.

### 5.2 Which targets can be attacked

The official text says an attack is available when your piece is **adjacent** to an enemy. The official examples and the Vanguard rule show something broader:

- In both examples, the attacker starts 2 or 3 squares from its target.
- The Vanguard bonus depends on spending Movement to reach the target.
- The Downhill and Uphill rules refer to where the attacker *started the turn*.

**[Inferred]** The working rule is therefore: **a piece can attack any enemy it can reach by a legal path, where the last step of the path enters the enemy's square and the total cost fits within its Movement.** A piece already adjacent is just the shortest case. The remake implements exactly this.

The official page does not say where the attacker ends up. **[Unofficial]** In the remake, it moves onto the captured piece's square.

### 5.3 Strength modifiers

| Modifier | Applies to | Effect |
| --- | --- | --- |
| **Downhill** | Attacker | +1 if the attacker **started the turn** higher than the target |
| **Uphill** | Attacker | −1 if the attacker **started the turn** lower than the target |
| **Allies** | Attacker | + the **base Strength** of each of your other pieces adjacent to the target |
| **Reinforcements** | Defender | +1 for each friendly piece adjacent to the defender, whatever its Strength |

Details:

- Height compares the attacker's **start-of-turn** square with the target's square, not the last square before contact.
- **[Inferred]** The height modifier is a flat ±1 however large the difference is, and 0 at equal height.
- **[Inferred]** The attacking piece does not count as its own ally. This matches Example 2's arithmetic pattern, and the remake excludes it explicitly.
- Allies add *base* Strength, so their own height and bonuses do not count.
- **[Unofficial]** Adjacency for Allies and Reinforcements is orthogonal only in the remake. Both official diagrams show only orthogonal supporters.

### 5.4 Strength formulas

$$
\text{Attacker} = \text{Strength} + \text{Height Advantage} + \sum_{\text{allies adjacent to target}} \text{Ally base Strength}
$$

$$
\text{Defender} = \text{Strength} + \text{Number of friendly pieces adjacent to defender}
$$

where Height Advantage $\in \{+1, 0, -1\}$. A Vanguard charging adds a further $+1$ to the Attacker total (§5.5). The official formula box lists that bonus separately, not inside the formula.

### 5.5 Vanguard charge

A Vanguard gains **+1 attack strength** when it uses **all 4** of its Movement to reach the target, and those 4 Movement **must be the shortest path** to the target.

- It cannot earn the bonus by wandering on a longer route when a cheaper one exists. The cheapest available path must cost exactly 4.
- Shortest means **lowest Movement cost**, not fewest squares. Climbs and descents both add cost, so terrain changes which enemies are within charge range. **[Inferred]** from the official "Vanguard Charge" tip.
- **[Inferred]** The cost of entering the target's square counts towards the 4. The official tip describes being "exactly 4 Movement away", and the remake counts it this way.

### 5.6 Official Example 1: Hill Advantage

The attacker is Red Vanguard and the defender is Blue Vanguard. **[Diagram]** The board shown is a 3×3 extract:

```text
           col 1          col 2          col 3
row C   [B Sentinel] — [B Vanguard]    [ empty ]     height 0
                            ▲  (+1 defense from the Sentinel)
row B   [ empty ]      [ empty ]       [ empty ]     height 0
                            ┆  dashed red arrow: "attack"
row A   [ empty ]      [R Vanguard]    [ empty ]     height 1  (+1 height advantage)
```

The legend gives two shades: dark squares are height 0 and light squares are height 1. The whole bottom row is height 1.

| Attacker (Red Vanguard) | | Defender (Blue Vanguard) | |
| --- | --- | --- | --- |
| Base strength | 2 | Base strength | 2 |
| Height advantage | +1 | 1 adjacent reinforcement | +1 |
| **Effective** | **3** | **Effective** | **3** |

**Result:** the attacker wins because $3 \geq 3$. Blue Vanguard is captured and removed from the board.

**[Inferred]** Check: the path costs $2$ (height 1 to 0) $+ 1$ (flat) $= 3$, which is under 4, so there is no charge bonus. This matches the table.

### 5.7 Official Example 2: Allied Assault

The attacker is Red Explorer and the defender is Blue Sentinel. **[Diagram]** The board shown is a 4×2 extract with no height legend, so it is treated as flat:

```text
         col 1        col 2     col 3     col 4
row B   [R Explorer] ┄┄┄┄┄┄┄┄┄ attack ┄┄┄▶ [B Sentinel]
                                                │  (+2 ally)
row A   [ empty ]    [ empty ]  [ empty ]  [R Vanguard]
```

| Attacker (Red Explorer) | | Defender (Blue Sentinel) | |
| --- | --- | --- | --- |
| Base strength | 1 | Base strength | 3 |
| Ally Vanguard adjacent to target | +2 | | |
| **Effective** | **3** | **Effective** | **3** |

**Result:** the attacker wins because $3 \geq 3$. Blue Sentinel is captured and removed from the board.

**[Inferred]** Check: three flat steps cost 3, within the Explorer's 5 Movement. The Red Vanguard does not itself move: it only supports.

---

## 6. Finishing and scoring

### 6.1 Finishing a piece

To finish, a piece must be on the final row and have **at least 1 Movement remaining** to step off the board.

| Player | Colour | Starts on | Exits by leaving |
| --- | --- | --- | --- |
| Player 1 | Red | Row 1 (bottom) | Row 10 (top edge) |
| Player 2 | Blue | Row 10 (top) | Row 1 (bottom edge) |

A finished piece is removed from the board, and its Strength is added to its owner's score. So a player's final row is the opponent's home row.

### 6.2 Points

| Piece | Points |
| --- | --- |
| Explorer | 1 |
| Vanguard | 2 |
| Sentinel | 3 |

Captured pieces score nothing for either side. **[Inferred]** Only finishing adds points.

### 6.3 End of the game

Check these conditions in order:

1. **Sentinel Victory.** If the very first piece of either player to finish is a Sentinel, its owner wins instantly.
2. **Standard Victory.** When a second piece finishes, whichever players own the two pieces, the game ends. The higher score wins, and equal scores are a draw.
3. **Move limit.** A game that reaches **200 moves** ends there (§6.4).

A Sentinel finishing **second** does not trigger an instant win. **[Inferred]** It simply scores 3.

**[Inferred]** Possible Standard Victory results, by the pieces that finished:

| Scenario | Result |
| --- | --- |
| Both pieces belong to one player | That player wins, since the opponent has 0 |
| One piece each, different Strengths | The stronger piece's owner wins |
| One piece each, same Strength | Draw |

So if the opponent has finished a Vanguard, finishing an Explorer loses the game on the spot.

### 6.4 Move limit

At 200 moves, apply the first test that separates the players:

1. **Score:** the higher score wins.
2. **If neither player has scored:** the player whose piece is closest to finishing wins, counting the rows it still has to cross.
3. **If the closest pieces are equally close:** the stronger piece wins.
4. **If they are also equally strong:** the game is a draw.

**[Inferred]** A tied non-zero score cannot occur at the limit: two finished pieces would already have ended the game, so at most one piece has finished. Any tie at the limit is therefore 0 to 0, and steps 2 to 4 cover every remaining case.

**[Unofficial]** The remake counts each player's individual turn as one move.

---

## 7. Quick reference

```text
Normal step cost    flat: 1          height change Δ: Δ + 1
Max height change   2 between adjacent squares, so max step cost is 3
Attack succeeds     Attacker ≥ Defender (otherwise it is illegal)
Attacker            Strength ± 1 height + allies' base Strength
                    + 1 for a Vanguard on an exact 4-Movement charge
Defender            Strength + 1 per adjacent friendly piece
Finish              On final row, with at least 1 Movement left
Game end            Sentinel finishes first: its owner wins now
                    Otherwise: 2 pieces finished, higher score wins
                    Or 200 moves reached
```

---

## 8. Strategy tips from the official page

- **Control the high ground.** Holding ridgelines on the opponent's path gives you the +1 downhill attack and costs uphill attackers 1.
- **The Sentinel gambit.** Sentinels are slow, so use Explorers and Vanguards to clear a path or create diversions. Your opponent must always respect this threat.
- **Formation defense.** Pieces kept close form a wall through reinforcements, but bunching up slows your advance.
- **The Vanguard charge.** Position Vanguards exactly 4 Movement from a target. On varied terrain the range shifts, so elevation changes can bring a distant enemy into charge range.
- **Explorer flanking.** Diagonal steps and leaps suit flanking and unexpected positions, but their low Strength means they should avoid strong pieces.
- **Race vs. fight.** Sometimes avoiding combat and racing is fastest, while at other times capturing a key piece changes the score calculus entirely.

---

## 9. Formal turn algorithm

**[Inferred]** This combines the rules above, using the resolutions from §5 and §11 where the official text is open.

```text
On a player's turn:
  choose one own piece P, standing on square s0
  choose exactly one action:

  MOVE:
    follow an orthogonal path from s0 through empty squares only
    require total cost <= Movement(P) and destination != s0
    P ends on the destination, which must be empty

  EXPLORER SPECIAL (Explorer only):
    move 1 diagonally, or exactly 2 orthogonally, to an empty square
    height is ignored; this cannot be combined with MOVE

  ATTACK:
    follow a legal path whose final step enters enemy square t
    require total cost <= Movement(P)
    A = Strength(P) + height(s0 vs t) + sum of adjacent allies' Strength
    if P is a Vanguard and the cheapest path to t costs exactly 4: A += 1
    D = Strength(target) + number of target's adjacent friends
    require A >= D, then remove the target

  FINISH:
    P reaches its final row with at least 1 Movement left
    remove P and add Strength(P) to its owner's score

Then check the end conditions in §6.3 and pass the turn.
```

---

## 10. Implied consequences

All of these are **[Inferred]**:

- An Explorer can never capture a Sentinel without allies: its best total is $1 + 1 = 2$ against 3.
- A lone Vanguard capturing a lone Sentinel needs a bonus: downhill **or** an exact charge gives $3 \geq 3$.
- Two friendly neighbours raise even a defending Explorer to $1 + 2 = 3$.
- A Sentinel captures any unsupported piece on flat ground or downhill. Uphill, it still has $3 - 1 = 2$, which is enough against an Explorer or a Vanguard.
- A Sentinel needs at least 9 rows of travel plus 1 Movement to exit, so on flat ground it needs at least 4 turns: $9 + 1 = 10$ Movement at 3 per turn rounds up to 4.

---

## 11. Open questions

These points cannot be settled from the official page. The "working answer" is what this document assumes.

| # | Question | Working answer | Basis |
| --- | --- | --- | --- |
| 1 | Is attack range limited to adjacency? | No, any target reachable by a legal path | Official examples contradict the text's wording; remake agrees |
| 2 | Where does the attacker end after a capture? | On the captured piece's square | Remake only |
| 3 | Is the leap blocked by a piece on the middle square? | Yes in the remake, although "Explorer Flanking" only says it leaps "over terrain" | Remake only |
| 4 | Can an Explorer attack with a diagonal step or leap? | Yes in the remake, when the destination holds an enemy | Remake only |
| 5 | Can an Explorer finish with a special move? | Yes in the remake | Remake only |
| 6 | Is adjacency for Allies and Reinforcements orthogonal? | Yes | Remake; official diagrams consistent |
| 7 | Does stepping off cost exactly 1, regardless of height? | Yes | "at least 1 Movement remaining"; remake agrees |
| 8 | Can a piece starting its turn on the final row finish immediately? | Yes | Remake; official wording consistent |
| 9 | What happens if a player has no legal action? | The turn is skipped | Remake only |
| 10 | What if one player loses all their pieces? | Game ends; each side adds its strongest remaining piece's Strength to its score; higher score wins | Remake only, and this is not in the official page |
| 11 | Who moves first? | Player 1 | Remake only |
| 12 | Does "200 moves" mean single turns or pairs of turns? | Single turns | Remake only |
| 13 | Height range of the terrain, and exact generation method? | Unknown | Not stated |
| 14 | In move-limit tie-breaks, which piece counts if a player has several equally close? | The strongest of them | Remake only |

---

## 12. Sources and transcription confidence

- **Primary source:** a screenshot of the official "How to Play" page. It is only 105 pixels wide, so it was enlarged for reading. Body text was legible. These items were blurred and are less certain:
  - the "200" in the move limit, which is backed by the remake's limit of 200
  - the numbers above the arcs in the terrain diagram, which were checked against the cost formula
  - the row labels and the "2-7" in the setup diagram (§3.3)
  - the small icon details and shape names
- **Secondary source for [Unofficial] items:** [Pyronixus/Traversal](https://github.com/Pyronixus/Traversal), an independent open-source remake that describes itself as inspired by the original. It shows one reasonable reading, not the official ruling, and it was not checked against the real game.
- The official site [traversalgame.com/rules](https://www.traversalgame.com/rules) could not be read as text by the tools used, so nothing here was compared against the live page.
