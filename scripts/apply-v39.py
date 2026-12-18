"""One-time scoped integration; verify every preimage and result before writing."""
from pathlib import Path
import hashlib,json
root=Path(__file__).resolve().parents[1]
allowed={'reader-neural.js','reader-audio.js','reader-tools.js','reader-tools.css','local-reader.js','bible-reader.js','index.html','sw.js','release.json','READING-AND-LISTENING.md','test/reader-audio.cjs','test/reader-buffered.cjs','test/reader-neural-browser.cjs'}
changes=[]
for data in sorted((root/'scripts/v39').glob('*.json')):
 for item in json.loads(data.read_text()):
  assert item['path'] in allowed, 'Unexpected path'
  p=root/item['path'];old=p.read_text() if p.exists() else ''
  assert hashlib.sha256(old.encode()).hexdigest()==item['before'], 'Changed source: '+item['path']
  lines=old.splitlines(True)
  for start,end,text in reversed(item['edits']):lines[start:end]=text.splitlines(True)
  new=''.join(lines)
  assert hashlib.sha256(new.encode()).hexdigest()==item['after'], 'Result mismatch: '+item['path']
  changes.append((p,new))
assert len(changes)==len(allowed), 'Incomplete patch set'
for p,new in changes:p.parent.mkdir(parents=True,exist_ok=True);p.write_text(new)
print('Applied verified v39 playback changes. No cloud schema or security rules changed.')
