# Adds a content hash to each local script and stylesheet link in index.html
# (app.js?v=1a2b3c4d), so browsers do not mix new and cached files after a deploy.
# Run it before each commit: python3 tools/stamp.py
import hashlib, os, re
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(root, 'index.html')
html = open(path).read()
def stamp(m):
    attr, file = m.group(1), m.group(2)
    digest = hashlib.sha1(open(os.path.join(root, file), 'rb').read()).hexdigest()[:8]
    return f'{attr}="{file}?v={digest}"'
html = re.sub(r'(src|href)="((?:fonts/)?[\w.-]+\.(?:js|css))(?:\?v=\w+)?"', stamp, html)
open(path, 'w').write(html)
