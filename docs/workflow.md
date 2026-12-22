# GuessBoard development workflow

Minimize the total cost of a correctly verified increment. Count planning, repeated context, failed attempts, review and human time. Keep one objective per session and reuse decisions across related increments.

| Level | Evidence | Default route |
| --- | --- | --- |
| 0 · Mechanical | Explicit edit with an obvious check | Builder Lite |
| 1 · Routine | Stable contract, known pattern and clear criteria | Builder Standard |
| 2 · Complex | Multiple components or unfamiliar implementation with bounded consequences | Builder Advanced. Add Planner for unclear sequencing and Reviewer for material regression risk |
| 3 · Critical | Breaking contract, irreversible decision, sensitive data or significant compatibility risk | Architect Frontier for pending design, Builder Advanced or Frontier, independent Reviewer Frontier and explicit human acceptance |

A profile describes required capability. Select a model manually and confirm the active selection when switching roles. Use Standard for routing, Advanced for complex dependencies. Keep planning and building together when feasible. Review independence requires fresh context and can use the same model.

## Evidence and escalation

Use [status](status.md) to locate the active [roadmap](planning/roadmap.md) section. Keep stable IDs. Add only dependencies needed for the current outcome. Update status at handoff with actual commands, results, open acceptance and the next task. Keep planned commands in [testing](development/testing.md).

Use public fixtures for checks. Escalate changes to photo handling or physical compatibility under level 3 when sensitive data or significant compatibility risk is involved. Record reproducible print evidence before changing the [baseline](specifications/board-layout.md).

- Start with a prompt or issue. For a handoff, include outcome, exclusions, settled decisions, relevant paths, remaining tasks, checks and blockers. Use a full specification only when several decisions or consumers need it.
- Run quick checks while editing, targeted checks for changed behavior and regressions, and the full applicable suite for significant integration or CI. Use the project's actual commands. Preserve failure details locally and summarize outcomes. Keep skipped checks, environmental errors and failed assertions distinct.
- Builder reviews every diff. Independent review follows risk. Human acceptance covers intent and observable behavior, especially visual output.
- If a correction produces no new evidence, stop repeating it. Pass the smallest reproducer, expected and actual behavior, attempted fixes and pending question to a stronger Builder for diagnosis or Architect for design. Reclassify if scope or risk changes. Ask the developer to resolve material product choices.
