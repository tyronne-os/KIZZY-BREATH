# Claude Code / Faban 2 Config Pull for Kizzy

## Key Insights from Claude Code docs & community

### Loop prevention
- Explicit success signals: pipe tool output to PASS/FAIL summary
- Loop detector: hash last 3 tool calls, break after 3 repeats
- Circuit breakers in CLAUDE.md: max 15 tool calls per task, 3 consecutive failures -> stop
- Temperature is minor lever; strict schemas + instructive errors matter more

### Repetition / thinking loops
- Sonnet 4.6 thinking mode degenerate repetition due to token probability convergence
- Mitigations: repetition penalty ~1.1, frequency penalty 0.05, presence penalty 0.1
- Client-side detection: abort if same N-gram repeats 5 times consecutively
- Enforce budget_tokens cap on thinking blocks

### Temperature guidance
- Low 0.0-0.3: factual, coding, data extraction
- Medium 0.4-0.7: summarization, problem solving
- High 0.8-1.0: brainstorming, creative
- Claude 4.7+ locks temperature to 1.0; guide via prompt

### Interrupt & resume
- Claude Code uses Escape to stop generation
- `/compact` to purge loop iterations from context
- Resume with explicit bounds: "ONE attempt only, if fails stop and report"
- Keep partial content, allow user to continue from stopped point

## Applied to Kizzy

### Model config changes
Qwen3-1.7B-abliterated.yaml:
- temperature 0.65 down from 0.7
- top_k 40 up from 20
- min_p 0.05
- repeat_penalty 1.15 up from 1.05
- frequency_penalty 0.1
- presence_penalty 0.1

### Composer UX changes
- AbortController tied to streaming fetch
- Esc key aborts generation, preserves partial assistant message
- Streaming resumes from existing content; no lost context
- Toast notification on interrupt

### Agent guardrails
Add to skills/claude-loop-prevention.md:
- Hash tool calls, break after 3 repeats
- Max 15 tool calls per task
- 3 consecutive failures -> stop and summarize
- Explicit stop condition in system prompt

These changes mirror Claude Code best practices for loop prevention, repetition control, and interrupt-resume UX.
