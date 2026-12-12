"""Rebuilds build.js = its own scaffolding (everything before the slides) + slides.part.js."""
MARKER = '// ---------- screenshots'
head = open('build.js', encoding='utf8').read().split(MARKER)[0].rstrip() + '\n\n'
body = open('slides.part.js', encoding='utf8').read().lstrip()
assert body.startswith(MARKER), 'slides.part.js must start with the screenshots marker'
open('build.js', 'w', encoding='utf8', newline='\n').write(head + body)
print('build.js assembled')
