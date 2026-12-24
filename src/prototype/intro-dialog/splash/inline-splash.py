# PROTOTYPE (intro dialog): copies splash-screen.svg into index.html's loading screen, inline, so each part of it
# can be animated on its own (Mike, 12/23). Run it again after changing the SVG:
#   python3 src/prototype/intro-dialog/splash/inline-splash.py
# The splash has to be in the page itself: it shows before CODAP's code has loaded.
# Every id gets a "splash-" prefix (so "CODAP" can't clash with the app's own ids); the design tool's generic ids
# (Path, Shape, Rectangle, ...) repeat, so they're dropped.
#
# It also writes modal-logo.nosvgo.svg from modal-logo.svg, the dialog's logo (Mike, 12/23), cleaned the same way with
# a "logo-" prefix. intro-dialog.tsx imports that copy as a React component; ".nosvgo" keeps svgo from stripping the
# group ids the animation will target.
import re, pathlib
here = pathlib.Path(__file__).resolve().parent

def clean(svg, prefix):
    svg = re.sub(r"<\?xml[^>]*\?>\s*", "", svg)
    svg = re.sub(r"\s*<title>.*?</title>", "", svg, flags=re.S)
    svg = re.sub(r' id="(Path|Shape|Combined-Shape|Rectangle|Oval)"', "", svg)
    svg = re.sub(r' id="([^"]+)"', lambda m: f' id="{prefix}{m.group(1)}"', svg)
    svg = svg.replace(' xmlns:xlink="http://www.w3.org/1999/xlink"', "")
    return "\n".join(line.rstrip() for line in svg.strip().splitlines())

logo = clean((here / "modal-logo.svg").read_text(), "logo-")
(here / "modal-logo.nosvgo.svg").write_text(logo + "\n")
print("wrote modal-logo.nosvgo.svg", len(logo), "bytes")

html_path = here.parents[2] / "index.html"
svg = clean((here / "splash-screen.svg").read_text(), "splash-")
svg = re.sub(r"<svg ", '<svg class="splash-art" role="img" aria-label="CODAP" ', svg, count=1)
start, end = "<!-- splash-svg start -->", "<!-- splash-svg end -->"
html = html_path.read_text()
pattern = re.compile(re.escape(start) + ".*?" + re.escape(end), re.S)
assert len(pattern.findall(html)) == 1, "markers not found in index.html"
html = pattern.sub(lambda m: f"{start}\n{svg}\n            {end}", html)
html_path.write_text(html)
print("inlined", len(svg), "bytes")
