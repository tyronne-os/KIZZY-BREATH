# Kizzy Skills

Drop markdown (.md), text (.txt), or JSON (.json) files here to teach Kizzy new skills. Each file becomes a skill she can reference when responding.

## How skills work

- Place a `.md` or `.txt` file in this folder
- Kizzy reads it via `GET /api/skills`
- Reference it in conversation: "Use the Python skill to..."
- The skill content is appended to her system prompt when active

## Example skills

- `job-application.md` — how to tailor cover letters and apply on LinkedIn/Indeed
- `react-flow-canvas.md` — how to design backend visual builders
- `full-stack-patterns.md` — production code patterns Kizzy should follow
