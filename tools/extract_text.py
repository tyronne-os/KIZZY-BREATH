#!/usr/bin/env python3
"""Print the readable text of a book or document. Standard library plus pdftotext."""
import html
import re
import subprocess
import sys
import zipfile


def strip_markup(markup):
    markup = re.sub(r"(?is)<(script|style|nav|header|footer|svg)[^>]*>.*?</\1>", " ", markup)
    markup = re.sub(r"(?i)</(p|div|h\d|li|br|tr)>|<br\s*/?>", "\n", markup)
    return html.unescape(re.sub(r"<[^>]+>", " ", markup))


def extract(path, ext):
    if ext == "pdf":
        return subprocess.run(["pdftotext", "-layout", path, "-"], capture_output=True, text=True, timeout=300, check=True).stdout
    if ext in ("epub", "docx"):
        with zipfile.ZipFile(path) as z:
            names = ["word/document.xml"] if ext == "docx" else sorted(n for n in z.namelist() if re.search(r"\.x?html?$", n, re.I))
            return "\n".join(strip_markup(z.read(n).decode("utf-8", "ignore")) for n in names)
    with open(path, encoding="utf-8", errors="ignore") as f:
        raw = f.read(20_000_000)
    return strip_markup(raw) if ext in ("html", "htm") else raw


text = extract(sys.argv[1], sys.argv[2])
text = re.sub(r"[ \t]+", " ", text)
sys.stdout.write(re.sub(r"\n\s*\n+", "\n\n", text).strip()[:3_000_000])
