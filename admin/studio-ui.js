'use strict';

const $=id=>document.getElementById(id);
const app={tab:'events',data:null,photos:null,pages:null,photoPage:'',query:'',trash:false,pageKey:'',blockId:'',document:null,showPageForm:false};
const DAYS=['','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
const calendar=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const SECTIONS={
  events:{title:'Анонсы студии',note:'Ближайшие встречи видны на главной. После даты мероприятия запись остаётся в архиве.',add:'Добавить анонс',edit:'Анонс'},
  courses:{title:'Программы',note:'Новые программы появятся на главной и в каталоге. Исходные описания доступны в разделе «Страницы».',add:'Добавить программу',edit:'Программа'},
  reviews:{title:'Отзывы',note:'Добавьте текст, видео или оба варианта. Публикуйте отзывы с согласия авторов. Старые отзывы доступны в разделе «Страницы».',add:'Добавить отзыв',edit:'Отзыв'},
  banner:{title:'Баннер',note:'Первый кадр виден сразу под шапкой сайта.'},
  schedule:{title:'Расписание',note:'Регулярные занятия и занятия на конкретные даты.',add:'Добавить занятие',edit:'Занятие'},
  teachers:{title:'Преподаватели',note:'Карточки команды и их страницы на сайте.',add:'Добавить преподавателя',edit:'Преподаватель'},
  photos:{title:'Изображения',note:'Найдите фотографию по странице или названию и замените её на сайте.'},
  pages:{title:'Страницы',note:'Тексты и отдельные изображения на выбранной странице.'},
};

function n(tag,attrs={},...children) {
  const node=document.createElement(tag);
  for (const [key,value] of Object.entries(attrs)) {
    if (value!==null && value!==undefined) node.setAttribute(key,String(value));
  }
  node.append(...children.filter(child=>child!==null && child!==undefined));
  return node;
}
function btn(label,fn,cl='secondary') {
  const item=n('button',{type:'button',class:'button '+cl},label);
  item.addEventListener('click',fn);
  return item;
}
function link(label,href,cl='minor') {
  return n('a',{href,class:'button '+cl,target:'_blank',rel:'noopener'},label);
}
let noteTimer;
function notify(message,error=false) {
  const host=$('notice');
  host.textContent=message;
  host.classList.toggle('error',error);
  host.hidden=false;
  clearTimeout(noteTimer);
  noteTimer=setTimeout(()=>{host.hidden=true;},error ? 7000 : 3500);
}
async function request(path,options={}) {
  const response=await fetch('/api/cms/'+path,{...options,headers:{accept:'application/json',...options.headers}});
  const body=await response.json().catch(()=>({error:'Не удалось получить ответ сайта.'}));
  if (!response.ok) throw new Error(body.error || 'Не удалось сохранить изменения.');
  return body;
}
function post(path,payload) {
  return request(path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
}
function param(key) {
  return '?key='+encodeURIComponent(key);
}
function formatDate(value) {
  return value ? calendar.format(new Date(value+'T00:00:00Z')) : '';
}
function duration(item) {
  return item.start ? item.start+(item.end ? '–'+item.end : '') : '';
}
function getTeachers() {
  return app.data.teachers.items.filter(item=>!item.deleted).sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name,'ru'));
}
function currentImage(source) {
  if (!source) return '';
  const seen=new Set();
  let current=source;
  while (!seen.has(current)) {
    seen.add(current);
    const match=app.data?.images.items.find(item=>item.from===current);
    if (!match) return current;
    current=match.to;
  }
  return source;
}
function titleFor(item) {
  return item.title || item.name || 'Без названия';
}
function showDialog(title,content) {
  $('edit-title').textContent=title;
  $('dialog-content').replaceChildren(content);
  if (!$('edit').open) $('edit').showModal();
}
function closeDialog() {
  $('edit').close();
}
function formFooter(form,submit,extras=[],withDraft=false) {
  const errors=n('p',{class:'error',role:'alert'});
  const save=n('button',{type:'submit',class:'button primary'},submit);
  const draft=withDraft?n('button',{type:'submit',class:'button secondary',formnovalidate:''},'Сохранить черновик'):null;
  form.append(errors,n('div',{class:'dialog-actions'},...extras,btn('Отмена',closeDialog),draft,save));
  const pending=busy=>{save.disabled=busy;if(draft) draft.disabled=busy;};
  return {errors,save,draft,pending};
}
function field(name,label,value='',options={}) {
  const {type='text',required=false,choices=null,rows=3,maxlength=null,...attrs}=options;
  let input;
  if (choices) {
    input=n('select',{name,'aria-label':label,required:required?'':null,...attrs},...choices.map(([value,text])=>n('option',{value},text)));
  } else if (type==='textarea') {
    input=n('textarea',{name,rows,required:required?'':null,maxlength,...attrs});
  } else input=n('input',{name,type,required:required?'':null,maxlength,...attrs});
  input.value=value ?? '';
  return n('label',{class:'field'},n('span',{class:'field-title'},label),input);
}
function checkbox(name,label,checked) {
  const input=n('input',{name,type:'checkbox'});
  input.checked=Boolean(checked);
  return n('label',{class:'form-check'},input,label);
}
function optional(label,...fields) {
  return n('details',{class:'optional'},n('summary',{},label),n('div',{class:'details-fields'},...fields));
}
function picture(name,value,label='Фотография') {
  const url=n('input',{type:'hidden',name,value});
  const image=n('img',{alt:'Предпросмотр изображения'});
  const file=n('input',{type:'file',accept:'image/jpeg,image/png,image/webp,image/gif','aria-label':'Загрузить изображение'});
  const online=n('input',{type:'text',value,'aria-label':'Адрес изображения',placeholder:'/assets/фото.webp или https://…'});
  const library=n('select',{'aria-label':'Выбрать из медиатеки',hidden:''});
  const status=n('p',{class:'muted'});
  const set=source=>{
    url.value=source;
    online.value=source;
    image.hidden=!source;
    if (source) image.src=currentImage(source);
    else image.removeAttribute('src');
  };
  set(value);
  let pending=null;
  file.addEventListener('change',()=>{
    const chosen=file.files[0];
    if (!chosen) return;
    if (chosen.size>5*1024*1024) {
      status.textContent='Выберите изображение размером до 5 МБ.';
      return;
    }
    const data=new FormData();
    data.append('file',chosen);
    status.textContent='Загружаем…';
    pending=request('media',{method:'POST',body:data}).then(result=>{
      set(result.url);status.textContent='Изображение загружено.';
      return true;
    }).catch(error=>{status.textContent=error.message;return false;});
  });
  const choose=btn('Из медиатеки',async()=>{
    try {
      const photos=(await request('media')).filter(item=>item.type?.startsWith('image/'));
      library.replaceChildren(n('option',{value:''},photos.length?'Выберите изображение':'Файлов пока нет'),
        ...photos.map(p=>n('option',{value:p.url},p.name)));
      library.hidden=false;library.focus();
    } catch (error) {status.textContent=error.message;}
  },'minor');
  library.addEventListener('change',()=>{if (library.value) set(library.value);});
  online.addEventListener('change',()=>set(online.value.trim()));
  const widget=n('div',{class:'field'},n('span',{class:'field-title'},label),
    n('div',{class:'photo-field'},image,n('div',{class:'actions'},file,choose,btn('Убрать фото',()=>{set('');file.value='';},'minor'))),
    library,optional('Указать адрес изображения',online),url,status);
  widget.uploadComplete=async()=>!pending || await pending;
  return widget;
}

function readForm(form) {
  const data=Object.fromEntries(new FormData(form));
  for (const name of ['hidden','archived']) data[name]=data[name]==='on';
  return data;
}

function draftsOf(name) {
  return app.data.drafts.filter(item=>item.collection===name);
}

function getDraft(name,key) {
  return draftsOf(name).find(item=>item.key===key);
}

function previewDraft(name,key,page='') {
  return '/api/cms/studio/draft-preview?'+new URLSearchParams({collection:name,id:key,page});
}

function keepDraft(item) {
  app.data.drafts=app.data.drafts.filter(current=>!(current.collection===item.collection && current.key===item.key));
  app.data.drafts.unshift(item);
}

function forgetDraft(name,key) {
  app.data.drafts=app.data.drafts.filter(item=>!(item.collection===name && item.key===key));
}

async function commit(name,input) {
  const info=await post('studio/'+name,{...input,revision:app.data[name].revision});
  if (input.draftToken) forgetDraft(name,name==='images'?input.from:input.id);
  app.data[name]=info;
  app.photos=null;
  return info;
}

async function saveDraft(name,input) {
  const result=await post('studio/draft',{...input,collection:name,revision:app.data[name].revision});
  keepDraft(result);
  return result;
}

function discardDraft(name,key,token) {
  if (!window.confirm('Удалить сохранённый черновик?')) return;
  const target=name==='images'?{from:key}:{id:key};
  post('studio/discard-draft',{...target,collection:name,draftToken:token}).then(()=>{
    forgetDraft(name,key);
    closeDialog();render();notify('Черновик удалён.');
  }).catch(error=>notify(error.message,true));
}

function extraMedia(item,video) {
  const sources=video?(item.video?[item.video]:[]):[...(item.gallery||[])];
  const label=video?'Видеоотзыв MP4 до 20 МБ':'Дополнительные фотографии · до 20 файлов по 5 МБ';
  const file=n('input',{type:'file',multiple:video?null:'',accept:video?'video/mp4':'image/png,image/jpeg,image/webp,image/gif','aria-label':label});
  const list=n('div',{style:'display:flex;flex-wrap:wrap;gap:12px'});
  const info=n('p',{'aria-live':'polite',class:'muted'});
  const fieldset=n('fieldset',{class:'field',style:'min-width:0;border:0;padding:0'},n('legend',{class:'field-title'},label),file,info,list);
  function paint(){
    list.replaceChildren(...sources.map((src,i)=>n('div',{style:'max-width:100%'},
      video?n('video',{src,controls:'',preload:'metadata',style:'width:300px;max-width:100%'}):
       n('img',{src,alt:'Фото '+(i+1),style:'width:115px;height:145px;object-fit:contain'}),
      n('div',{},i>0?btn('Влево',()=>{sources.splice(i-1,0,...sources.splice(i,1));paint();},'minor'):null,
        btn('Убрать',()=>{sources.splice(i,1);paint();},'minor danger')))));
  }
  paint();
  file.onchange=async()=>{
    const chosen=Array.from(file.files);file.value='';
    if(!video && chosen.length+sources.length>20){info.textContent='Выберите до 20 фото.';return;}
    fieldset.disabled=true;
    try{
      for(const f of chosen){
        info.textContent='Загружается '+f.name;
        if(f.size>(video?20:5)*1048576)throw new Error('Файл слишком большой.');
        const body=new FormData();body.append('file',f);
        const result=await request(video?'review-upload':'media',{method:'POST',body});
        if(video && result.type!=='video/mp4')throw new Error('Выберите MP4.');
        if(!video && !result.type.startsWith('image/'))throw new Error('Выберите фотографию.');
        if(video)sources.length=0;
        sources.push(result.url);paint();
      }
      info.textContent='Загрузка завершена.';
    }catch(error){info.textContent=error.message;}
    finally{fieldset.disabled=false;}
  };
  fieldset.read=()=>{
    if(fieldset.disabled)throw new Error('Дождитесь загрузки файлов.');
    return video?{video:sources[0]||''}:{gallery:sources};
  };
  return fieldset;
}
function entityFields(name,item) {
  if(name==='courses')return [
    field('title','Название программы',item.title,{required:true,maxlength:150}),
    field('summary','Описание на карточке',item.summary,{type:'textarea',maxlength:350}),
    field('description','Полное описание',item.description,{type:'textarea',rows:7,required:true,maxlength:16000}),
    field('alt','Подпись фотографии',item.alt,{maxlength:220}),
    checkbox('hidden','Скрыть программу',item.hidden)];
  if(name==='reviews')return [
    field('title','Имя автора или заголовок',item.title,{required:true,maxlength:120}),
    field('description','Текст отзыва',item.description,{type:'textarea',rows:5,maxlength:12000}),
    checkbox('hidden','Скрыть отзыв',item.hidden)];

  if (name==='events') return [
    field('title','Название мероприятия',item.title,{required:true,maxlength:180}),
    field('description','Описание',item.description,{type:'textarea',required:true,rows:5,maxlength:16000}),
    n('div',{class:'form-grid times'},field('date','Дата',item.date,{type:'date'}),
      field('start','Начало',item.start,{type:'time'}),field('end','Окончание',item.end,{type:'time'})),
  ];
  if (name==='teachers') return [
    field('name','Имя на карточке',item.name,{required:true,maxlength:120}),
    field('specialty','Направление',item.specialty,{required:true,maxlength:160}),
    field('summary','Описание для карточки',item.summary,{type:'textarea',rows:3,maxlength:1600}),
    field('bio','Биография',item.bio,{type:'textarea',rows:4,maxlength:16000}),
  ];
  const weekday=field('day','День недели',item.day || 1,{choices:DAYS.slice(1).map((label,index)=>[index+1,label])});
  const date=field('date','Дата занятия',item.date,{type:'date'});
  const repeat=field('repeat','Повторение',item.date || item.repeat==='once'?'once':'weekly',{choices:[['weekly','Каждую неделю'],['once','Один раз по дате']]});
  function setDateMode() {
    const once=repeat.querySelector('select').value==='once';
    weekday.hidden=once;
    date.hidden=!once;
    date.querySelector('input').required=once;
    date.querySelector('input').disabled=!once;
  }
  repeat.addEventListener('change',setDateMode);setDateMode();
  return [
    field('title','Название занятия',item.title,{required:true,maxlength:180}),
    n('div',{class:'form-grid'},repeat,weekday,date),
    n('div',{class:'form-grid'},field('start','Начало',item.start,{type:'time',required:true}),field('end','Окончание',item.end,{type:'time'})),
    field('teacher','Преподаватель',item.teacher,{choices:[['','Уточняется'],...getTeachers().map(t=>[t.id,t.name])]}),
    field('program','Страница программы',item.program,{choices:[['','Без ссылки'],...app.data.programs.map(p=>[p.url,p.label]),...app.data.courses.items.filter(c=>!c.hidden&&!c.deleted).map(c=>['/pages/programms/'+c.id,c.title])]}),
    optional('Описание и видимость',field('description','Примечание к занятию',item.description,{type:'textarea',maxlength:2400}),checkbox('hidden','Скрыть занятие на сайте',item.hidden))
  ];
}

function openEntity(name,item={}) {
  const active=getDraft(name,item.id);
  if (active) item=active.item;
  const prefix={courses:'course',reviews:'review',events:'event',teachers:'teacher',schedule:'lesson'}[name];
  const newKey=!item.id ? prefix+'-'+crypto.randomUUID().replace(/-/g,'').slice(0,14) : '';
  const form=n('form');
  if (active) form.append(n('p',{class:'muted'},'Черновик. Посетители увидят изменения после публикации.'));
  const records=entityFields(name,item);
  form.append(...records);
  const photo=['schedule','reviews'].includes(name)?null:picture('image',item.image || '',name==='teachers'?'Главная фотография · портрет или в полный рост':'Фотография');
  if (photo) form.append(photo);
  const media=['teachers','reviews'].includes(name)?extraMedia(item,name==='reviews'):null;
  if(media)form.append(media);
  if (name==='events') form.append(optional('Видимость и подпись изображения',
    checkbox('archived','Показывать в архиве',item.archived),
    checkbox('hidden','Скрыть мероприятие на сайте',item.hidden),
    field('alt','Подпись изображения для доступности',item.alt,{maxlength:220})));
  if (name==='teachers') form.append(optional('Дополнительные сведения',
    field('fullName','Полное имя для личной страницы',item.fullName,{maxlength:160}),
    field('experience','Опыт',item.experience,{type:'textarea',maxlength:7000}),
    field('expertise','Специализация',item.expertise,{type:'textarea',maxlength:7000}),
    field('certificates','Сертификаты',item.certificates,{type:'textarea',maxlength:7000}),
    field('education','Образование',item.education,{type:'textarea',maxlength:7000}),
    field('order','Порядок в списке',item.order ?? 50,{type:'number',min:0,max:999}),
    field('alt','Подпись фотографии для доступности',item.alt,{maxlength:220}),
    checkbox('hidden','Скрыть преподавателя на сайте',item.hidden)));
  const extras=active?[
    link('Предпросмотр',previewDraft(name,item.id)),btn('Удалить черновик',()=>discardDraft(name,item.id,active.token),'minor danger')
  ]:item.id?[btn('Удалить',()=>confirmRemove(name,item),'minor danger')]:[];
  const {errors,draft,pending}=formFooter(form,'Опубликовать',extras,true);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const isDraft=event.submitter===draft;
    errors.textContent='';pending(true);
    try {
      if (photo && !(await photo.uploadComplete())) throw new Error('Изображение не загрузилось. Выберите его ещё раз.');
      const input={id:item.id,newKey,draftToken:active?.token,item:{...readForm(form),...media?.read()}};
      if (isDraft) await saveDraft(name,input);
      else await commit(name,input);
      closeDialog();render();notify(isDraft?'Черновик сохранён.':'Изменения опубликованы.');
    } catch (error) {errors.textContent=error.message;}
    finally {pending(false);}
  });
  showDialog(item.id ? SECTIONS[name].edit : SECTIONS[name].add,form);
}

function confirmRemove(name,item) {
  const form=n('form',{},n('p',{},'Запись «'+titleFor(item)+'» исчезнет с сайта. Её можно будет восстановить из корзины.'));
  const {errors,save}=formFooter(form,'Удалить');
  form.addEventListener('submit',async event=>{
    event.preventDefault();save.disabled=true;
    try {
      await commit(name,{id:item.id,action:'remove'});
      closeDialog();render();notify('Запись перемещена в корзину.');
    } catch (error) {errors.textContent=error.message;}
    finally {save.disabled=false;}
  });
  showDialog('Удалить запись?',form);
}

function restore(name,item) {
  commit(name,{id:item.id,action:'restore'}).then(()=>{
    app.trash=false;render();notify('Запись восстановлена.');
  }).catch(error=>notify(error.message,true));
}

function entry(name,item) {
  const photo=item.image ? n('img',{alt:'',src:currentImage(item.image),loading:'lazy'}) : null;
  let info;
  if (name==='events') info=[formatDate(item.date),duration(item),!item.date && item.publishedOn ? 'Публикация '+item.publishedOn : ''].filter(Boolean).join(' · ');
  else if(name==='reviews')info=item.video?'Видеоотзыв':'Текстовый отзыв';
  else if(name==='courses')info=item.summary;
  else if (name==='teachers') info=item.specialty;
  else {
    const teacher=getTeachers().find(t=>t.id===item.teacher);
    info=[item.date?formatDate(item.date):DAYS[item.day],duration(item),teacher?.name].filter(Boolean).join(' · ');
  }
  const status=item.draft?'Черновик':item.deleted?'В корзине':item.hidden?'Скрыто':item.archived?'В архиве':'';
  return n('article',{class:'entry'},
    n('div',{class:'entry-info'},photo,n('div',{},n('h3',{},titleFor(item)),info?n('p',{},info):null,status?n('span',{class:'tag'},status):null)),
    item.deleted ? btn('Восстановить',()=>restore(name,item)) : btn(item.draft?'Открыть черновик':'Редактировать',()=>openEntity(name,item)));
}

function renderEntities() {
  const list=app.data[app.tab].items;
  const merged=new Map(list.map(item=>[item.id,item]));
  if (!app.trash) for (const draft of draftsOf(app.tab)) merged.set(draft.key,{...draft.item,draft:true});
  const query=app.query.toLowerCase();
  const items=[...merged.values()].filter(item=>Boolean(item.deleted)===app.trash && titleFor(item).toLowerCase().includes(query));
  let sorted;
  if (app.tab==='events') sorted=[...items].sort((a,b)=>Number(a.archived)-Number(b.archived) || (a.date || '9999').localeCompare(b.date || '9999'));
  else if (app.tab==='teachers') sorted=[...items].sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name,'ru'));
  else if (['courses','reviews'].includes(app.tab)) sorted=items.reverse();
  else sorted=[...items].sort((a,b)=>(a.date || String(a.day)+a.start).localeCompare(b.date || String(b.day)+b.start));
  const content=[];
  if (app.tab==='schedule' && !app.trash) {
    const recurring=sorted.filter(item=>!item.date), custom=sorted.filter(item=>item.date);
    for (const [label,rows] of [['Каждую неделю',recurring],['По отдельным датам',custom]]) {
      if (rows.length) content.push(n('h2',{class:'group-label'},label),n('div',{class:'entry-list'},...rows.map(item=>entry(app.tab,item))));
    }
  } else if (sorted.length) content.push(n('div',{class:'entry-list'},...sorted.map(item=>entry(app.tab,item))));
  $('view').replaceChildren(...(content.length?content:[n('p',{class:'empty'},app.trash?'Корзина пуста.':(app.query?'Ничего не найдено.':'Записей пока нет.'))]));
}

function photoEditor(record) {
  const active=getDraft('images',record.source);
  const form=n('form',{},n('p',{},'При публикации изображение обновится во всех местах, где используется этот файл.'));
  const control=picture('replacement',active ? active.item.to || record.source : record.current,'Изображение');
  form.append(control);
  const page=record.places.find(p=>p.key.startsWith('/'))?.key || '/';
  const actions=active ? [
    link('Предпросмотр',previewDraft('images',record.source,page)),
    btn('Удалить черновик',()=>discardDraft('images',record.source,active.token),'minor danger')
  ] : record.current!==record.source ? [
    btn('Вернуть исходное',async()=>{
      try {
        await commit('images',{from:record.source,to:''});
        closeDialog();await loadPhotos();notify('Исходное изображение возвращено.');
      } catch (error) {notify(error.message,true);}
    },'minor')
  ] : [];
  const {errors,draft,pending}=formFooter(form,'Опубликовать',actions,true);
  form.addEventListener('submit',async event=>{
    event.preventDefault();pending(true);errors.textContent='';
    const isDraft=event.submitter===draft;
    try {
      if (!(await control.uploadComplete())) throw new Error('Изображение не загрузилось. Выберите его ещё раз.');
      const replacement=new FormData(form).get('replacement');
      if (!isDraft && !replacement && record.current===record.source) throw new Error('Выберите изображение на замену.');
      const input={from:record.source,to:replacement,draftToken:active?.token};
      if (isDraft) await saveDraft('images',input);
      else await commit('images',input);
      closeDialog();await loadPhotos();notify(isDraft?'Черновик сохранён.':'Изображение на сайте заменено.');
    } catch (error) {errors.textContent=error.message;}
    finally {pending(false);}
  });
  showDialog('Заменить изображение',form);
}

async function loadPhotos() {
  $('view').replaceChildren(n('p',{class:'empty'},'Загрузка изображений…'));
  try {
    app.photos=await request('studio/photos');
    if (app.tab==='photos') render();
  } catch (error) {
    if (app.tab==='photos') $('view').replaceChildren(n('p',{class:'empty'},error.message));
  }
}

function bannerEditor(){
  const files=n('input',{type:'file',multiple:'',accept:'image/jpeg,image/webp,image/png,image/gif,video/mp4','aria-label':'Фото и видео баннера'});
  const list=n('div',{style:'display:flex;flex-wrap:wrap;gap:12px'});
  const status=n('p',{'aria-live':'polite'},'Загрузка…');
  let urls=[];
  const save=btn('Опубликовать баннер',async()=>{
    save.disabled=files.disabled=true;
    try{
      await post('banner',{urls});
      status.textContent='Баннер сохранён. Обновление может занять минуту.';
    }catch(e){notify(e.message,true);}
    finally{save.disabled=files.disabled=false;}
  },'primary');
  function draw(){
    list.replaceChildren(...urls.map((src,i)=>n('div',{},
      src.endsWith('.mp4')?n('video',{src,controls:'',width:180}):n('img',{src,width:180,alt:'Кадр '+(i+1)}),
      n('div',{},btn('В начало',()=>{urls.unshift(...urls.splice(i,1));draw();}),
      btn('Убрать',()=>{urls.splice(i,1);draw();})))));
    status.textContent=urls.length?'Кадров в баннере — '+urls.length:'Будут показаны стандартные фотографии студии.';
  }
  save.disabled=files.disabled=true;
  request('banner').then(data=>{urls=data.urls;draw();save.disabled=files.disabled=false;}).catch(e=>status.textContent=e.message);
  files.onchange=async()=>{
    const chosen=Array.from(files.files);
    files.value='';
    if(chosen.length+urls.length>30||chosen.some(f=>f.size>20*1024*1024)) return notify('До 30 файлов, каждый до 20 МБ.',true);
    save.disabled=files.disabled=true;
    try{
      for(const file of chosen){
        status.textContent='Загружается '+file.name;
        const body=new FormData();body.append('file',file);
        urls.push((await request('banner-upload',{method:'POST',body})).url);
      }
    }catch(e){notify(e.message,true);}
    finally{draw();save.disabled=files.disabled=false;}
  };
  return n('section',{class:'entry',style:'display:grid;gap:12px;margin-bottom:24px'},
    n('h3',{},'Баннер на главной'),n('p',{},'До 30 горизонтальных фотографий или видео MP4 по 20 МБ. Чтобы вернуть исходные фото, уберите все кадры и опубликуйте баннер.'),
    files,list,status,save);
}
function renderPhotos() {
  if (!app.photos) return;
  const query=app.query.toLowerCase();
  const records=app.photos.filter(item=>{
    const location=item.places.filter(p=>p.key);
    if (app.photoPage && !location.some(p=>p.key===app.photoPage)) return false;
    return (item.label+' '+item.source+' '+location.map(p=>p.label).join(' ')).toLowerCase().includes(query);
  });
  if (!records.length) {
    $('view').replaceChildren(n('p',{class:'empty'},'Изображения не найдены.'));
    return;
  }
  $('view').replaceChildren(n('div',{class:'photo-grid'},...records.map(item=>{
    const pages=item.places.filter(p=>p.key).map(p=>p.label);
    const draft=getDraft('images',item.source);
    return n('article',{class:'photo-card'},n('img',{src:draft?.item.to || item.current,alt:item.label,loading:'lazy'}),
      n('div',{},n('h3',{},item.label),n('p',{},pages.slice(0,2).join(' · ')+(pages.length>2?' и ещё '+(pages.length-2):'')),
        draft?n('p',{class:'tag'},'Черновик'):null,btn(draft?'Открыть черновик':'Заменить',()=>photoEditor(item),'minor')));
  })));
}

function settingsForPage(block, doc) {
  if (!block) return [];
  return block.fields.filter(f=>['text','image','url'].includes(f.kind)
    && !['Подпись для доступности','Подсказка в поле'].includes(f.label)
    && !/^(?:\d{2} \/ \d{2}|×|[←→]|✓)$/.test(f.value)
    && (f.kind!=='text' || f.value.trim()));
}

function selectPage(key) {
  app.pageKey=key;app.document=null;app.blockId='';app.showPageForm=Boolean(key);
  history.replaceState(null,'',key?'#'+encodeURIComponent(key):'#pages');
  if (key) loadPage();
  render();
}

async function loadPage() {
  const key=app.pageKey;
  if (!key) return;
  try {
    const doc=await request('doc'+param(key));
    if (key!==app.pageKey) return;
    app.document=doc;
    app.blockId=doc.blocks.find(block=>block.place==='main' && settingsForPage(block,doc).length)?.id || '';
    if (app.tab==='pages') render();
  } catch (error) {notify(error.message,true);}
}

function editPageBlock(block) {
  const doc=app.document;
  const fn=doc.state;
  const form=n('form');
  const controls=[];
  const names=[];
  for (const [i,f] of settingsForPage(block,doc).entries()) {
    const value=fn.patch[f.id] ?? f.value;
    const label=f.label==='Файл изображения'?'Изображение':f.label;
    const name='field-'+i;
    names.push([name,f]);
    if (f.kind==='image') {
      const photo=picture(name,value,label);
      controls.push(photo);
      form.append(photo);
    } else {
      form.append(field(name,label,value,
        {type:f.kind==='text' && (value.length>85 || value.includes('\n'))?'textarea':'text',maxlength:f.kind==='text'?20000:1600}));
    }
  }
  if (doc.hasDraft) form.prepend(n('p',{class:'muted'},'Черновик страницы. При публикации применятся все сохранённые правки этой страницы.'));
  const preview=doc.hasDraft ? [link('Предпросмотр','/api/cms/preview'+param(doc.key))] : [];
  const {errors,draft,pending}=formFooter(form,'Опубликовать',preview,true);
  form.addEventListener('submit',async event=>{
    event.preventDefault();pending(true);errors.textContent='';
    const isDraft=event.submitter===draft;
    try {
      if ((await Promise.all(controls.map(c=>c.uploadComplete()))).some(v=>!v)) throw new Error('Проверьте загрузку изображений.');
      const values=new FormData(form);
      const next=structuredClone(doc.state);
      for (const [name,field] of names) {
        const value=values.get(name);
        if (value===field.value) delete next.patch[field.id];
        else next.patch[field.id]=value;
      }
      app.document=await post((isDraft?'save':'publish')+param(doc.key),{revision:doc.revision,label:doc.label,state:next});
      const listed=app.pages.find(item=>item.key===doc.key);
      if (listed) listed.hasDraft=app.document.hasDraft;
      app.photos=null;closeDialog();render();notify(isDraft?'Черновик сохранён.':'Блок опубликован.');
    } catch (error) {errors.textContent=error.message;}
    finally {pending(false);}
  });
  showDialog(block.label,form);
}

async function changePageTrash(doc,remove) {
  const result=await post((remove?'trash-page':'restore-page')+param(doc.key),{revision:doc.revision});
  app.pages=app.pages.map(item=>item.key===doc.key?{...item,...result}:item);
  if (app.pageKey===doc.key) app.document=result;
  closeDialog();
  render();
  notify(remove?'Страница перенесена в корзину.':'Страница восстановлена.');
}

function confirmPageTrash(doc) {
  const form=n('form',{},n('p',{},'Страница «'+doc.label+'» исчезнет с сайта. Её можно будет восстановить из корзины.'));
  const {errors,save}=formFooter(form,'Переместить в корзину');
  form.addEventListener('submit',async event=>{
    event.preventDefault();save.disabled=true;
    try {await changePageTrash(doc,true);}
    catch (error) {errors.textContent=error.message;}
    finally {save.disabled=false;}
  });
  showDialog('Удалить страницу?',form);
}

function restorePage(doc) {
  changePageTrash(doc,false).catch(error=>notify(error.message,true));
}

function renderPages() {
  if (!app.pages) {
    $('view').replaceChildren(n('p',{class:'empty'},'Загрузка страниц…'));
    return;
  }
  const key=app.pageKey;
  if (key && app.showPageForm) {
    if (!app.document) {
      $('view').replaceChildren(n('p',{class:'empty'},'Загрузка страницы…'));
      return;
    }
    const doc=app.document;
    if (doc.deleted) {
      $('view').replaceChildren(n('div',{class:'entry'},n('div',{},n('h2',{},doc.label),
        n('p',{class:'muted'},'Страница в корзине.')),
        n('div',{class:'actions'},btn('Все страницы',()=>selectPage(''),'minor'),btn('Восстановить страницу',()=>restorePage(doc),'primary'))));
      return;
    }
    const more=key==='/teachers'||key.startsWith('/pages/teacher/')?'teachers':
      key==='/pages/raspisanie'?'schedule':key==='/pages/novosti'||key.startsWith('/pages/novosti/')?'events':'';
    if (more) {
      const message={teachers:'Настройки преподавателей находятся в разделе «Преподаватели».',schedule:'Дни и время занятий находятся в разделе «Расписание».',events:'Названия, описания и даты находятся в разделе «Мероприятия».'}[more];
      $('view').replaceChildren(n('div',{class:'entry'},n('div',{},n('h2',{},doc.label),n('p',{class:'muted'},message)),n('div',{class:'actions'},btn('Удалить страницу',()=>confirmPageTrash(doc),'minor danger'),
          btn('Перейти к разделу',()=>navigate(more),'primary'))));
      return;
    }
    const blocks=doc.blocks.filter(block=>block.place==='main' && !doc.state.removedBlocks.includes(block.id) && settingsForPage(block,doc).length);
    const list=blocks.map(block=>n('article',{class:'entry'},n('h3',{},block.label),btn('Редактировать',()=>editPageBlock(block))));
    const details=n('div',{class:'actions'},btn('Все страницы',()=>selectPage(''),'minor'),
      link('Открыть страницу',doc.key),doc.hasDraft?link('Предпросмотр черновика','/api/cms/preview'+param(doc.key)):null,
      link('Все настройки страницы','/admin/advanced#'+encodeURIComponent(doc.key)),
      btn('Удалить страницу',()=>confirmPageTrash(doc),'minor danger'));
    $('view').replaceChildren(n('div',{class:'entry-list'},n('div',{class:'entry'},
      n('div',{},n('h2',{},doc.label),doc.hasDraft?n('span',{class:'tag'},'Черновик'):null),details),
      ...(list.length?list:[n('p',{class:'empty'},'Для этой страницы доступны настройки в расширенном редакторе.')])));
    return;
  }
  const query=app.query.toLowerCase();
  const pages=app.pages.filter(item=>item.kind==='page' && item.deleted===app.trash && (item.label+' '+item.key).toLowerCase().includes(query));
  const content=pages.slice(0,query?30:16).map(item=>n('article',{class:'entry'},
    n('div',{class:'entry-info'},n('div',{},n('h3',{},item.key==='/'?'Главная':item.label),n('p',{},item.group),item.hasDraft?n('span',{class:'tag'},'Черновик'):null)),
    item.deleted?btn('Восстановить',()=>restorePage(item)):btn('Открыть настройки',()=>selectPage(item.key))));
  $('view').replaceChildren(...(content.length ? [n('div',{class:'entry-list'},...content)] : [n('p',{class:'empty'},app.trash?'В корзине нет страниц.':'Страницы не найдены.')]));
}

function toolbar() {
  const root=$('tools');
  const tab=app.tab;
  const search=n('input',{type:'search',placeholder:tab==='photos'?'Найти изображение…':tab==='pages'?'Найти страницу…':'Поиск по названию…','aria-label':'Поиск',value:app.query});
  search.addEventListener('input',()=>{
    app.query=search.value.trim();
    if (tab==='photos') renderPhotos();
    else if (tab==='pages') {
      if (app.showPageForm) app.showPageForm=false;
      renderPages();
    } else renderEntities();
  });
  const commands=[search];
  if (tab==='photos' && app.photos) {
    const pages=new Map();
    for (const item of app.photos) for (const page of item.places) if (page.key) pages.set(page.key,page.label);
    const picker=n('select',{'aria-label':'Страница изображения'},n('option',{value:''},'Все страницы'),
      ...[...pages].sort((a,b)=>a[1].localeCompare(b[1],'ru')).map(([key,label])=>n('option',{value:key},key==='/'?'Главная':label)));
    picker.value=app.photoPage;
    picker.addEventListener('change',()=>{app.photoPage=picker.value;renderPhotos();});
    commands.push(picker);
  }
  if (['events','teachers','schedule','pages','courses','reviews'].includes(tab)) commands.push(btn(app.trash?'Вернуться к списку':tab==='pages'?'Корзина страниц':'Корзина',()=>{
    app.trash=!app.trash;
    if (tab==='pages') selectPage('');
    else render();
  },'minor'));
  root.replaceChildren(...commands);
  root.hidden=false;
}

function render() {

  const info=SECTIONS[app.tab];
  $('heading').textContent=info.title;
  $('subtitle').textContent=info.note;
  const create=$('create');
  create.hidden=!info.add || app.trash;
  create.textContent=info.add || '';
  for (const button of document.querySelectorAll('[data-tab]')) {
    if (button.dataset.tab===app.tab) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  if(app.tab==='banner'){
    $('tools').hidden=true;
    $('view').replaceChildren(bannerEditor());
    return;
  }
  toolbar();
  if (app.tab==='photos') renderPhotos();
  else if (app.tab==='pages') renderPages();
  else renderEntities();
}

function navigate(tab, updateHash=true) {
  app.tab=tab;app.query='';app.trash=false;
  if (updateHash) history.replaceState(null,'','#'+tab);
  render();
  if (tab==='photos' && !app.photos) loadPhotos();
  if (tab==='pages' && !app.pages) request('list').then(list=>{
    app.pages=list;if (app.tab==='pages') render();
  }).catch(error=>notify(error.message,true));
}
const eventTab=document.querySelector('[data-tab="events"]');
eventTab.textContent='Анонсы студии';
eventTab.after(...['banner','courses','reviews'].map(key=>n('button',{type:'button','data-tab':key},SECTIONS[key].title)));
for (const tab of document.querySelectorAll('[data-tab]')) tab.addEventListener('click',()=>navigate(tab.dataset.tab));
$('create').addEventListener('click',()=>openEntity(app.tab));
$('dismiss').addEventListener('click',closeDialog);
$('edit').addEventListener('click',event=>{if(event.target===$('edit')) closeDialog();});

function openLocation() {
  if (!app.data) return;
  let hash='';
  try {hash=decodeURIComponent(location.hash.slice(1));} catch { /* Start on events. */ }
  if (hash.startsWith('/')) {
    navigate('pages',false);selectPage(hash);
  } else navigate(Object.hasOwn(SECTIONS,hash)?hash:'events',false);
}

window.addEventListener('hashchange',openLocation);
(async function start() {
  try {
    app.data=await request('studio/overview');
    openLocation();
  } catch (error) {
    $('view').replaceChildren(n('p',{class:'empty'},error.message));
    notify(error.message,true);
  }
})();



