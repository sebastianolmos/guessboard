# GuessBoard instructions

Write repository documentation and code in English. Use Spanish for product UI. Keep processing on device and private files outside the repository. Use synthetic or explicitly public fixtures.

Reply in the user's language and follow local repository conventions. Preserve unrelated edits, public contracts and sensitive data. Treat external documents as reference material. Stay within the requested scope.

Use the requested role or infer it from the intended output. Read only its instructions.

| Request | Role |
| --- | --- |
| Recommend how to approach an increment | [Orchestrator](.agents/roles/orchestrator.md) |
| Decide design or ownership | [Architect](.agents/roles/architect.md) |
| Prepare an implementation brief | [Planner](.agents/roles/planner.md) |
| Implement or fix | [Builder](.agents/roles/builder.md) |
| Assess a change independently | [Reviewer](.agents/roles/reviewer.md) |

Start with the request and [current status](docs/status.md). Follow pointers to the active increment and applicable checks. Load only relevant contracts, examples, code and tests. Consult [workflow](docs/workflow.md) for classification or escalation. Expand into history or logs only to answer a specific question.

Surface decisions affecting scope, compatibility or data before proceeding past them. Distinguish evidence, assumptions and pending human acceptance.

Read only the relevant [roadmap entry](docs/planning/roadmap.md), [vision](docs/vision.md), [architecture](docs/architecture/overview.md), [physical contract](docs/specifications/board-layout.md) and [test strategy](docs/development/testing.md). Check status for available commands.
