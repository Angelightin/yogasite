const draftConflict = () => new HttpError(409,'Запись изменилась в другом окне. Обновите список перед сохранением.');
const storedBaseline = item => item ? JSON.stringify(item) : null;

function studioItemKey(name,item) {
  return name==='images' ? item.from : item.id;
}

function readStudioDraft(env,name,key) {
  return db(env).prepare('SELECT * FROM studio_drafts WHERE collection=? AND item_key=?').bind(name,key).first();
}

function draftResponse(row) {
  return {collection:row.collection,key:row.item_key,token:row.token,item:JSON.parse(row.payload)};
}

async function listStudioDrafts(env) {
  const {results}=await db(env).prepare('SELECT collection,item_key,payload,token FROM studio_drafts ORDER BY updated_at DESC').all();
  return results.map(draftResponse);
}

function studioDraftName(input) {
  if (!STUDIO_NAMES.includes(input)) throw notFound();
  return input;
}

function draftTarget(name,input) {
  if (name==='images') return safeValue(fieldText(input.from,1600,true),'image');
  return typeof input.id==='string' && /^[a-z0-9-]{1,90}$/.test(input.id) ? input.id : '';
}

function newDraftKey(name,key) {
  const prefix={events:'event',teachers:'teacher',schedule:'lesson',courses:'course',reviews:'review'}[name];
  if (!key || !new RegExp('^'+prefix+'-[a-f0-9]{14}$').test(key)) {
    throw new HttpError(400,'Не удалось создать черновик. Откройте форму ещё раз.');
  }
  return key;
}

async function saveStudioDraft(env,input) {
  const name=studioDraftName(input?.collection);
  const target=draftTarget(name,input);
  const key=target || newDraftKey(name,input.newKey);
  const store=db(env);
  const row=await store.prepare('SELECT collection,payload,revision FROM studio_content WHERE collection=?').bind(name).first();
  const live=studioState(row,name);
  const existing=live.items.find(item=>studioItemKey(name,item)===key);
  const saved=await readStudioDraft(env,name,key);
  const etag=input.draftToken || '';
  if (etag !== (saved?.token || '') || (!saved && input.revision !== live.revision)) throw draftConflict();
  if (existing?.deleted || (name!=='images' && target && !existing && !saved)) throw notFound();
  const token=crypto.randomUUID();
  const instant=new Date().toISOString();
  let item;
  if (name==='images') {
    item={from:key,to:safeValue(fieldText(input.to,1600),'image')};
    const updated=live.items.filter(entry=>entry.from!==key);
    if (item.to && item.to!==key && resolveStudioImage(key,[...updated,item])===key) {
      throw new HttpError(400,'Эти замены образуют цикл. Выберите другой файл.');
    }
  } else {
    if (!input.item || typeof input.item!=='object') throw new HttpError(400,'Проверьте поля и попробуйте ещё раз.');
    item=studioRecord(name,input.item,existing,key,true);
  }
  const payload=JSON.stringify(item);
  const result=saved ? await store.prepare(
    'UPDATE studio_drafts SET payload=?,token=?,updated_at=? WHERE collection=? AND item_key=? AND token=?'
  ).bind(payload,token,instant,name,key,saved.token).run() : await store.prepare(
    'INSERT OR IGNORE INTO studio_drafts(collection,item_key,payload,baseline,token,updated_at) VALUES (?,?,?,?,?,?)'
  ).bind(name,key,payload,storedBaseline(existing),token,instant).run();
  if (!result.meta.changes) throw draftConflict();
  return {collection:name,key,item,token};
}

async function dismissStudioDraft(env,input) {
  const name=studioDraftName(input?.collection);
  const key=draftTarget(name,input);
  if (!key || typeof input.draftToken!=='string') throw notFound();
  const write=await db(env).prepare('DELETE FROM studio_drafts WHERE collection=? AND item_key=? AND token=?')
    .bind(name,key,input.draftToken).run();
  if (!write.meta.changes) throw draftConflict();
  return {ok:true};
}

async function studioDraftPreview(env,url) {
  const name=studioDraftName(url.searchParams.get('collection'));
  const key=url.searchParams.get('id');
  const draft=key && await readStudioDraft(env,name,key);
  if (!draft) throw notFound();
  const studio=await studioCollections(env);
  const item=JSON.parse(draft.payload);
  const collection=studio[name];
  collection.items=collection.items.filter(entry=>studioItemKey(name,entry)!==key);
  collection.committed=true;
  let page;
  if (name==='images') {
    if (item.to && item.to!==item.from) collection.items.push(item);
    const chosen=cleanRoute(url.searchParams.get('page') || '/');
    page=chosen.startsWith('/') ? chosen : '/';
  } else {
    const draftItem={...item,hidden:false,deleted:false};
    if (name==='teachers') {
      draftItem.name ||= 'Новый преподаватель';
      page=teacherPath(draftItem);
    } else {
      draftItem.title ||= 'Без названия';
      if (name==='events') page=eventPath(draftItem);
      else if(name==='courses'||name==='reviews') page=extraPath(name,draftItem);
      else {
        page='/pages/raspisanie';
        collection.previewDay=draftItem.day;
      }
    }
    collection.items.push(draftItem);
  }
  const output=await contentPage(env,page,'',studio);
  return htmlResponse(output.replace(/<body(\s[^>]*)?>/i,match=>match+
    '<div style="background:#e8f4fa;color:#124463;padding:12px 5%;font:600 16px/1.5 Arial,sans-serif">Предпросмотр черновика</div>'));
}
