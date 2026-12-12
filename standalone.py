"""Bundle the dependency-free site for local playback, including an inline worklet."""
from pathlib import Path
from base64 import b64encode
import json
p=Path(__file__).parent
def data(name,mime):return f'data:{mime};base64,'+b64encode((p/name).read_bytes()).decode()
html=(p/'index.html').read_text().replace('icon.svg',data('icon.svg','image/svg+xml')).replace('?v=17','').replace('?v=3','')
css=(p/'style.css').read_text().replace('garage.webp',data('garage.webp','image/webp'))
for name in ['japan.webp','legends.webp','ff.webp']:css=css.replace(name,data(name,'image/webp'))
html=html.replace('<link rel="stylesheet" href="style.css">','<style>'+css+'</style>')
for name in ['sounds.js','motor.js','drive.js','custom.js','telemetry.js','app.js']:
    js=(p/name).read_text().replace("workletURL='motor.js?v=17'","workletURL=URL.createObjectURL(new Blob(["+json.dumps((p/'motor.js').read_text())+"],{type:'application/javascript'}))")
    html=html.replace(f'<script src="{name}"></script>','<script>'+js+'</script>')
Path('Tesla-Gas.html').write_text(html)
