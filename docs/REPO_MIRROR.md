# Two mirrors

`origin` (GitHub, private) and `hf` (Hugging Face Space AIBRUH/kizzy-builder-locked, private) should hold the same commit.
Sync both: commit, then run `./sync-mirrors.sh`. Compare without uploading: `python3 tools/mirror_hf.py`.
Hugging Face refuses pictures, audio and video over plain git, so files are uploaded through its API.
The files match; the commit history on Hugging Face differs.

## Deliberately not in either
- Keys: `data/settings.json`, `data/secrets/`, `~/.config/kizzy/providers.json` (see `data/settings.sanitized.json` for settings without keys)
- Re-downloadable: `node_modules/` (npm ci), `voices/` (Kokoro model), `pylibs/`, `backends/`, Ollama models
- `logs/`, caches, and the research folders in `EXTERNAL_RESEARCH.md`

## Outside this folder
`~/.config/kizzy/`, Claude Code add-ons in `~/.local/share/claude-addons/`, and the older copy in `~/Documents/kizzy`.
