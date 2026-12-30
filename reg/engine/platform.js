const structuredClone = x => JSON.parse(JSON.stringify(x));
const crypto = {randomUUID:()=>uuid4()};
const console = {error:(...a)=>logError(a.join(' '))};
const Intl = { DateTimeFormat: class {
  format(d) {
    const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
    return d.getUTCDate()+' '+months[d.getUTCMonth()]+' '+d.getUTCFullYear()+' г.';
  }
}};
class URL {
  constructor(input) {
    const m=/^https:\/\/([a-z0-9.-]+)(?::\d{1,5})?(?:[\/?#]|$)/i.exec(input);
    if(!m) throw Error('Invalid URL');
    this.hostname=m[1].toLowerCase();
  }
}
class URLSearchParams {
  constructor(values){this.data=values}
  get(key){return this.data[key]??null}
  toString(){
    const encode=s=>encodeURIComponent(s).replace(/%20/g,'+').replace(/[!'()~]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
    return Object.entries(this.data).map(([k,v])=>encode(k)+'='+encode(v)).join('&');
  }
}
class Statement {
  constructor(sql){this.sql=sql;this.args=[]}
  bind(...args){this.args=args;return this}
  execute(){return JSON.parse(query(this.sql,JSON.stringify(this.args)))}
  first(){return this.execute().results[0]??null}
  all(){return this.execute()}
  run(){return this.execute()}
}
const store={prepare:sql=>new Statement(sql),batch:commands=>commands.map(c=>c.execute())};
const storage={
  get(key){const v=store.prepare('SELECT value FROM settings WHERE key=?').bind(key).first();return v?JSON.parse(v.value):null},
  put(key,value){store.prepare('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)').bind(key,value).run()}
};
const env={DB:store,MEDIA:storage};
function htmlResponse(body,status=200){return {body,status,type:'text/html'}}
function json(data,status=200){return {body:JSON.stringify(data),status,type:'application/json'}}
function readJson(request){return request.data}
async function render({path,params,method,data}) {
  if(path.startsWith('/api/cms/')){
    return cmsApi({method,data},{pathname:path,searchParams:new URLSearchParams(params)},env);
  }
  if(path==='/sitemap.xml'){
    const studio=await studioCollections(env);
    const routes=new Set((await listDocs(env)).filter(d=>d.visible&&d.key.startsWith('/')).map(d=>d.key));
    for(const name of ['events','teachers','courses','reviews']){
      for(const item of studio[name].items){
        const route=name==='events'?eventPath(item):name==='teachers'?teacherPath(item):extraPath(name,item);
        if(item.deleted||item.hidden) routes.delete(route);
        else if(studio[name].committed) routes.add(route);
      }
    }
    const items=[...routes].filter(r=>!readRow(env,r)?.deleted_at).map(r=>'<url><loc>https://yogastudio96.ru'+escapeHtml(r)+'</loc></url>');
    return {type:'application/xml',status:200,body:'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+items.join('')+'</urlset>'};
  }
  return htmlResponse(await contentPage(env,path));
}
function start(payload) {
  render(JSON.parse(payload)).then(res=>finish(JSON.stringify(res))).catch(e=>{
    if(!(e instanceof HttpError)) logError(String(e)+' '+e.stack);
    const status=e instanceof HttpError?e.status:500;
    finish(JSON.stringify(json({error:status===500?'Ошибка при работе с редактором.':e.message},status)));
  });
}
