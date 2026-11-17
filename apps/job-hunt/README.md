# Job Hunt Automation – Kizzy

Local-first job hunting workspace for Dutchess Kizzy Jacques.

## Features
- Resume parser → structured profile
- Local job board scanner via CDP browser automation
- Application tracker database
- Cover letter & resume tailoring via local Qwen model
- Export CSV / PDF
- Zero external APIs, offline capable

## Structure
- `tracker/` – SQLite DB for applications
- `scrapers/` – Playwright/Cdp scripts for boards
- `generators/` – Cover letter prompts
- `ui/` – Kizzy web panel integration
