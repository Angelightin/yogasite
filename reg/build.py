from pathlib import Path
import shutil,json,sys
root=Path(__file__).resolve().parents[1]
dest=Path(sys.argv[1]).resolve()
if dest.exists(): raise ValueError('Specify a new output directory')
dest.mkdir(parents=True)
engine=dest/'engine'
shutil.copytree(root/'reg/engine',engine,ignore=shutil.ignore_patterns('__pycache__'))
shutil.copytree(root/'reg/public',dest/'public')
shutil.copytree(root/'admin',dest/'admin')
for f in ['studio.js','studio-drafts.js','content.generated.js']:
    shutil.copyfile(root/'worker'/f,engine/f)
for f in ['app.js','style.css','studio-calendar.svg','studio-leaves.svg']:
    shutil.copyfile(root/'site'/f,dest/'public'/f)
shutil.copytree(root/'site/assets',dest/'public/assets')
# Reuse the validated CMS and renderer. PHP handles transport, sessions and files.
js=(root/'worker/runtime.js').read_text(encoding='utf8')
def between(a,b):
    return js[js.index(a):js.index(b,js.index(a))]
cms=js[:js.index('function headers(')] + between('function notFound','async function requireOwner') + between('function cleanRoute','async function readJson') + between('async function saveDoc','function getAsset') + between('async function cmsApi','async function routeRequest')
cms='\n'.join(line for line in cms.splitlines() if not any(x in line for x in ['requireOwner(', 'assertSameOrigin(', 'initializeDatabase(', 'uploadMedia(', 'readMedia(']))
(engine/'cms.js').write_text(cms,encoding='utf8')
shutil.copyfile(root/'reg/redirects.json',dest/'redirects.json')
for src,dst in [('apache.conf','.htaccess'),('php.ini','.user.ini')]:
    (dest/'public'/src).rename(dest/'public'/dst)
with (dest/'public/style.css').open('a',encoding='utf8') as css:
    css.write('\n@media(max-width:374px){.days{grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}.days button{min-width:0;padding-inline:1px}.team h1 em{font-size:min(1em,10.6vw)}}\n')
# Preserve a tab click made before the overview response arrives.
ui=dest/'admin/studio-ui.js'
source=ui.read_text(encoding='utf8')
marker="if (updateHash) history.replaceState(null,'','#'+tab);"
assert source.count(marker)==1
ui.write_bytes(source.replace(marker,marker+"\n  if (!app.data) return;").encode('utf-8'))
