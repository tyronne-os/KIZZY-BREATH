"""Make the Hugging Face Space hold exactly the files in the current git commit, then compare byte for byte."""
import hashlib, subprocess, sys, tempfile
from huggingface_hub import HfApi
api, rid = HfApi(), 'AIBRUH/kizzy-builder-locked'
assert api.space_info(rid).private, 'Space is not private: stopping'
sha = subprocess.check_output(['git', 'rev-parse', '--short', 'HEAD'], text=True).strip()
def tree():
    out = subprocess.check_output(['git', 'ls-tree', '-r', '-z', 'HEAD']).split(b'\0')
    for line in filter(None, out):
        meta, path = line.split(b'\t', 1)
        mode, kind, blob = meta.split()
        yield mode.decode(), kind.decode(), blob.decode(), path.decode()
if '--upload' in sys.argv:
    with tempfile.TemporaryDirectory() as d:
        arch = subprocess.Popen(['git', 'archive', 'HEAD'], stdout=subprocess.PIPE)
        subprocess.check_call(['tar', '-x', '-C', d], stdin=arch.stdout); arch.wait()
        api.upload_folder(repo_id=rid, repo_type='space', folder_path=d, delete_patterns=['*', '**/*'], commit_message=f'Mirror of GitHub commit {sha}')
        print('uploaded commit', sha)
want = {p: (b, m) for m, k, b, p in tree() if k == 'blob'}
have = {f.path: f for f in api.list_repo_tree(rid, repo_type='space', recursive=True) if hasattr(f, 'blob_id')}
bad = []
for path, (blob, mode) in want.items():
    f = have.get(path)
    if f is None: bad.append(('missing on HF', path)); continue
    if f.lfs:  # large/binary files are stored by content hash
        data = subprocess.check_output(['git', 'cat-file', 'blob', blob])
        same = hashlib.sha256(data).hexdigest() == f.lfs.sha256
    else:
        same = f.blob_id == blob
    if not same: bad.append(('differs', path))
extra = sorted(set(have) - set(want))
print(f'git files {len(want)} | hf files {len(have)} | identical {len(want) - len(bad)}')
for b in bad[:12]: print(' ', *b)
print('only on HF:', extra[:8], f'({len(extra)})')
