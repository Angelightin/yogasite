const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const MAX_DRAFT_BYTES = 280000;
const MAX_UPLOAD = 5 * 1024 * 1024;
const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const NO_STORE = 'private, no-store';
const GROUPS = ['Страницы студии','Занятия и расписание','Преподаватели и отзывы','О йоге и материалы','Архивы и категории'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[char]);
}

function headers(type, cache = NO_STORE) {
  return {
    'content-type': type, 'cache-control': cache,
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options':'SAMEORIGIN',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https:; font-src 'self'; frame-src 'self' https://yandex.ru https://maps.yandex.ru; frame-ancestors 'self'; connect-src 'self'; form-action 'self' mailto:; object-src 'none'; base-uri 'none'"
  };
}

function htmlResponse(html, status = 200) {
  return new Response(html, { status, headers:headers('text/html; charset=utf-8') });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {status, headers:headers('application/json; charset=utf-8')});
}

function notFound() {
  return new HttpError(404, 'Страница не найдена.');
}

async function requireOwner(request, env) {
  if (!await owner(request, env)) throw new HttpError(403, 'Войдите в панель управления сайтом.');
}

function assertSameOrigin(request, url) {
  if (request.headers.get('origin') !== url.origin) {
    throw new HttpError(403, 'Откройте редактор на основном адресе сайта.');
  }
}

function cleanRoute(path) {
  let route;
  try { route = decodeURIComponent(path); } catch { return ''; }
  if (route === '/index.html' || route === '/index' || route === '/index/') return '/';
  return route.replace(/\/$/, '').replace(/\.html$/i,'') || '/';
}

function safeValue(raw, kind) {
  if (typeof raw !== 'string') throw new HttpError(400, 'Ожидалось текстовое значение поля.');
  if (kind === 'text') {
    if (raw.length > 20000) throw new HttpError(400, 'Один текстовый фрагмент может содержать до 20 000 символов.');
    return raw;
  }
  const value = raw.trim();
  if (kind === 'color' && /^#[0-9a-f]{6}$/i.test(value)) return value;
  if (kind === 'number' && /^\d{2,3}$/.test(value) && Number(value) >= 24 && Number(value) <= 360) return value;
  if (kind === 'form-url') {
    if (/^mailto:[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) return value;
    throw new HttpError(400, 'Для формы укажите адрес в формате mailto:почта.');
  }
  if (['url','image','embed'].includes(kind)) {
    if (!value) return '';
    if (value.length > 1600 || /[\s\u0000-\u001f\\]/.test(value)) {
      throw new HttpError(400, 'Проверьте адрес. В нём не должно быть пробелов.');
    }
    const local = /^\/(?!\/)/.test(value);
    const pageLink = /^(?:#[-\w.:]+|mailto:|tel:)/i.test(value);
    let absolute;
    if (/^https:\/\//i.test(value)) {
      try { absolute = new URL(value); } catch { /* No URL to validate. */ }
    }
    if (kind === 'url' && (local || pageLink || absolute)) return value;
    if (kind === 'image' && (local || absolute)) return value;
    if (kind === 'embed' && ['yandex.ru','maps.yandex.ru'].includes(absolute?.hostname)) return value;
  }
  throw new HttpError(400, 'Проверьте формат значения поля.');
}

function baseState() {
  return {patch:{}, order:[], hidden:[], removedBlocks:[], collections:{}, custom:[], visible:true};
}

function baseDefinition(key, label) {
  return templates[key] || {
    key, label, kind:'page',
    blocks:[{id:'meta',label:'Название вкладки и описание',place:'head',groups:[], fields:[
      {id:'meta:title',label:'Заголовок вкладки',kind:'text',value:label,item:null},
      {id:'meta:description',label:'Описание для поиска',kind:'text',value:'',item:null}
    ]}]
  };
}

function fieldId(id, override) {
  return override ? id + '~' + override : id;
}

function readValue(state, id, fallback, override = '') {
  return state.patch[fieldId(id, override)] ?? state.patch[id] ?? fallback;
}

function collectionLayout(group, state) {
  return state.collections[group.id] || group.items.map(item => ({id:item.id,base:item.id}));
}

function normalize(payload, definition) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'Черновик имеет неверный формат.');
  }
  const cleaned = baseState();
  const blockIds = new Set(definition.blocks.map(b=>b.id));
  const fields = new Map(definition.blocks.flatMap(b=>b.fields).map(f=>[f.id,f]));
  const clip = (value, limit) => (typeof value === 'string' ? value.trim().slice(0,limit) : '');
  const allIds = new Set(blockIds);
  const copies = new Map();
  for (const {groups} of definition.blocks) {
    for (const group of groups) {
      const expected = new Set(group.items.map(i=>i.id));
      for (const id of expected) allIds.add(id);
      const layout = payload.collections?.[group.id];
      if (!Array.isArray(layout)) continue;
      const used = new Set();
      const items = [];
      for (const item of layout.slice(0, expected.size + 35)) {
        if (!item || !expected.has(item.base) || used.has(item.id)) continue;
        if (item.id !== item.base && !/^copy-[a-f0-9]{12}$/.test(item.id)) continue;
        if (item.id !== item.base) {
          if (copies.has(item.id)) continue;
          copies.set(item.id,item.base);
          allIds.add(item.id);
        }
        used.add(item.id);
        items.push({id:item.id,base:item.base});
      }
      for (const id of expected) if (!used.has(id)) items.push({id,base:id});
      cleaned.collections[group.id] = items;
    }
  }
  const isPage = definition.kind === 'page';
  if (Array.isArray(payload.custom) && ['page','header','footer'].includes(definition.kind)) {
    for (const raw of payload.custom.slice(0,40)) {
      if (!raw || !/^custom-[a-f0-9]{12}$/.test(raw.id) || allIds.has(raw.id)) continue;
      allIds.add(raw.id);
      cleaned.custom.push({
        id:raw.id, title:clip(raw.title,180), text:clip(raw.text,12000),
        image:isPage ? safeValue(clip(raw.image,1600),'image') : '',
        alt:clip(raw.alt,200), label:clip(raw.label,120),
        href:safeValue(clip(raw.href,1600),'url'),
        style:raw.style === 'warm' ? 'warm' : 'white'
      });
    }
  }
  if (Array.isArray(payload.order)) {
    cleaned.order = [...new Set(payload.order.filter(id=>allIds.has(id) && (blockIds.has(id) || id.startsWith('custom-'))))];
  }
  if (Array.isArray(payload.hidden)) cleaned.hidden = [...new Set(payload.hidden.filter(id=>allIds.has(id) && id!=='meta'))];
  if (Array.isArray(payload.removedBlocks)) {
    const removable=new Set([
      ...definition.blocks.filter(block=>['main','after'].includes(block.place)).map(block=>block.id),
      ...cleaned.custom.map(block=>block.id)
    ]);
    cleaned.removedBlocks=[...new Set(payload.removedBlocks.filter(id=>removable.has(id)))];
  }
  if (payload.patch && typeof payload.patch === 'object' && !Array.isArray(payload.patch)) {
    for (const [id,value] of Object.entries(payload.patch)) {
      const [base,copy,...rest] = id.split('~');
      const field = fields.get(base);
      if (!field || rest.length || (copy && copies.get(copy)!==field.item)) continue;
      cleaned.patch[id] = safeValue(value,field.kind);
    }
  }
  if (isPage) cleaned.visible = payload.visible !== false;
  return cleaned;
}

function renderNode(node, definition, state, preview, override = '') {
  const [type,tag,attrs,children,editable,item,groupId] = node;
  if (type === 't') {
    const changed = readValue(state,attrs,undefined,override);
    if (changed === undefined) return escapeHtml(tag);
    const lead = tag.match(/^\s*/)[0];
    const end = tag.match(/\s*$/)[0];
    return escapeHtml(lead + changed + end);
  }
  if (item && state.hidden.includes(override || item)) return '';
  const rendered = {...attrs};
  for (const [name,id] of Object.entries(editable || {})) {
    const value = readValue(state,id,undefined,override);
    if (value === undefined) continue;
    if (name === 'src' && !value) {
      delete rendered.src;
    } else rendered[name] = value;
  }
  if (item && preview) rendered['data-cms-item'] = override || item;
  const attributes = Object.entries(rendered).map(([name,value])=>value === null ? ' '+name : ' '+name+'="'+escapeHtml(value)+'"').join('');
  if (VOID.has(tag)) return '<'+tag+attributes+'>';
  let inner = '';
  if (tag === 'script' || tag === 'style') {
    inner = children.map(child=>child[1]).join('');
  } else if (groupId) {
    const group = definition.groups.find(g=>g.id === groupId);
    const itemNodes = new Map(children.filter(child=>child[5]).map(child=>[child[5],child]));
    let emitted = false;
    for (const child of children) {
      if (itemNodes.has(child[5])) {
        if (!emitted) {
          emitted = true;
          for (const entry of collectionLayout(group,state)) {
            inner += renderNode(itemNodes.get(entry.base),definition,state,preview,entry.id === entry.base ? '' : entry.id);
          }
        }
      } else inner += renderNode(child,definition,state,preview,override);
    }
  } else {
    inner = children.map(child=>renderNode(child,definition,state,preview,override)).join('');
  }
  return '<'+tag+attributes+'>'+inner+'</'+tag+'>';
}

function renderCustom(block, preview) {
  const marker = preview ? ' data-cms-block="'+block.id+'"' : '';
  const heading = block.title ? '<h2>'+escapeHtml(block.title)+'</h2>' : '';
  const text = block.text ? '<div class="readable">'+block.text.split('\n').filter(line=>line.trim()).map(line=>'<p>'+escapeHtml(line)+'</p>').join('')+'</div>' : '';
  const image = block.image ? '<img class="cms-added-image" src="'+escapeHtml(block.image)+'" alt="'+escapeHtml(block.alt)+'" loading="lazy">' : '';
  const action = block.href && block.label ? '<div class="page-actions"><a class="btn" href="'+escapeHtml(block.href)+'">'+escapeHtml(block.label)+'</a></div>' : '';
  return '<section class="homeband '+(block.style === 'warm' ? 'warm' : '')+'"'+marker+'><div class="wrap">'+heading+text+image+action+'</div></section>';
}

function renderedBlock(block,state,preview) {
  let output = renderNode(block.node,block,state,preview);
  if (preview && block.place !== 'head') {
    output = output.replace(/^<([a-z][a-z0-9-]*)/, '$& data-cms-block="'+block.id+'"');
  }
  return output;
}

function applyGlobal(block, state, preview) {
  const code = renderedBlock(block,state,preview);
  const links = state.custom.filter(c=>c.href && c.label && !state.hidden.includes(c.id) && !state.removedBlocks.includes(c.id))
    .map(c=>'<a href="'+escapeHtml(c.href)+'">'+escapeHtml(c.label)+'</a>').join('');
  if (!links) return code;
  if (block.place === 'header') {
    return code.replace(/(<div class="wrap menugrid">.*?)(<\/div><\/nav>)/s,'$1'+links+'$2');
  }
  return code.replace(/(<div class="wrap footlinks">.*?)(<\/div>)/s,'$1'+links+'$2');
}

function themeCss(state) {
  const fields = templates['@theme'].blocks[0].fields;
  const properties = fields.filter(f=>f.id!=='logo').map(f=>
    '--'+f.id+':'+readValue(state,f.id,f.value)+(f.kind === 'number' ? 'px' : ''));
  const logo = readValue(state,'logo',fields.find(f=>f.id==='logo').value);
  return ':root{'+properties.join(';')+'}'
    + '.btn{background:var(--accent);border-color:var(--accent)}.textlink{border-color:var(--accent)}'
    + '.mark{mask-image:url('+JSON.stringify(logo).replace(/</g,'\\3c ')+')}'
    + '.cms-added-image{display:block;max-height:620px;width:auto;margin-top:1.2rem;border-radius:0 36px 0 0}'
    + '[data-cms-item].cms-preview-selected,[data-cms-block].cms-preview-selected{outline:2px solid #2780ae;outline-offset:-2px}';
}

function defaultHead(title, description='') {
  return '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<title>'+escapeHtml(title)+'</title><meta name="description" content="'+escapeHtml(description)+'">'
    +'<link rel="icon" href="/assets/logo.svg"><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head>';
}

function renderPage(definition, states, preview = false, studio = null) {
  const {page,header,footer,theme} = states;
  const byId = new Map(definition.blocks.filter(block=>block.place==='main').map(b=>[b.id,b]));
  const custom = new Map(page.custom.map(b=>[b.id,b]));
  const order = [...new Set([...page.order,...byId.keys(),...custom.keys()])];
  const shown=id=>!page.hidden.includes(id) && !page.removedBlocks.includes(id);
  const body = studio?.main ?? order.filter(shown).map(id=>{
    if (studio?.replace.has(id)) return studio.replace.get(id);
    if (byId.has(id)) return renderedBlock(byId.get(id),page,preview);
    if (custom.has(id)) return renderCustom(custom.get(id),preview);
    return '';
  }).join('\n');
  const meta = definition.blocks.find(b=>b.place==='head');
  let head = meta?.node ? renderedBlock(meta,page,false) :
    defaultHead(page.patch['meta:title'] || definition.label,page.patch['meta:description']);
  if (studio?.label) head=head.replace(/<title>.*?<\/title>/s,()=>'<title>'+escapeHtml(studio.label)+' · Студия йоги</title>');
  head = head.replace('</head>','<style>'+themeCss(theme)+'</style></head>');
  const extra = definition.blocks.filter(b=>b.place==='after' && shown(b.id))
    .map(b=>renderedBlock(b,page,preview)).join('');
  return '<!doctype html><html lang="ru">'+head+'<body><a class="skip" href="#main">К содержанию</a>'
    +applyGlobal(templates['@header'].blocks[0],header,preview)
    +'<main id="main">'+body+'</main>'
    +applyGlobal(templates['@footer'].blocks[0],footer,preview)+extra+'</body></html>';
}

function db(env) {
  if (!env.DB) throw new HttpError(503,'Хранилище редактора временно недоступно.');
  return env.DB;
}

function readRow(env,key) {
  return db(env).prepare('SELECT * FROM cms_pages WHERE key = ?').bind(key).first();
}

function storedState(value) {
  return value ? {...baseState(),...JSON.parse(value)} : baseState();
}

function summary(key, definition, row) {
  return {
    key, label:row?.label || definition.label, kind:definition.kind,
    revision:row?.revision ?? 0, version:row?.live_version ?? null,
    updatedAt:row?.updated_at ?? null, publishedAt:row?.published_at ?? null,
    isNew:!templates[key], hasDraft: (row?.revision ?? 0) > (row?.live_version ?? 0),
    deleted:Boolean(row?.deleted_at),
    visible: !row?.deleted_at && (row?.live ? storedState(row.live).visible : Boolean(templates[key]))
  };
}

function group(key) {
  if (key.startsWith('@')) return 'Общие настройки';
  if (/^\/pages\/(programms|telesno|raspisanie|schedule|ceni|price|zapis)/.test(key)) return GROUPS[1];
  if (/^\/(teachers|pages\/(teacher|review))/.test(key)) return GROUPS[2];
  if (/^\/pages\/(article|novosti|yoga|o-joge|istoriya-yogi|poleznye|faq)/.test(key)) return GROUPS[3];
  if (/^\/pages\/(author|practice-type|content-type|ssylki)/.test(key)) return GROUPS[4];
  return GROUPS[0];
}

async function listDocs(env) {
  const {results} = await db(env).prepare('SELECT * FROM cms_pages').all();
  const records = new Map(results.map(row=>[row.key,row]));
  const keys = [...new Set([...Object.keys(templates),...records.keys()])];
  return keys.map(key=>{
    const row = records.get(key);
    return {...summary(key,baseDefinition(key,row?.label),row),group:group(key)};
  });
}

async function details(env,key) {
  if (!key) throw notFound();
  const row = await readRow(env,key);
  if (!row && !templates[key]) throw notFound();
  const info = baseDefinition(key,row?.label);
  const {results} = await db(env).prepare('SELECT version,published_at AS publishedAt FROM cms_history WHERE key=? ORDER BY version DESC LIMIT 35').bind(key).all();
  const blocks = info.blocks.map(({node,...block})=>block);
  return {...summary(key,info,row), blocks, state:storedState(row?.draft),
    history:templates[key] ? [...results,{version:0,publishedAt:null}] : results};
}

async function readJson(request) {
  const length = Number(request.headers.get('content-length') || 0);
  if (length > MAX_DRAFT_BYTES) throw new HttpError(413,'На странице слишком много изменений за один раз.');
  if (!request.headers.get('content-type')?.includes('application/json')) throw new HttpError(415,'Ожидался черновик страницы.');
  const raw = await request.text();
  if (raw.length > MAX_DRAFT_BYTES) throw new HttpError(413,'На странице слишком много изменений за один раз.');
  try { return JSON.parse(raw); } catch { throw new HttpError(400,'Не удалось прочитать черновик.'); }
}

async function saveDoc(env,key,input,publish) {
  const expected = input?.revision;
  if (!Number.isInteger(expected) || expected < 0) throw new HttpError(400,'Не указана версия открытого черновика.');
  const existing = await readRow(env,key);
  if (!existing && !templates[key]) throw notFound();
  if (existing?.deleted_at) throw new HttpError(409,'Страница в корзине. Восстановите её перед редактированием.');
  if ((existing?.revision ?? 0) !== expected) throw new HttpError(409,'Страница уже изменилась в другом окне. Обновите редактор.');
  const definition = baseDefinition(key,existing?.label);
  const patch = normalize(input.state,definition);
  const label = typeof input.label === 'string' && input.label.trim() ? input.label.trim().slice(0,160) : existing?.label || definition.label;
  const now = new Date().toISOString();
  const revision = expected + 1;
  const data = JSON.stringify(patch);
  const database = db(env);
  const commands = [];
  if (!existing) commands.push(database.prepare(
    'INSERT OR IGNORE INTO cms_pages (key,label,kind,draft,revision) VALUES (?,?,?,?,0)'
  ).bind(key,label,definition.kind,JSON.stringify(baseState())));
  if (publish) commands.push(database.prepare(
    'INSERT INTO cms_history (key,version,label,payload,published_at) SELECT key,?,?,?,? FROM cms_pages WHERE key=? AND revision=? AND deleted_at IS NULL'
  ).bind(revision,label,data,now,key,expected));
  const update = publish ?
    database.prepare('UPDATE cms_pages SET label=?,draft=?,live=?,revision=?,live_version=?,updated_at=?,published_at=? WHERE key=? AND revision=? AND deleted_at IS NULL')
      .bind(label,data,data,revision,revision,now,now,key,expected) :
    database.prepare('UPDATE cms_pages SET label=?,draft=?,revision=?,updated_at=? WHERE key=? AND revision=? AND deleted_at IS NULL')
      .bind(label,data,revision,now,key,expected);
  commands.push(update);
  const results = await database.batch(commands);
  if (!results.at(-1)?.meta?.changes) throw new HttpError(409,'Страница уже изменилась в другом окне. Обновите редактор.');
  return details(env,key);
}

async function newPage(env,input) {
  const slug = typeof input?.slug === 'string' ? input.slug.trim().toLowerCase() : '';
  const label = typeof input?.label === 'string' ? input.label.trim().slice(0,160) : '';
  if (!label || !SAFE_ID.test(slug)) throw new HttpError(400,'Укажите название и короткий адрес латиницей. Можно использовать цифры и дефис.');
  const key = '/pages/'+slug;
  if (templates[key]) throw new HttpError(409,'Такой адрес уже занят.');
  const state = baseState();
  const initial = 'custom-'+crypto.randomUUID().replace(/-/g,'').slice(0,12);
  state.custom = [{id:initial,title:label,text:'',image:'',alt:'',label:'',href:'',style:'white'}];
  state.order = [initial];
  const result = await db(env).prepare(
    'INSERT OR IGNORE INTO cms_pages (key,label,kind,draft,revision,updated_at) VALUES (?,?,?,?,1,?)'
  ).bind(key,label,'page',JSON.stringify(state),new Date().toISOString()).run();
  if (!result.meta.changes) throw new HttpError(409,'Такой адрес уже занят.');
  return details(env,key);
}

async function setPageTrash(env,key,input,remove) {
  const revision=input?.revision;
  if (!key || !Number.isInteger(revision) || revision<0) throw new HttpError(400,'Не указана открытая версия страницы.');
  const row=await readRow(env,key);
  if (!row && !templates[key]) throw notFound();
  const definition=baseDefinition(key,row?.label);
  if (definition.kind!=='page') throw new HttpError(400,'В корзину можно перенести только страницу.');
  if ((row?.revision ?? 0)!==revision) throw new HttpError(409,'Страница изменилась в другом окне. Обновите редактор.');
  if (Boolean(row?.deleted_at)===remove) return details(env,key);
  const store=db(env);
  const stamp=remove ? new Date().toISOString() : null;
  const change=row ? store.prepare('UPDATE cms_pages SET deleted_at=? WHERE key=? AND revision=? AND deleted_at IS ?')
    .bind(stamp,key,revision,row.deleted_at ?? null) : store.prepare(
      'INSERT OR IGNORE INTO cms_pages(key,label,kind,draft,revision,deleted_at) VALUES (?,?,?,?,0,?)'
    ).bind(key,definition.label,'page',JSON.stringify(baseState()),stamp);
  if (!(await change.run()).meta.changes) throw new HttpError(409,'Состояние страницы изменилось. Обновите редактор.');
  return details(env,key);
}

async function contentPage(env, key, draftKey = '', studioPreview = null) {
  let records = new Map();
  try {
    const {results} = await db(env).prepare('SELECT * FROM cms_pages WHERE key IN (?,?,?,?)')
      .bind(key,'@header','@footer','@theme').all();
    records = new Map(results.map(row=>[row.key,row]));
  } catch (error) {
    if (draftKey || !templates[key]) throw error;
    console.error('CMS public storage unavailable', error?.message);
  }
  const take = k=>storedState(records.get(k)?.[draftKey === k ? 'draft' : 'live']);
  const page = take(key);
  const row = records.get(key);
  let studio = studioPreview;
  try { if (!studio) studio=await studioCollections(env); }
  catch (error) { console.error('Studio content unavailable',error?.message); }
  const special=studio ? studioPage(key,studio) : null;
  const exists = Boolean(templates[key] || special?.record || row?.live || (draftKey===key && row));
  if (!exists || row?.deleted_at || special?.missing || (!draftKey && !page.visible)) throw notFound();
  let output = renderPage(baseDefinition(key,row?.label || special?.label),{
    page,header:take('@header'),footer:take('@footer'),theme:take('@theme')
  },Boolean(draftKey),special);
  if (studio) {
    const additions=extraSections(key,studio);
    if(additions)output=output.replace('<main id="main">',()=>'<main id="main">'+additions);
    output=applyStudioImages(output,studio.images.items);
  }
  if (key==='/' && env.MEDIA) {
    try {
      const urls=await env.MEDIA.get('home-banner','json');
      if (urls?.length) {
        const media=urls.map((url,i)=>url.endsWith('.mp4')
          ? '<video playsinline controls preload="none" aria-label="Видео студии" src="'+escapeHtml(url)+'"></video>'
          : '<img loading="'+(i?'lazy':'eager')+'" alt="Студия йоги, фото '+(i+1)+'" src="'+escapeHtml(url)+'">').join('');
        output=output.replace('<main id="main">',()=>'<main id="main"><div class="studio-cover">'+media+'</div>');
      }
    } catch (error) { console.error('Banner unavailable',error.message); }
  }
  if (key === '/pages/stranicy' && env.DB) {
    try {
      const {results} = await db(env).prepare('SELECT key,label,live,deleted_at FROM cms_pages WHERE (live IS NOT NULL OR deleted_at IS NOT NULL) AND kind=? ORDER BY label').bind('page').all();
      const entities=studio ? [
        ...visibleItems(studio.events.items).map(item=>({key:eventPath(item),label:item.title})),
        ...visibleItems(studio.teachers.items).map(item=>({key:teacherPath(item),label:item.name}))
      ].filter(item=>!templates[item.key]) : [];
      const trashed=results.filter(item=>item.deleted_at).map(item=>item.key);
      const links = [...results.filter(r=>!r.deleted_at && r.live && !templates[r.key] && storedState(r.live).visible),
        ...entities.filter(item=>!trashed.includes(item.key))]
        .map(r=>'<li><a href="'+escapeHtml(r.key)+'">'+escapeHtml(r.label)+'</a></li>').join('');
      const excluded=new Set(trashed);
      if (studio) {
        studio.events.items.filter(item=>item.hidden || item.deleted).forEach(item=>excluded.add(eventPath(item)));
        studio.teachers.items.filter(item=>item.hidden || item.deleted).forEach(item=>excluded.add(teacherPath(item)));
      }
      if (excluded.size) output=output.replace(/<li><a[^>]*href="([^"]+)"[^>]*>[^<]*<\/a><\/li>/g,
        (match,url)=>excluded.has(cleanRoute(url)) ? '' : match);
      if (links) output = output.replace('</main>',()=>'<section class="wrap page-section"><h2>Дополнительные страницы</h2><ul class="directory-links">'+links+'</ul></section></main>');
    } catch (error) {
      console.error('CMS directory storage unavailable', error?.message);
    }
  }
  return output;
}

function getAsset(path) {
  const file = assets[path];
  if (!file) return null;
  const decoded = atob(file[1]);
  const bytes = Uint8Array.from(decoded, char=>char.charCodeAt(0));
  return new Response(bytes,{headers:headers(file[0],path.startsWith('/assets/') ? 'public, max-age=86400' : NO_STORE)});
}

function detectFile(bytes) {
  const prefix = String.fromCharCode(...bytes.slice(0,16));
  if (bytes[0]===137 && prefix.slice(1,4) === 'PNG' && bytes[4]===13 && bytes[5]===10) return ['png','image/png'];
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return ['jpg','image/jpeg'];
  if (prefix.startsWith('RIFF') && prefix.slice(8,12)==='WEBP') return ['webp','image/webp'];
  if (/^GIF8[79]a/.test(prefix)) return ['gif','image/gif'];
  if (prefix.startsWith('%PDF-')) return ['pdf','application/pdf'];
  return null;
}

async function readMedia(env) {
  const {keys}=await env.MEDIA.list({limit:100});
  return keys.filter(k=>k.name!=="home-banner" && k.metadata?.updatedAt).map(({name,metadata})=>({url:'/media/'+name,...metadata}))
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}

async function uploadMedia(request,env,banner=false) {
  const limit=banner ? 20*1024*1024 : MAX_UPLOAD;
  if (Number(request.headers.get('content-length')) > limit + 30000) throw new HttpError(413,'Максимальный размер файла — '+(limit/1048576)+' МБ.');
  const file = (await request.formData()).get('file');
  if (!(file instanceof File) || !file.size || file.size > limit) {
    throw new HttpError(400,'Выберите файл размером до '+(limit/1048576)+' МБ.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mp4=banner && file.type==='video/mp4' && bytes.length>24 &&
    /^ftyp(?:isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV)/.test(String.fromCharCode(...bytes.slice(4,12)));
  const detected=mp4 ? ['mp4','video/mp4'] : detectFile(bytes);
  if(banner && (!detected || detected[0]==='pdf')) throw new HttpError(415,'Выберите JPEG, PNG, GIF, WebP или видео MP4.');
  if (!detected) throw new HttpError(415,'Поддерживаются JPEG, PNG, WebP, GIF и PDF.');
  const [extension,type] = detected;
  const key = crypto.randomUUID()+'.'+extension;
  const name = file.name.replace(/[\u0000-\u001f]/g,'').slice(0,140) || key;
  await env.MEDIA.put(key,bytes.buffer,{metadata:{name,type,size:file.size,updatedAt:new Date().toISOString()}});
  return {url:'/media/'+key,name,type,size:file.size};
}

async function publicMedia(path,env,request) {
  const key = path.slice('/media/'.length);
  if (!/^[a-f0-9-]{36}\.(?:png|jpg|webp|gif|pdf|mp4)$/.test(key)) throw notFound();
  const {value,metadata} = await env.MEDIA.getWithMetadata(key,'stream');
  if (!value) throw notFound();
  const type = metadata?.type || 'application/octet-stream';
  const properties = headers(type,'public, max-age=86400');
  if(type==='video/mp4'){
    const size=metadata.size;
    properties['accept-ranges']='bytes';
    properties['content-length']=String(size);
    const range=/^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')||'');
    if(range && (range[1]||range[2])){
      const start=range[1]?Number(range[1]):Math.max(0,size-Number(range[2]));
      const end=range[1]&&range[2]?Math.min(size-1,Number(range[2])):size-1;
      if(start>end) return new Response(null,{status:416,headers:{'content-range':'bytes */'+size}});
      properties['content-range']='bytes '+start+'-'+end+'/'+size;
      properties['content-length']=String(end-start+1);
      const data=await new Response(value).arrayBuffer();
      return new Response(data.slice(start,end+1),{status:206,headers:properties});
    }
  }
  if (type === 'application/pdf') properties['content-disposition']='attachment';
  return new Response(value,{headers:properties});
}

async function cmsApi(request, url, env) {
  await requireOwner(request,env);
  const route = url.pathname;
  const key = url.searchParams.get('key');
  const read = request.method === 'GET';
  if (!read) assertSameOrigin(request,url);
  await initializeDatabase(db(env));
  if((route==='/api/cms/banner-upload'||route==='/api/cms/review-upload') && request.method==='POST') return json(await uploadMedia(request,env,true),201);
  if(route==='/api/cms/banner'){
    if(read) return json({urls:await env.MEDIA.get('home-banner','json')||[]});
    if(request.method==='POST'){
      const {urls}=await readJson(request);
      if(!Array.isArray(urls)||urls.length>30||urls.some(u=>typeof u!=='string'||!/^\/media\/[a-f0-9-]{36}\.(?:png|jpg|webp|gif|mp4)$/.test(u)))
        throw new HttpError(400,'Выберите до 30 файлов для баннера.');
      await env.MEDIA.put('home-banner',JSON.stringify(urls));
      return json({urls});
    }
  }
  if (route.startsWith('/api/cms/studio/')) return studioApi(request,url,env);
  if (read && route === '/api/cms/list') return json(await listDocs(env));
  if (read && route === '/api/cms/doc') return json(await details(env,key));
  if (read && route === '/api/cms/history') {
    const version = Number(url.searchParams.get('version'));
    if (version === 0 && templates[key]) return json({state:baseState(),label:templates[key].label});
    const old = await db(env).prepare('SELECT payload,label FROM cms_history WHERE key=? AND version=?').bind(key,version).first();
    if (!old) throw notFound();
    return json({state:storedState(old.payload),label:old.label});
  }
  if (read && route === '/api/cms/preview') {
    if (!key) throw notFound();
    return htmlResponse(await contentPage(env,key.startsWith('@') ? '/' : key,key));
  }
  if (read && route === '/api/cms/media') return json(await readMedia(env));
  if (request.method === 'POST' && route === '/api/cms/media') return json(await uploadMedia(request,env),201);
  if (request.method === 'POST' && route === '/api/cms/new') return json(await newPage(env,await readJson(request)),201);
  if (request.method === 'POST' && ['/api/cms/trash-page','/api/cms/restore-page'].includes(route)) {
    return json(await setPageTrash(env,key,await readJson(request),route.endsWith('/trash-page')));
  }
  if (request.method === 'POST' && ['/api/cms/save','/api/cms/publish'].includes(route)) {
    return json(await saveDoc(env,key,await readJson(request),route.endsWith('/publish')));
  }
  throw notFound();
}

async function routeRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path.startsWith('/api/cms/')) return cmsApi(request,url,env);
  if (path === '/admin/login' || path === '/admin/logout') return adminAccess(request,url,env);
  if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{allow:'GET, HEAD'}});
  if (path === '/admin' || path === '/admin/' || path === '/admin/advanced' || path === '/admin/advanced/') {
    const file=path.startsWith('/admin/advanced') ? '/admin/advanced.html' : '/admin/index.html';
    return await owner(request,env) ? getAsset(file) : adminRedirect('/admin/login?next='+encodeURIComponent(path));
  }
  if (path.startsWith('/admin/')) {
    await requireOwner(request,env);
    return getAsset(path) || htmlResponse('Файл не найден.',404);
  }
  if (path.startsWith('/media/')) return publicMedia(path,env,request);
  if (path === '/studio-leaves.svg' || path === '/studio-calendar.svg' || path === '/style.css' || path === '/app.js' || path.startsWith('/assets/')) return env.ASSETS.fetch(request);
  await initializeDatabase(db(env));
  return htmlResponse(await contentPage(env,cleanRoute(path)));
}

export default {
  async fetch(request,env) {
    try {
      const response = await routeRequest(request,env);
      return request.method === 'HEAD' ? new Response(null,{status:response.status,headers:response.headers}) : response;
    } catch (error) {
      if (!(error instanceof HttpError)) console.error(error?.stack || error);
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : 'Сервис временно недоступен. Повторите попытку.';
      if (new URL(request.url).pathname.startsWith('/api/')) return json({error:message},status);
      return htmlResponse('<!doctype html><html lang="ru">'+defaultHead(message)
        +'<body><main class="wrap homeband"><h1>'+escapeHtml(message)+'</h1><p><a class="textlink" href="/">Вернуться на главную</a></p></main></body></html>',status);
    }
  }
};

