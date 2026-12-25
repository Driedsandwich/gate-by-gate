# Gate by Gate

> Set the inputs, predict the outputs, and check your reasoning against real circuits on X Layer.

This static, bilingual course covers eight digital logic lessons from NAND through the 2-bit adder. Finish a lesson by predicting and checking every input combination. The builder can wire up to six NAND gates and compare its output with a target truth table locally. The teacher page provides a course link and a printable worksheet. [Machine-readable course data](lessons/lessons.json) and [AI tutor instructions](llms.txt) are published at stable relative paths.

**Live site:** https://driedsandwich.github.io/gate-by-gate/ · **Demo video:** https://youtu.be/b7QYxBeA1B8 · Built for X Layer TapeOut Accelerate

## What it is

Gate by Gate is a free, open-source browser course in digital logic with eight lessons: NAND, NOT, AND, OR, XOR, half adder, full adder and 2-bit adder. Its answers come from TapeOut, a protocol that stores logic circuits (networks of NAND gates, with LATCH memory and references to other circuits) as contracts on the X Layer blockchain, where anyone can evaluate them ("tape-out" means publishing a circuit this way).

In each lesson the learner flips the inputs, predicts every output and presses **Check on X Layer**. The app calls the read-only `eval()` function of the real TapeOut circuit for that lesson, compares the returned outputs with the prediction, and shows the circuit's contract address and id. The browser also evaluates the same circuit to light up the wiring diagram and to flag any difference from the chain. No wallet or account is needed: the check is a read-only `eth_call`, so no transaction is signed or sent.

## How it uses TapeOut on X Layer

TapeOut circuits live in processor contracts, and each processor holds numbered circuits. On 2026-11-30 we read every processor registered in the TapeOut factory on X Layer (461 processors; 12,351 registered circuit IDs, 12,009 with readable records) and picked 16 circuits, two per lesson, that other builders had already taped out. For each one we checked the complete truth table against on-chain `eval()` for every input (92 rows, 0 mismatches). They range from 1 gate (NAND, NOT) to 9 gates (full adder) and 14 gates (2-bit adder).

On the **Build your own** page the learner wires up to six NAND gates and exports the circuit as a TAP-02 netlist (TapeOut's circuit format) and as a BLIF file. We imported such a BLIF file into the official TapeOut canvas ("导入 BLIF 网表" / Import BLIF netlist), and it passed the canvas's self-check ("自检通过，可流片", ready to tape out), so the learner's next step is the official tape-out flow. In our test the importer turned a 2-gate AND into an 8-gate design.

## Daily puzzle

The daily NAND puzzle rotates through 59 truth tables by UTC date. Wire up to 16 gates, compare your design with par, and keep your best gate count in your browser. Use `daily.html?date=YYYY-MM-DD` to open a specific day. [Play the daily puzzle](https://driedsandwich.github.io/gate-by-gate/daily.html)

Par is the smallest gate count among the X Layer circuits in our read-only 2026-11-30 scan that compute that exact truth table: of 12,009 circuits with readable netlists, the 5,505 without REF or LATCH, with 1 to 4 inputs and at most 4 outputs. Circuits that use REF are not compared, and the theoretical minimum can be lower. **Read the par circuit on X Layer** evaluates each row with read-only requests. The check is free and sends no transaction. [Puzzle data: the par circuit and the number of scanned circuits with each truth table](data/daily_puzzles.json)

## Who it is for and how we reach them

Students meeting logic gates for the first time, self-taught developers, and the teachers who assign the lessons. The **For teachers** page gives a share link to the course (add a lesson key such as `?lesson=adder_2bit` to open one lesson) and a printable worksheet that lists each lesson's circuit address and id. AI tutors get `lessons.json` and `llms.txt`, which describe how to check a learner's answer with `eval()`. Plan: reach learners through teachers, who bring a whole class at once; through open-source sharing; and through the TapeOut community, whose circuits are made of NAND gates.

## How it differs from existing tools

The official TapeOut canvas is where circuits are designed and taped out. Gate by Gate is the step before it: every answer is checked against a circuit that is actually taped out on X Layer, the lesson circuits were chosen by reading the chain, and the course ends with a learner's own circuit exported as a BLIF file, which in our test the canvas imported and accepted. The problem it addresses: TapeOut circuits are made of NAND gates (with LATCH memory and references to other circuits), so a new TapeOut builder first needs to read and design NAND circuits.

## Business model (plan, not yet validated)

The learner course stays free. Planned revenue: (1) a classroom tier for teachers and schools (cohorts, assignments, progress); (2) sponsored lesson tracks, in which TapeOut ecosystem projects fund lessons built on the processors and circuits they publish.

## Why people would pay and keep using it

Teachers reuse a course every term and save preparation time when answers are checked automatically; sponsors get learners who can read and build circuits on their processors. These are hypotheses we will test with the first classes.

## What we built during the event and what is next

Built during X Layer TapeOut Accelerate with AI coding assistance, Gate by Gate includes the 8-lesson course, the on-chain checks, the NAND builder with TAP-02 and BLIF export, the daily NAND puzzle, the teacher page, the AI-tutor files, and the chain scan that selected the circuits. Next steps include more lessons beyond the adder, "graduation" circuits that learners design and tape out themselves, and the first classroom pilots.

## Run locally

From the repository root, start the static server and open [http://localhost:8000/](http://localhost:8000/).

```sh
python3 -m http.server
```

For GitHub Pages, publish the repository root. The site is plain HTML, CSS, and browser ES modules with relative asset URLs. There is no build step or package install.

The browser reads the app name, bilingual tagline, and default theme from [`js/config.mjs`](js/config.mjs). After changing the name or English tagline, run `node scripts/sync-branding.mjs` to refresh the heading and tagline in this README and `llms.txt`.

## Open a specific lesson state

Append a query string to the lesson page, for example `?lesson=adder_2bit&inputs=1010&predict=010&check=1&lang=zh&theme=dusk`.

| Parameter | What it sets on load |
| --- | --- |
| `lesson` | A lesson key from `lessons/lessons.json`, such as `nand` or `adder_2bit`. It takes precedence over the saved lesson. |
| `inputs` | One `0` or `1` per input, least significant bit first. For NAND, `10` means A=1 and B=0. For the 2-bit adder, use `a0,a1,b0,b1` order. The default is all zeros. |
| `predict` | One `0` or `1` per output in the displayed order, least significant bit first. For the 2-bit adder, use `sum0,sum1,carry` order. |
| `check=1` | Runs one live read after the circuit loads when the URL provides a complete prediction. A successful check counts toward progress as usual. |
| `lang` | `zh` for Simplified Chinese or `en` for English. |
| `theme` | `neutral`, `marine`, `clay`, or `dusk`. A valid URL value takes precedence over the saved theme. |

An invalid bit string falls back to the default for that field and prevents the automatic check. An unknown lesson key falls back to the saved or first lesson and discards the linked inputs, prediction, and automatic check. Language and theme also work on the builder, daily puzzle, and teacher pages.

## TapeOut on X Layer

X Layer is a public blockchain (chain ID 196). A TapeOut processor is a smart contract that stores circuits by ID. The course and worksheet use the first listed circuit for each lesson.

The browser fetches the contract's `netlist(uint256)` with `eth_call`, decodes its NAND records, and arranges gates by dependency depth. When the learner checks an answer, the browser evaluates those same bytes locally and asks the processor for `eval(uint256,bytes)`. The local result drives the board. A successful read fills the truth table and reports the returned bits, check time, circuit ID, and contract address. If the local and on-chain bits differ, the result shows both. The RPC client only uses `eth_call` and `eth_chainId`. No wallet, transaction, signature, or payment is required. [TAP-02 specification](https://github.com/TapeOutProtocol/TAPs/blob/main/TAPs/TAP-02.md)

## Limits

- The lesson evaluator handles the combinational NAND records used by this course. TAP-02 LATCH and REF records are outside its scope.
- Lesson diagrams and checks require a reachable X Layer RPC. Failed checks leave the row uncounted and can be retried. Builder simulation and worksheet generation depend only on static site files.
- Progress, the selected lesson, language, and theme use local storage when available. They are specific to the browser and site origin. Builder designs are kept in the current page session and reset when the target changes.
- The builder offers targets achievable within six NAND gates. The last gate or gates are the TAP-02 outputs, in gate order. Keep the displayed input and output counts with the hex. The BLIF download carries the pin names and logic for the official canvas's **Import BLIF** control. The canvas may synthesize a different NAND layout for that logic. [TapeOut](https://tapeout.net/)

## Verification

With a recent Node.js release that provides `fetch`, run:

```sh
node test/check_lessons.mjs
node --test test/daily.test.mjs
node test/check_daily.mjs
node test/contrast.mjs
```

The lesson test checks the RPC's chain ID, fetches both real netlists for every lesson, and compares every input row across the browser engine, on-chain `eval`, and the published truth table. It fails on a mismatch or a request error.

The daily test checks the puzzle data, UTC rotation, and local scoring offline. The daily chain check reads every par circuit's netlist from X Layer and compares every input row across the browser engine, on-chain `eval`, and the puzzle's truth table.

The contrast test reads the CSS palettes and reports the lowest ratio in each group for all four themes. It requires 4.5:1 for regular text and button text, and 3:1 for large text and UI boundaries. [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

## Observed results

Ran these commands on 2026-11-30 JST with Node.js v22.22.3.

`node test/check_lessons.mjs`

```text
X Layer chain ID 196 | 8 lessons
┌─────────────┬──────────┬──────┬────────────┬────────┐
│ (index)     │ Circuits │ Rows │ Mismatches │ Errors │
├─────────────┼──────────┼──────┼────────────┼────────┤
│ NAND        │ 2        │ 8    │ 0          │ 0      │
│ NOT         │ 2        │ 4    │ 0          │ 0      │
│ AND         │ 2        │ 8    │ 0          │ 0      │
│ OR          │ 2        │ 8    │ 0          │ 0      │
│ XOR         │ 2        │ 8    │ 0          │ 0      │
│ Half adder  │ 2        │ 8    │ 0          │ 0      │
│ Full adder  │ 2        │ 16   │ 0          │ 0      │
│ 2-bit adder │ 2        │ 32   │ 0          │ 0      │
│ Total       │ 16       │ 92   │ 0          │ 0      │
└─────────────┴──────────┴──────┴────────────┴────────┘
```

`node test/contrast.mjs`

```text
WCAG contrast | lowest ratios by theme
┌─────────┬──────────┬─────────────┬────────────┬───────────────┐
│ (index) │ Text     │ Button text │ Large text │ UI boundaries │
├─────────┼──────────┼─────────────┼────────────┼───────────────┤
│ neutral │ '5.86:1' │ '6.15:1'    │ '13.67:1'  │ '3.23:1'      │
│ marine  │ '5.69:1' │ '6.23:1'    │ '12.63:1'  │ '3.11:1'      │
│ clay    │ '5.48:1' │ '6.06:1'    │ '12.24:1'  │ '3.46:1'      │
│ dusk    │ '6.71:1' │ '6.71:1'    │ '12.76:1'  │ '3.92:1'      │
└─────────┴──────────┴─────────────┴────────────┴───────────────┘
204 checks | 0 failures
```

`node --test test/daily.test.mjs`

```text
# tests 4
# pass 4
# fail 0
```

`node test/check_daily.mjs`

```text
X Layer chain ID 196 | daily puzzles
┌─────────┬─────────┬──────┬────────────┬────────┐
│ (index) │ Puzzles │ Rows │ Mismatches │ Errors │
├─────────┼─────────┼──────┼────────────┼────────┤
│ Total   │ 59      │ 626  │ 0          │ 0      │
└─────────┴─────────┴──────┴────────────┴────────┘
```

## Not done

- Direct pasting of TAP-02 hex into the official TapeOut canvas. The canvas's file menu exposes design-file and BLIF import. The builder exports TAP-02 hex and provides a BLIF download for that canvas.
