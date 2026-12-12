// Post-process: rewrite the deck's hard-coded hex colours into theme (scheme) colours so that
// changing the theme in PowerPoint (Design > Variants > Colors) recolours the whole deck.
const JSZip = require('jszip');
const fs = require('fs');

const T = (v, mod) => `<a:schemeClr val="${v}">${mod ?? ''}</a:schemeClr>`;
const tint = (v, pct) => T(v, `<a:lumMod val="${100000 - pct * 1000}"/><a:lumOff val="${pct * 1000}"/>`);
const MAP = {
  '3D1A2B': T('tx1'), 'FFFFFF': T('bg1'), 'FFF4F8': T('bg2'),
  'C2256B': T('accent1'), 'A8458F': T('accent2'), 'E5533D': T('accent3'), '7A5A68': T('accent6'),
  'FCE4EE': tint('accent1', 90), 'F3D9E4': tint('accent1', 80), 'FDECE9': tint('accent3', 90),
  'F5C6E8': tint('accent2', 60), 'F8CEE0': tint('accent1', 80), 'E9A8C4': tint('accent1', 60),
};

async function themeify(file) {
  const zip = await JSZip.loadAsync(fs.readFileSync(file));
  let replaced = 0; const left = new Set();
  for (const name of Object.keys(zip.files)) {
    if (!/^ppt\/(slides|slideLayouts|slideMasters)\/[^/]+\.xml$/.test(name)) continue;
    let xml = await zip.file(name).async('string');
    xml = xml.replace(/<a:srgbClr val="([0-9A-Fa-f]{6})"\/>/g, (m, hex) => {
      const r = MAP[hex.toUpperCase()];
      if (!r) { left.add(hex); return m; }
      replaced++; return r;
    });
    zip.file(name, xml);
  }
  Object.keys(zip.files).filter((n) => n.endsWith('/')).forEach((n) => { delete zip.files[n]; });
  fs.writeFileSync(file, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
  return { replaced, left: [...left] };
}
module.exports = { themeify };
