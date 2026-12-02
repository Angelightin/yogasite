'use strict';

const $ = id => document.getElementById(id);
const app = {docs:[], doc:null, block:null, item:null, dirty:false, busy:false, preview:false, mobile:false, pageTrash:false, blockTrash:false};
let noticeTimer;
let loadSequence = 0;

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name,value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined) node.setAttribute(name,String(value));
  }
  node.append(...children.filter(child=>child!==null && child!==undefined));
  return node;
}

function button(label, action, attributes = {}) {
  const node = element('button',{type:'button',class:'button subtle compact',...attributes},label);
  node.addEventListener('click',action);
  return node;
}

function notify(text, error = false) {
  const panel = $('notification');
  panel.textContent = text;
  panel.classList.toggle('error',error);
  panel.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(()=>{panel.hidden=true;},error ? 8000 : 3600);
}

async function api(path, args = {}) {
  const response = await fetch('/api/cms/'+path,{
    ...args, headers:{accept:'application/json',...args.headers}
  });
  const result = await response.json().catch(()=>({error:'Не удалось получить ответ редактора.'}));
  if (!response.ok) throw new Error(result.error || 'Не удалось сохранить изменения.');
  return result;
}

function post(path,payload) {
  return api(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
}

function encoded(key) {
  return '?key='+encodeURIComponent(key);
}

function keyOf(doc) {
  return doc.kind === 'page' ? doc.key : '/';
}

function dirty(mark = true) {
  app.dirty = mark;
  renderStatus();
}

function setBusy(next) {
  app.busy = next;
  document.querySelector('.edit-panel').inert = next;
  $('page-list').inert = next;
  $('show-settings').disabled = next;
  $('show-history').disabled = next;
  $('new-page').disabled = next;
  renderStatus();
}

function selectedSummary(doc) {
  if (doc.deleted) return 'Страница в корзине';
  if (app.dirty) return 'Есть несохранённые изменения';
  if (!doc.visible && doc.kind === 'page') return doc.isNew && doc.version === null ? 'Новая страница · черновик' : 'Страница скрыта';
  if (doc.hasDraft) return 'Черновик сохранён';
  return doc.version ? 'Опубликовано' : 'Опубликованный сайт';
}

function renderStatus() {
  if (!app.doc) return;
  $('page-status').textContent = app.busy ? 'Сохраняем изменения…' : selectedSummary(app.doc);
  $('page-title').textContent = app.doc.label;
  const doc=app.doc;
  for (const id of ['show-settings','show-history','toggle-preview','save-draft','publish']) $(id).hidden=doc.deleted;
  const trash=$('trash-page');
  trash.hidden=doc.kind!=='page';
  trash.disabled=app.busy;
  trash.textContent=doc.deleted?'Восстановить страницу':'Удалить страницу';
  trash.classList.toggle('danger',!doc.deleted);
  $('save-draft').disabled = app.busy || !app.dirty;
  $('publish').disabled = app.busy || !(app.dirty || doc.hasDraft);
}

function renderSidebar() {
  const query = $('find-page').value.trim().toLowerCase();
  const toggle=$('page-trash');
  toggle.textContent=app.pageTrash?'Вернуться к страницам':'Корзина страниц';
  toggle.setAttribute('aria-pressed',String(app.pageTrash));
  const candidates = app.docs.filter(item=>item.deleted===app.pageTrash && (item.label+' '+item.key).toLowerCase().includes(query));
  const order = ['Общие настройки','Страницы студии','Занятия и расписание','Преподаватели и отзывы','О йоге и материалы','Архивы и категории'];
  const content = [];
  for (const group of order) {
    const pages = candidates.filter(item=>item.group===group);
    if (!pages.length) continue;
    content.push(element('p',{class:'nav-group'},group));
    for (const doc of pages) {
      content.push(button(doc.label,()=>openDoc(doc.key),{
        class:'page-link','aria-current':doc.key===app.doc?.key ? 'true' : null,
        title:doc.key.startsWith('@') ? null : doc.key
      }));
    }
  }
  $('page-list').replaceChildren(...(content.length ? content : [element('p',{class:'muted list-empty'},app.pageTrash?'В корзине нет страниц.':'Страницы не найдены.')]));
}

function updateList(doc) {
  const index = app.docs.findIndex(item=>item.key===doc.key);
  if (index >= 0) app.docs[index] = {...app.docs[index],...doc};
  else app.docs.push({...doc,group:'Страницы студии'});
  renderSidebar();
}

function dismissUnsaved() {
  return !app.dirty || window.confirm('Перейти без сохранения изменений?');
}

function getBlocks(includeRemoved=false) {
  const doc = app.doc;
  const originals = doc.blocks.map(block=>({...block,custom:false}));
  const extras = doc.state.custom.map(block=>({
    id:block.id, label:block.title || block.label || 'Новый блок', place:'main', custom:true
  }));
  const items = new Map([...originals,...extras].map(block=>[block.id,block]));
  const order = [...new Set([...doc.state.order,...items.keys()])];
  return order.filter(id=>items.has(id) && (includeRemoved || !doc.state.removedBlocks.includes(id))).map(id=>items.get(id));
}

function visibleBlock(id) {
  return !app.doc.state.hidden.includes(id);
}

function setHidden(id) {
  const hidden = app.doc.state.hidden;
  app.doc.state.hidden = hidden.includes(id) ? hidden.filter(value=>value!==id) : [...hidden,id];
  dirty();
}

function selectedBlock() {
  return getBlocks().find(block=>block.id===app.block);
}

function chooseBlock(id, item = null) {
  app.block = id;
  app.item = item;
  $('find-field').value = '';
  renderBlocks();
  renderFields();
  highlightPreview();
}

function loaded(doc, keepBlock=false) {
  app.doc = doc;
  app.blockTrash = false;
  $('editor-top').hidden = false;
  $('editor-columns').hidden = doc.deleted;
  $('empty-view').hidden = true;
  $('trash-state').hidden = !doc.deleted;
  $('page-path').textContent = doc.kind === 'page' ? keyOf(doc) : 'Общие настройки сайта';
  $('add-block').hidden = doc.kind === 'theme';
  $('add-block').textContent = doc.kind === 'page' ? 'Добавить блок' : 'Добавить ссылку';
  if (!keepBlock || !selectedBlock()) {
    app.block = getBlocks().find(b=>b.place==='main')?.id || getBlocks()[0]?.id;
    app.item = null;
  }
  dirty(false);
  updateList(doc);
  renderBlocks();
  renderFields();
  if (app.preview && !doc.deleted) refreshPreview(false);
}

async function openDoc(key, force=false) {
  if (app.busy || (!force && (app.doc?.key===key || !dismissUnsaved()))) return;
  const sequence = ++loadSequence;
  try {
    const doc = await api('doc'+encoded(key));
    if (sequence !== loadSequence) return;
    loaded(doc);
    history.replaceState(null,'','#'+encodeURIComponent(key));
  } catch (error) {
    notify(error.message,true);
  }
}

function shift(items,id,delta) {
  const index = items.findIndex(item=>(typeof item === 'string' ? item : item.id)===id);
  if (index < 0 || !items[index+delta]) return items;
  const next = [...items];
  [next[index],next[index+delta]] = [next[index+delta],next[index]];
  return next;
}

function moveBlock(id,delta) {
  const slots = getBlocks(true).filter(block=>block.place==='main').map(block=>block.id);
  const removed = app.doc.state.removedBlocks;
  const reordered=shift(slots.filter(id=>!removed.includes(id)),id,delta);
  let index=0;
  app.doc.state.order=slots.map(id=>removed.includes(id)?id:reordered[index++]);
  dirty();
  renderBlocks();
}

function moveBlockToTrash(block) {
  if (!window.confirm('Перенести этот блок в корзину? Изменение появится на сайте после публикации.')) return;
  app.doc.state.removedBlocks.push(block.id);
  if (app.block===block.id) {
    app.block=getBlocks().find(item=>item.place==='main')?.id || getBlocks()[0]?.id;
    app.item=null;
  }
  dirty();
  renderBlocks();
  renderFields();
}

function restoreBlock(block) {
  app.doc.state.removedBlocks=app.doc.state.removedBlocks.filter(id=>id!==block.id);
  app.blockTrash=false;
  dirty();
  chooseBlock(block.id);
}

function renderBlocks() {
  const toggle=$('block-trash');
  toggle.textContent=app.blockTrash?'Вернуться к блокам':'Корзина блоков';
  toggle.setAttribute('aria-pressed',String(app.blockTrash));
  toggle.hidden=app.doc.kind==='theme';
  $('fields-panel').hidden=app.blockTrash;
  if (app.blockTrash) {
    const removed=getBlocks(true).filter(block=>app.doc.state.removedBlocks.includes(block.id));
    const rows=removed.map(block=>element('div',{class:'block-row'},
      element('span',{class:'block-link'},block.label),
      button('Восстановить',()=>restoreBlock(block),{'aria-label':'Восстановить блок'})));
    $('blocks').replaceChildren(...(rows.length?rows:[element('p',{class:'muted list-empty'},'В корзине нет блоков.')]));
    return;
  }
  const blocks = getBlocks();
  const display = [...blocks.filter(block=>block.place==='main'),...blocks.filter(block=>block.place!=='main')];
  $('blocks').replaceChildren(...display.map(block=>{
    const active = app.block === block.id;
    const link = button(block.label,()=>chooseBlock(block.id),{
      class:'block-link'+(visibleBlock(block.id) ? '' : ' is-hidden'),'aria-current':active ? 'true' : null
    });
    const controls = [];
    if (block.place==='main' && app.doc.kind==='page') {
      controls.push(button('↑',()=>moveBlock(block.id,-1),{'aria-label':'Поднять блок',title:'Поднять блок'}));
      controls.push(button('↓',()=>moveBlock(block.id,1),{'aria-label':'Опустить блок',title:'Опустить блок'}));
    }
    if (block.place==='main' || block.place==='after') {
      const shown = visibleBlock(block.id);
      controls.push(button(shown ? 'Скрыть' : 'Вернуть',()=>{
        setHidden(block.id);
        renderBlocks();
      },{'aria-label':shown ? 'Скрыть блок' : 'Показать блок'}));
    }
    if (block.custom || block.place==='main' || block.place==='after') {
      controls.push(button('Удалить',()=>moveBlockToTrash(block),
        {class:'button subtle compact danger','aria-label':'Удалить блок'}));
    }
    return element('div',{class:'block-row'},link,element('div',{class:'block-control'},...controls));
  }));
}

function id(prefix) {
  return prefix+crypto.randomUUID().replace(/-/g,'').slice(0,12);
}

function addBlock() {
  const customId = id('custom-');
  const isPage = app.doc.kind==='page';
  app.doc.state.custom.push({
    id:customId,title:isPage?'Новый блок':'',text:'',image:'',alt:'',
    label:isPage?'':'Новая ссылка',href:'',style:'white'
  });
  app.doc.state.order.push(customId);
  dirty();
  chooseBlock(customId);
}

function getGroupLayout(group) {
  return app.doc.state.collections[group.id] || group.items.map(item=>({id:item.id,base:item.id}));
}

function groupItem(group,layout,entry) {
  const base = group.items.find(item=>item.id===entry.base);
  const title = base?.label || 'Элемент';
  const display = entry.id===entry.base ? title : title+' · копия';
  const active = app.item?.id === entry.id;
  const shown = visibleBlock(entry.id);
  const controls = [
    button('↑',()=>changeLayout(group,shift(layout,entry.id,-1)),{'aria-label':'Поднять элемент'}),
    button('↓',()=>changeLayout(group,shift(layout,entry.id,1)),{'aria-label':'Опустить элемент'}),
    button(shown?'Скрыть':'Вернуть',()=>{setHidden(entry.id);renderFields();})
  ];
  if (entry.id===entry.base) {
    controls.push(button('Создать копию',()=>{
      const copy={id:id('copy-'),base:entry.base};
      const next = [...layout];
      next.splice(next.findIndex(item=>item.id===entry.id)+1,0,copy);
      app.item=copy;
      changeLayout(group,next);
    }));
  } else {
    controls.push(button('Удалить',()=>{
      if (app.item?.id===entry.id) app.item=null;
      changeLayout(group,layout.filter(item=>item.id!==entry.id));
    },{class:'button subtle compact danger'}));
  }
  return element('div',{class:'item-entry'},
    button(display,()=>chooseBlock(app.block,entry),{class:'item-link'+(shown?'':' is-hidden'),'aria-current':active?'true':null}),
    ...controls);
}

function changeLayout(group,layout) {
  app.doc.state.collections[group.id] = layout;
  dirty();
  renderFields();
}

function fieldValue(field, copy = '') {
  const suffix = copy && copy!==field.item ? '~'+copy : '';
  return app.doc.state.patch[field.id+suffix] ?? app.doc.state.patch[field.id] ?? field.value;
}

function fieldEditor(label,kind,value,onInput,hint='') {
  const controlId = id('field-');
  const multiline = kind==='text' && (value.length > 65 || value.includes('\n') || label==='Текст блока');
  const attrs = {id:controlId,name:controlId};
  let control;
  const wrap = element('div',{class:'field-row'},element('label',{for:controlId},label));
  if (kind==='choice') {
    control = element('select',attrs,element('option',{value:'white'},'Белый фон'),element('option',{value:'warm'},'Тёплый фон'));
  } else if (multiline) {
    const rows=Math.min(8,Math.max(3,Math.ceil(value.length/90)));
    control=element('textarea',{...attrs,rows});
  } else {
    const type = kind==='number' ? 'number' : 'text';
    control = element('input',{...attrs,type});
    if (kind==='number') {control.min='24';control.max='360';}
  }
  control.value = value;
  control.addEventListener('input',()=>{onInput(control.value);dirty();});
  if (kind==='color') {
    const paint = element('input',{type:'color',value,'aria-label':'Выбрать цвет'});
    paint.addEventListener('input',()=>{control.value=paint.value;onInput(paint.value);dirty();});
    control.addEventListener('input',()=>{if (/^#[0-9a-f]{6}$/i.test(control.value))paint.value=control.value;});
    wrap.append(element('div',{class:'swatch'},paint,control));
  } else if (kind==='image' || kind==='url') {
    wrap.append(element('div',{class:'media-input'},control,button('Выбрать файл',()=>media(file=>{
      control.value=file.url;onInput(file.url);dirty();
    },kind==='image'))));
  } else wrap.append(control);
  if (hint) wrap.append(element('p',{class:'hint'},hint));
  return wrap;
}

function renderFields() {
  const selected = selectedBlock();
  const output = $('fields');
  const query = $('find-field').value.trim().toLowerCase();
  if (!selected) {
    $('fields-heading').textContent='Поля блока';
    output.replaceChildren(element('p',{class:'muted'},'Добавьте блок, чтобы наполнить страницу.'));
    return;
  }
  $('fields-heading').textContent=selected.label;
  if (selected.custom) {
    const block=app.doc.state.custom.find(b=>b.id===selected.id);
    const isPage = app.doc.kind==='page';
    const specs=isPage ? [
      ['title','Заголовок','text'],['text','Текст блока','text'],['image','Изображение','image'],
      ['alt','Описание изображения','text'],['label','Текст кнопки','text'],['href','Адрес кнопки','url'],
      ['style','Фон','choice']
    ] : [['label','Текст ссылки','text'],['href','Адрес ссылки','url']];
    output.replaceChildren(...specs.filter(([key,label])=>(label+' '+block[key]).toLowerCase().includes(query))
      .map(([key,label,kind])=>fieldEditor(label,kind,block[key],value=>{
        block[key]=value;
        if (['title','label'].includes(key)) renderBlocks();
      })));
    return;
  }
  const children=[];
  if (!query) {
    for (const group of selected.groups) {
      const layout=getGroupLayout(group);
      const list=element('details',{class:'group-wrap',open:app.item && layout.some(e=>e.id===app.item.id) ? '' : null},
        element('summary',{class:'group-title'},group.label));
      list.append(...layout.map(entry=>groupItem(group,layout,entry)));
      children.push(list);
    }
  }
  if (app.item) {
    const selectedItem=app.item;
    children.push(element('div',{class:'item-name'},'Поля выбранного элемента',button('Поля всего блока',()=>chooseBlock(app.block))));
    if (!selected.fields.some(f=>f.item===selectedItem.base)) children.push(element('p',{class:'muted'},'У элемента нет отдельных полей.'));
  }
  const edited = selected.fields.filter(field=>{
    if (app.item && field.item!==app.item.base) return false;
    return (field.label+' '+fieldValue(field,app.item?.id)).toLowerCase().includes(query);
  });
  for (const field of edited) {
    const copy=app.item?.id;
    const target=field.id+(copy && copy!==field.item ? '~'+copy : '');
    const value=fieldValue(field,copy);
    const hint = field.kind==='form-url' ? 'Пример: mailto:studio@example.ru' :
      field.kind==='url' ? 'Можно указать адрес страницы, ссылку на файл, телефон или почту.' : '';
    children.push(fieldEditor(field.label,field.kind,value,next=>{
      if (next===field.value && !target.includes('~')) delete app.doc.state.patch[target];
      else app.doc.state.patch[target]=next;
    },hint));
  }
  if (!children.length) children.push(element('p',{class:'muted'},'Поля не найдены.'));
  output.replaceChildren(...children);
}

async function persist(publish, message = true) {
  if (!app.doc || app.busy || app.doc.deleted) return false;
  setBusy(true);
  try {
    const current=app.doc;
    const updated=await post((publish ? 'publish' : 'save')+encoded(current.key),{
      revision:current.revision,label:current.label,state:current.state
    });
    loaded(updated,true);
    if (message) notify(publish ? 'Изменения опубликованы.' : 'Черновик сохранён.');
    return true;
  } catch (error) {
    notify(error.message,true);
    return false;
  } finally {setBusy(false);}
}

function previewKey(doc) {
  return doc.key;
}

async function refreshPreview(save = true) {
  if (!app.doc || !app.preview) return;
  if (save && app.dirty) {
    await persist(false,false);
    return;
  }
  const url='/api/cms/preview'+encoded(previewKey(app.doc))+'&revision='+app.doc.revision;
  $('preview-frame').src=url;
  $('preview-external').href=url;
}

function highlightPreview() {
  const frame = $('preview-frame');
  try {
    const document = frame.contentDocument;
    if (!document) return;
    document.querySelectorAll('.cms-preview-selected').forEach(e=>e.classList.remove('cms-preview-selected'));
    const matches = [...document.querySelectorAll('[data-cms-block]')].filter(e=>e.dataset.cmsBlock===app.block);
    for (const match of matches) match.classList.add('cms-preview-selected');
    if (app.item) {
      const row = [...document.querySelectorAll('[data-cms-item]')].find(e=>e.dataset.cmsItem===app.item.id);
      if (row) row.classList.add('cms-preview-selected');
    }
    const selected = document.querySelector('[data-cms-item].cms-preview-selected') || matches[0];
    selected?.scrollIntoView({block:'nearest'});
  } catch { /* The preview may be navigating. */ }
}

function showDialog(title,...content) {
  const dialog = $('dialog');
  $('dialog-title').textContent=title;
  $('dialog-body').replaceChildren(...content.filter(item=>item!==null && item!==undefined));
  if (!dialog.open) dialog.showModal();
}

function dialogField(label,control) {
  if (!control.id) control.id=id('setting-');
  return element('div',{class:'form-field'},element('label',{for:control.id},label),control);
}

async function changePageTrash(remove) {
  const doc=app.doc;
  if (!doc || app.busy) return;
  setBusy(true);
  try {
    const update=await post((remove?'trash-page':'restore-page')+encoded(doc.key),{revision:doc.revision});
    $('dialog').close();
    if (!remove) app.pageTrash=false;
    loaded(update);
    notify(remove?'Страница перенесена в корзину.':'Страница восстановлена.');
  } catch (error) {
    notify(error.message,true);
  } finally {setBusy(false);}
}

function confirmPageTrash() {
  const doc=app.doc;
  if (!doc || doc.kind!=='page') return;
  if (doc.deleted) {
    changePageTrash(false);
    return;
  }
  const message='Страница «'+doc.label+'» исчезнет с сайта и из списка страниц. Её можно будет восстановить из корзины.';
  showDialog('Удалить страницу?',element('p',{},message),
    app.dirty?element('p',{class:'muted'},'Несохранённые правки в корзину не попадут.'):null,
    button('Переместить в корзину',()=>changePageTrash(true),{class:'button primary'}));
}

function showProperties() {
  if (!app.doc) return;
  const name=element('input',{value:app.doc.label,required:'',maxlength:160});
  const visibility=element('input',{type:'checkbox'});
  visibility.checked=app.doc.state.visible!==false;
  const url=element('a',{href:keyOf(app.doc),target:'_blank',rel:'noopener',class:'muted'},keyOf(app.doc));
  const form=element('form',{});
  form.append(dialogField('Название в списке страниц',name));
  if (app.doc.kind==='page') form.append(element('label',{class:'check'},visibility,'Показывать страницу после публикации'),url);
  form.append(element('button',{class:'button primary',type:'submit'},'Применить'));
  form.addEventListener('submit',e=>{
    e.preventDefault();
    app.doc.label=name.value.trim() || app.doc.label;
    if (app.doc.kind==='page') app.doc.state.visible=visibility.checked;
    dirty();updateList(app.doc);$('dialog').close();
  });
  showDialog('Свойства страницы',form);
}

function showHistory() {
  if (!app.doc) return;
  const records = app.doc.history;
  const browse = entry=>{
    if (!dismissUnsaved()) return;
    api('history'+encoded(app.doc.key)+'&version='+entry.version).then(result=>{
      app.doc.state=result.state;app.doc.label=result.label;
      $('dialog').close();dirty();renderBlocks();renderFields();
      notify('Версия загружена в черновик. Для замены опубликованной страницы нажмите «Опубликовать».');
    }).catch(error=>notify(error.message,true));
  };
  if (!records.length) {
    showDialog('История публикаций',element('p',{class:'muted'},'Версии появятся после первой публикации.'));
    return;
  }
  const format=new Intl.DateTimeFormat('ru',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Yekaterinburg'});
  showDialog('История публикаций',...records.map(entry=>element('div',{class:'history-row'},
    element('span',{},entry.version ? 'Версия '+entry.version+' · '+format.format(new Date(entry.publishedAt)) : 'Исходная версия сайта'),
    button('В черновик',()=>browse(entry)))));
}

function newPage() {
  if (!dismissUnsaved()) return;
  const name=element('input',{required:'',maxlength:160,placeholder:'Например, События студии'});
  const slug=element('input',{required:'',maxlength:63,pattern:'[a-z0-9][a-z0-9\\-]{0,62}',placeholder:'studio-events'});
  const error=element('p',{class:'dialog-error',role:'alert'});
  const submit=element('button',{type:'submit',class:'button primary'},'Создать черновик');
  const form=element('form',{},dialogField('Название',name),dialogField('Адрес страницы латиницей',slug),error,submit);
  form.addEventListener('submit',async e=>{
    e.preventDefault();submit.disabled=true;
    try {
      const created=await post('new',{label:name.value,slug:slug.value});
      $('dialog').close();loaded(created);
      history.replaceState(null,'','#'+encodeURIComponent(created.key));
      notify('Страница создана как черновик.');
    } catch (exception) {error.textContent=exception.message;}
    finally {submit.disabled=false;}
  });
  showDialog('Новая страница',form);
}

async function media(onSelect=null,onlyImages=false) {
  const list=element('div',{},element('p',{class:'muted'},'Загружаем файлы…'));
  const input=element('input',{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif,application/pdf',required:''});
  const error=element('p',{role:'alert',class:'dialog-error'});
  const upload=element('button',{type:'submit',class:'button primary'},'Загрузить');
  const form=element('form',{},dialogField('Загрузить файл до 5 МБ',input),upload,error);
  const showFile=file=>{
    const isImage=file.type?.startsWith('image/');
    if (onlyImages && !isImage) return null;
    const picture=isImage ? element('img',{src:file.url,alt:'',loading:'lazy'}) : null;
    const choice=onSelect ? button('Выбрать',()=>{
      onSelect(file);$('dialog').close();
    }) : button('Копировать ссылку',async()=>{
      try { await navigator.clipboard.writeText(new URL(file.url,location.origin).href);notify('Ссылка скопирована.'); }
      catch {notify(new URL(file.url,location.origin).href);}
    });
    return element('div',{class:'media-row'},picture,
      element('div',{class:'media-info'},file.name,element('small',{},Math.ceil(file.size/1024)+' КБ')),choice);
  };
  async function loadMedia() {
    try {
      const files=await api('media');
      const visible=files.map(showFile).filter(Boolean);
      list.replaceChildren(...(visible.length ? visible : [element('p',{class:'muted'},'Загруженных файлов пока нет.')]));
    } catch (exception) {list.replaceChildren(element('p',{class:'dialog-error'},exception.message));}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();upload.disabled=true;error.textContent='';
    const data=new FormData();
    data.append('file',input.files[0]);
    try {
      const file=await api('media',{method:'POST',body:data});
      if (onSelect && (!onlyImages || file.type.startsWith('image/'))) {
        onSelect(file);$('dialog').close();
      } else {
        input.value=''; await loadMedia();notify('Файл загружен.');
      }
    } catch (exception) {error.textContent=exception.message;}
    finally {upload.disabled=false;}
  });
  showDialog('Медиатека',form,list);
  await loadMedia();
}

$('find-page').addEventListener('input',renderSidebar);
$('find-field').addEventListener('input',renderFields);
$('add-block').addEventListener('click',addBlock);
$('new-page').addEventListener('click',newPage);
$('show-settings').addEventListener('click',showProperties);
$('trash-page').addEventListener('click',confirmPageTrash);
$('page-trash').addEventListener('click',()=>{app.pageTrash=!app.pageTrash;renderSidebar();});
$('block-trash').addEventListener('click',()=>{app.blockTrash=!app.blockTrash;renderBlocks();});
$('show-history').addEventListener('click',showHistory);
$('save-draft').addEventListener('click',()=>persist(false));
$('publish').addEventListener('click',()=>persist(true));
$('browse-media').addEventListener('click',()=>media());
$('close-dialog').addEventListener('click',()=>$('dialog').close());
$('toggle-preview').addEventListener('click',()=>{
  app.preview=!app.preview;
  $('toggle-preview').setAttribute('aria-pressed',String(app.preview));
  $('preview-panel').hidden=!app.preview;
  $('editor-columns').classList.toggle('with-preview',app.preview);
  if (app.preview) refreshPreview();
});
$('refresh-preview').addEventListener('click',()=>refreshPreview());
$('preview-mobile').addEventListener('click',()=>{
  app.mobile=!app.mobile;
  $('preview-mobile').setAttribute('aria-pressed',String(app.mobile));
  $('preview-frame').classList.toggle('phone',app.mobile);
});
$('preview-frame').addEventListener('load',()=>{
  const inner=$('preview-frame').contentDocument;
  if (!inner) return;
  inner.addEventListener('submit',event=>event.preventDefault(),true);
  inner.addEventListener('click', event=>{
    if (event.target.closest('a')) event.preventDefault();
    const block=event.target.closest('[data-cms-block]');
    const row=event.target.closest('[data-cms-item]');
    if (!block || !getBlocks().some(b=>b.id===block.dataset.cmsBlock)) return;
    const definition=getBlocks().find(b=>b.id===block.dataset.cmsBlock);
    const item=row ? (definition.groups || []).flatMap(getGroupLayout).find(e=>e.id===row.dataset.cmsItem) : null;
    chooseBlock(block.dataset.cmsBlock,item);
  });
  highlightPreview();
});
window.addEventListener('beforeunload',event=>{
  if (app.dirty) {event.preventDefault();event.returnValue='';}
});
window.addEventListener('keydown',event=>{
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='s' && app.doc) {
    event.preventDefault();
    if (app.dirty) persist(false);
  }
});

(async function start() {
  try {
    app.docs=await api('list');
    renderSidebar();
    let route;
    try {route=decodeURIComponent(location.hash.slice(1));} catch {route='';}
    await openDoc(app.docs.some(doc=>doc.key===route) ? route : '/',true);
  } catch (error) {
    $('page-list').replaceChildren(element('p',{class:'muted list-empty'},error.message));
    notify(error.message,true);
  }
})();


