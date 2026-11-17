# Beryl Krewe → Kizzy Promotion Pipeline

## Vision
The composer is not storage. It is an active orchestrator and pipeline engineering expert.
Beryl's Krewe is the test bench. Once a micro-model is validated in TJ's Staff, it gets promoted into Kizzy's live composer with auto-deploy / auto-retire based on task context.

## Goals
1. **Model promotion**: Beryl → Kizzy one-click install
2. **Active orchestrator**: Composer analyzes task, selects / composes models, builds pipelines on the fly
3. **Workflow creation**: Generate end-to-end pipelines for research paper reproduction, digital human pipelines, 4D human realism
4. **Beryl 4D Pipeline**: Customer models re-engineered for mastery-level human photo-realism from single 2D, undetectable uncanny valley
5. **DARPA prep**: Research and prototyping environment for human realism
6. **Lulu White Mohangany Hall**: Digital human use case, 6 months overdue, now unblocked

## Architecture

### TJ's Staff Test Bench
- Location: Composer `TJ's Staff` section
- Models: small diffusion + Qwen small agentic
- Framework: REA agent-to-agent + REA_Skill utilities
- Purpose: rapid iteration, safe testing

### Promotion Path
```
TJ's Staff → Validation → Manifest → Kizzy Composer Registry → Auto-Deploy
```

Files:
- `models/manifest.json` — pinned digests
- `staff/registry.json` — Beryl models metadata
- `tools/promote-model.mjs` — copies model, verifies hash, updates composer registry, git tags

### Composer Orchestrator
Components:
- `orchestrator/selector.mjs` — task classifier → model selection
- `orchestrator/pipeline.mjs` — builds multi-step workflows
- `orchestrator/emulator.mjs` — research paper reproduction
- UI: Composer mode pills: CHAT / TASK / TJ / WORK / BERYL

Auto-deploy rules:
- Task contains "generate image" → diffusion model
- Task contains "code" → Qwen agentic
- Task contains "digital human" → Beryl 4D pipeline
- Task contains "research paper" → emulator + reproduction pipeline

### Beryl 4D Pipeline
Goal: mastery human photo-realism from single 2D
Stages:
1. Identity extraction from 2D
2. 3D morphable model fitting
3. 4D neural texture + motion
4. Real-time rendering + TTS sync
5. Uncanny valley metrics + adversarial fine-tuning

Research notes stored in `research/beryl-4d/`

### DARPA & Lulu White
- DARPA prep workspace: `research/darpa/`
- Lulu White Mohangany Hall: `projects/lulu-white/`
- Digital human pipeline re-use from Beryl 4D

## Next Steps
1. Finalize Beryl micro-models in TJ's Staff
2. Build promote-model tool
3. Add orchestrator selector to composer
4. Start Beryl 4D research log
5. Restore Lulu White project

Status: Design complete. Implementation begins after Beryl models validated.
