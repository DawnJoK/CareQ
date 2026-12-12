"""Builds build.js = slide scaffolding (kept in build.old.js up to the first slide) + slides.part.js."""
head = open('build.old.js', encoding='utf8').read().split('// 1 ─ Title')[0]
head = head.replace("const path = require('path');", "const path = require('path');\nconst fs = require('fs');", 1)
body = open('slides.part.js', encoding='utf8').read()
open('build.js', 'w', encoding='utf8').write(head + body)
print('build.js assembled')
