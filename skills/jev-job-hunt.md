# Jev Job Hunt Skill

## Purpose
Use TypeSafe Jev System One model for structured decision-making in Kizzy job hunt pipeline. Jev provides typed answers, probabilities and confidence for lead classification, job ranking, and inquiry triage.

## API Key
Stored at data/secrets/typesafe.json with 600 perms. Never log or commit.

## Endpoints
- POST /api/job-hunt/jev/classify
  Body: { from, subject, text }
  Returns structured classification: is_job_inquiry, seriousness, lead_type, urgency, company_name.

- POST /api/job-hunt/jev/rank
  Body: { jobs: [{company, role, location, description}] }
  Returns jobs sorted by fit_score with urgency_signal and seniority_match.

## Primitives Used
- Choice: lead_type, company_name, seniority_match
- Score: seriousness, fit_score
- Noul: is_job_inquiry, urgency, urgency_signal

## Training for Kizzy / Zizzy
When managing incoming leads:
1. Fetch email/inbox text
2. Call /api/job-hunt/jev/classify
3. If is_job_inquiry > 0.7 and seriousness >= 2 and urgency > 0.6 → flag for immediate response draft
4. Log classification to apps/job-hunt/logs/interactions.jsonl with type: lead_classified
5. Draft reply using Beryl Neocortex personality, queue for approval

## Integration Notes
- Jev answers are deterministic for code branching; use confidence to route to human review
- Composite scoring: fit_score weighted 0.6, urgency 0.4 for priority
- Never auto-send emails without approval; draft to post-queue

## Upgrade Capability
Jev replaces LLM parsing for job posts and recruiter messages with calibrated probabilities, reducing false positives and enabling real-time sorting of 30-min hunter runs.
