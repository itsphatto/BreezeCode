# Prompt benchmark

The scripts behind [Agent prompts](../../README.md#agent-prompts) in the main README. They take Breeze's prompts from its own compiled code, run them on the agents' command-line apps, and score what comes back.

> [!WARNING]
> - The agents run with permission checks off, so they can run any command. They work on small made-up projects in a folder outside this repo.
> - Runs use your Claude and Codex plans. A few hundred Haiku runs cost little; every `judge`, `teacher` and `grade` call uses Opus.

You need Windows, Node.js 24, Python 3, Git, and the `claude` and `codex` command-line apps, signed in. Run these in `scripts/prompt-bench`:

```powershell
npm run build --prefix ../..
node setup.js
node behave.js run p1 haiku 3
```

`setup.js` fetches the public test data. Data, work folders and results go to `breeze-prompt-bench` in your temp folder, or to `BENCH_DIR` if you set it.

| Script | What it tests | How to run it |
| --- | --- | --- |
| `behave.js` | 16 small coding tasks with scripted checks | `run <who> <model> <runs>`, then `judge <round> <who_model,...> <run, from 0>` for Opus's blind grades |
| `plan.js` | Agent tasks from goal to finished | `run <n2, v0 or direct> <runs>` |
| `duel.js` | Merge conflict prompts | `haiku 2` |
| `commit.js` | Commit messages | `teacher`, `gen claude:haiku`, `gen codex:gpt-5.6-luna`, `grade`, `report`; set `V=v0,v0L` and `SET=held` |
| `infill.js` | Inline completion on HumanEval | `v0 0 82` and `v0 82 164`; `rescore.js v0` scores saved replies again, `control.js` checks the scorer |
| `exercism.js` | 34 Exercism exercises in Python | `<who> <model>`, then again with `TRY2=1` for the second try |
| `ifeval.js` | IFEval's strict format rules | `<none, v0 or p1> haiku 100`, then `python ifeval_score.py` |
| `modes.js` | Whether ultracode's workflows start, before and after | No arguments; 8 tiny Haiku runs |
| `ultra.js` | Ultracode on a 16-file bug hunt (Sonnet, up to $1.50 a run at API prices) | `<off, on or n1> sonnet 3`; `small <on or n1> sonnet` for six small jobs |
| `report.js` | Puts every result in one file | `<out.json>`; written for the runs of December 22, 2026 |

`<who>` is one of:

- `p1`: Breeze's own agent as it is now. `v0` is the prompt before December 22, 2026; `p2` and `p3` are wordings that were dropped.
- `claude`, `codex`: the stock command-line app.
- `claudeB`: Claude Code as Breeze starts it. `claudeK` gives it the longer Codex note, which was dropped.
- `codexK`: Codex as Breeze starts it. `codexB` is Codex with the note it got before.

Each script starts no new work after `BENCH_S` seconds (45 if not set) and saves as it goes. Run the same command again to carry on. `N` sets how many run at once; keep Codex at 1 or 2, or it answers "too many requests". Don't run two commands that write the same result file at the same time.

To try a new wording, add it to `prompts.js` or `planprompts.js`. The older versions there are made by swapping one line of the current prompt, so a script stops with an error once that line changes: update the swap.
