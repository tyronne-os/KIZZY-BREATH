#!/usr/bin/env python3
"""Back up Kizzy's memory to a PRIVATE Hugging Face dataset, or bring it back.
   python3 tools/memory_backup.py            upload what changed
   python3 tools/memory_backup.py --restore DIR   download a copy into DIR (never overwrites in place)
"""
import pathlib, sys
from huggingface_hub import HfApi, snapshot_download

ROOT = pathlib.Path(__file__).resolve().parent.parent
REPO = 'AIBRUH/kizzy-memory'
# What makes her *her*. No settings and no keys.
INCLUDE = ['data/neocortex.json', 'data/neocortex-sources/**', 'data/voices-gallery/**', 'data/chats/**', 'data/session-state.json',
           'skills/persona/**', 'skills/kizzy-modes/**', 'skills/kizzy-examples.md', 'kizzy_voice/**', 'Kizzy.Modelfile']

api = HfApi()
if len(sys.argv) > 2 and sys.argv[1] == '--restore':
    print('restored to', snapshot_download(REPO, repo_type='dataset', local_dir=sys.argv[2]))
    sys.exit()
api.create_repo(REPO, repo_type='dataset', private=True, exist_ok=True)
if not api.repo_info(REPO, repo_type='dataset').private:
    sys.exit('The memory store is not private: nothing uploaded.')
api.upload_folder(repo_id=REPO, repo_type='dataset', folder_path=str(ROOT), allow_patterns=INCLUDE, commit_message='Memory backup')
files = api.list_repo_files(REPO, repo_type='dataset')
print(f'memory backed up: {len(files)} files in private dataset {REPO}')
