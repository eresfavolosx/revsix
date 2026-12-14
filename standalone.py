"""Bundle the dependency-free site for local playback, including an inline worklet."""
from pathlib import Path
from base64 import b64encode
import json, re
p=Path(__file__).parent
def data(name,mime):return f'data:{mime};base64,'+b64encode((p/name).read_bytes()).decode()
html=re.sub(r'\?v=\d+','',(p/'index.html').read_text().replace('icon.svg',data('icon.svg','image/svg+xml')))
css=(p/'style.css').read_text().replace('garage.webp',data('garage.webp','image/webp'))
for name in ['japan.webp','legends.webp','ff.webp','svj.webp','m5.webp']:css=css.replace(name,data(name,'image/webp'))
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
pack_map={f'packs/{f.name}':b64encode(f.read_bytes()).decode() for f in sorted((p/'packs').glob('*.mp3'))}
html=html.replace('</body>',f'<script>window.PACK_DATA={json.dumps(pack_map)}</script></body>')
worklet_blob="workletURL=URL.createObjectURL(new Blob(["+json.dumps((p/'motor.js').read_text())+"],{type:'application/javascript'}))"
for name in ['sounds.js','motor.js','drive.js','custom.js','telemetry.js','app.js']:
    js=re.sub(r"workletURL='motor\.js(?:\?v=\d+)?'",lambda _:worklet_blob,(p/name).read_text())
    js=re.sub(r'\?v=\d+','',js)
    html=html.replace(f'<script src="{name}"></script>','<script>'+js+'</script>')
Path('Tesla-Gas.html').write_text(html)
