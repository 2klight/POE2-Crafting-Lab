# Subsets the UI fonts (SIL OFL 1.1) to Latin + Cyrillic + the symbols the app uses and writes src/fonts.css with
# base64 WOFF @font-face rules (works offline in the EXE). Fonts: Fira Sans (UI), IBM Plex Mono (item text, numbers).
# Run: python3 tools/fonts/build-fonts.py
import base64, io, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont
FIRA = '/usr/share/fonts/truetype/google-fonts/ofl/firasans/FiraSans-%s.ttf'
PLEX = '/mnt/skills/examples/canvas-design/canvas-fonts/IBMPlexMono-%s.ttf'
FACES = [('Fira Sans', FIRA % 'Regular', 400), ('Fira Sans', FIRA % 'Medium', 500), ('Fira Sans', FIRA % 'SemiBold', 600),
         ('IBM Plex Mono', PLEX % 'Regular', 400)]
UNICODES = 'U+0000-024F,U+0300-036F,U+0400-04FF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2190-21FF,U+2200-22FF,U+2460-24FF,U+25A0-25FF,U+2600-26FF,U+2700-27BF'
root = os.path.join(os.path.dirname(__file__), '..', '..')
css, total = ['/* Fira Sans (Mozilla Foundation / Telefonica, SIL OFL 1.1) and IBM Plex Mono (IBM, SIL OFL 1.1) — licenses/ — built by tools/fonts/build-fonts.py */'], 0
copyrights = {}
for fam, path, w in FACES:
    opts = subset.Options(); opts.flavor = 'woff'; opts.layout_features = ['*']; opts.name_IDs = ['*']; opts.notdef_outline = True; opts.hinting = False; opts.layout_features = ['kern', 'liga', 'tnum', 'case', 'locl']
    f = TTFont(path)
    copyrights[fam] = f['name'].getDebugName(0)
    s = subset.Subsetter(opts); s.populate(unicodes=subset.parse_unicodes(UNICODES)); s.subset(f)
    buf = io.BytesIO(); f.flavor = 'woff'; f.save(buf); b = buf.getvalue(); total += len(b)
    css.append("@font-face{font-family:'%s';font-style:normal;font-weight:%d;font-display:swap;src:url(data:font/woff;base64,%s) format('woff')}" % (fam, w, base64.b64encode(b).decode()))
open(os.path.join(root, 'src', 'fonts.css'), 'w').write('\n'.join(css) + '\n')
ofl = open('/mnt/skills/examples/canvas-design/canvas-fonts/IBMPlexMono-OFL.txt').read()
body = ofl[ofl.find('This Font Software is licensed'):] if 'This Font Software is licensed' in ofl else ofl
for fam, fn in [('Fira Sans', 'FiraSans-OFL.txt'), ('IBM Plex Mono', 'IBMPlexMono-OFL.txt')]:
    open(os.path.join(root, 'licenses', fn), 'w').write((copyrights[fam] or fam) + '\n\n' + body)
print('fonts.css bytes of fonts:', total)
