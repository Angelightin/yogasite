const STUDIO_NAMES = ['events','teachers','schedule','images'];
const DAY_NAMES = ['','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
const DAY_SHORT = ['','Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const RU_DATE = new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});

function studioDate(value) {
  return RU_DATE.format(new Date(value+'T00:00:00Z'));
}

function studioState(row, name) {
  return {items: row ? JSON.parse(row.payload) : structuredClone(studioSeed[name] || []),
    revision:row?.revision ?? 0, committed:Boolean(row)};
}

async function studioCollections(env) {
  const {results}=await db(env).prepare('SELECT collection,payload,revision FROM studio_content').all();
  const byName=new Map(results.map(row=>[row.collection,row]));
  return Object.fromEntries(STUDIO_NAMES.map(name=>[name,studioState(byName.get(name),name)]));
}

function visibleItems(items) {
  return items.filter(item=>!item.deleted && !item.hidden);
}

function fieldText(raw,length=150,required=false) {
  const value=typeof raw==='string' ? raw.trim() : '';
  if (value.length > length || (required && !value)) {
    throw new HttpError(400,required && !value ? 'Заполните обязательные поля.' : 'Текст слишком длинный. Сократите поле и попробуйте снова.');
  }
  return value;
}

function calendarDate(value, required=false) {
  if (!value && !required) return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400,'Укажите дату в календаре.');
  }
  const time = new Date(value+'T00:00:00Z');
  if (Number.isNaN(time.getTime()) || time.toISOString().slice(0,10)!==value) {
    throw new HttpError(400,'Проверьте указанную дату.');
  }
  return value;
}

function pickTime(raw,required=false) {
  if (!raw && !required) return '';
  if (typeof raw !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw)) {
    throw new HttpError(400,'Укажите корректное время.');
  }
  return raw;
}

function studioHours(input,required=false,draft=false) {
  const start=pickTime(input.start,required);
  const end=pickTime(input.end);
  if (!draft && end && (!start || end<=start)) {
    throw new HttpError(400,'Окончание должно быть позже начала.');
  }
  return {start,end};
}

function studioRecord(name,input,existing,id,draft=false) {
  const status={id,hidden:input.hidden===true,deleted:false};
  const image = ()=>({
    image:safeValue(fieldText(input.image,1600),'image'),alt:fieldText(input.alt,220)
  });
  if (name==='events') return {...status,...image(),
    title:fieldText(input.title,180,!draft), description:fieldText(input.description,16000,!draft),
    date:calendarDate(input.date),...studioHours(input,false,draft),
    publishedOn:existing?.publishedOn || '',archived:input.archived===true
  };
  if (name==='teachers') {
    const order=Number(input.order ?? 50);
    if (!Number.isInteger(order) || order<0 || order>999) throw new HttpError(400,'Порядок должен быть числом от 0 до 999.');
    return {...status,...image(),order,
      name:fieldText(input.name,120,!draft),fullName:fieldText(input.fullName,160),
      specialty:fieldText(input.specialty,160,!draft),summary:fieldText(input.summary,1600),
      bio:fieldText(input.bio,16000), experience:fieldText(input.experience,7000),
      expertise:fieldText(input.expertise,7000), certificates:fieldText(input.certificates,7000),
      education:fieldText(input.education,7000)
    };
  }
  const date=calendarDate(input.date,!draft && input.repeat==='once');
  const day=date ? 0 : Number(input.day);
  if (!date && (!Number.isInteger(day) || day<1 || day>7)) throw new HttpError(400,'Выберите день недели или дату.');
  const program=fieldText(input.program,360);
  if (program && !studioSeed.programs.some(p=>p.url===program)) throw new HttpError(400,'Выберите программу из списка.');
  const teacher=fieldText(input.teacher,90);
  if (teacher && !/^[a-z0-9-]{1,90}$/.test(teacher)) throw new HttpError(400,'Выберите преподавателя из списка.');
  return {...status,title:fieldText(input.title,180,!draft), description:fieldText(input.description,2400),
    program, teacher, day, date,...studioHours(input,!draft,draft),
    ...(draft && input.repeat==='once'?{repeat:'once'}:{})
  };
}

async function saveStudio(env,name,input) {
  const store=db(env);
  const read=await store.prepare('SELECT collection,payload,revision FROM studio_content WHERE collection=?').bind(name).first();
  const current=studioState(read,name);
  if (!Number.isInteger(input?.revision) || input.revision !== current.revision) {
    throw new HttpError(409,'Данные уже изменились в другом окне. Обновите список.');
  }
  const items=current.items;
  const target=draftTarget(name,input);
  const saved=target ? await readStudioDraft(env,name,target) : null;
  const token=input.draftToken || '';
  const published=target ? items.find(item=>studioItemKey(name,item)===target) : null;
  if (token !== (saved?.token || '') || (saved && saved.baseline!==storedBaseline(published))) {
    throw draftConflict();
  }
  if (token && input.action) throw new HttpError(400,'Сначала завершите работу с черновиком.');
  if (name==='images') {
    const from=target;
    const to=safeValue(fieldText(input.to,1600),'image');
    const index=items.findIndex(item=>item.from===from);
    if (to && to!==from) {
      if (index >=0) items[index]={from,to};
      else items.push({from,to});
      if (resolveStudioImage(from,items)===from) throw new HttpError(400,'Эти замены образуют цикл. Выберите другой файл.');
    } else if (index>=0) items.splice(index,1);
  } else {
    const id=typeof input.id==='string' ? input.id : '';
    const index=items.findIndex(item=>item.id===id);
    if (input.action==='remove' || input.action==='restore') {
      if (index<0) throw notFound();
      items[index]={...items[index],deleted:input.action==='remove'};
    } else {
      if ((id && index<0 && !saved) || items[index]?.deleted) throw notFound();
      if (!input.item || typeof input.item!=='object') throw new HttpError(400,'Проверьте поля и попробуйте ещё раз.');
      const prefix={events:'event',teachers:'teacher',schedule:'lesson'}[name];
      const newid = id || prefix+'-'+crypto.randomUUID().replace(/-/g,'').slice(0,14);
      const record=studioRecord(name,input.item,items[index],newid);
      if (index>=0) items[index]=record;
      else items.push(record);
    }
  }
  if (items.length>400) throw new HttpError(413,'В разделе достигнут предел записей. Сократите список.');
  const payload=JSON.stringify(items);
  if (payload.length>500000) throw new HttpError(413,'Раздел слишком большой. Сократите описание или число записей.');
  const stamp=new Date().toISOString();
  const writeId=crypto.randomUUID();
  const guard = token ? 'EXISTS' : 'NOT EXISTS';
  const condition=guard+' (SELECT 1 FROM studio_drafts WHERE collection=? AND item_key=?'+(token?' AND token=?':'')+')';
  const checks=token ? [name,target,token] : [name,target];
  const query=read
    ? store.prepare('UPDATE studio_content SET payload=?,revision=revision+1,updated_at=?,last_write=? WHERE collection=? AND revision=? AND '+condition)
      .bind(payload,stamp,writeId,name,current.revision,...checks)
    : store.prepare('INSERT OR IGNORE INTO studio_content(collection,payload,revision,updated_at,last_write) SELECT ?,?,1,?,? WHERE '+condition)
      .bind(name,payload,stamp,writeId,...checks);
  const clear=token ? store.prepare('DELETE FROM studio_drafts WHERE collection=? AND item_key=? AND token=? AND EXISTS (SELECT 1 FROM studio_content WHERE collection=? AND last_write=?)')
    .bind(name,target,token,name,writeId) : null;
  const result=clear ? (await store.batch([query,clear]))[0] : await query.run();
  if (!result.meta.changes) throw new HttpError(409,'Данные уже изменились в другом окне. Обновите список.');
  return {items,revision:current.revision+1,committed:true};
}

function resolveStudioImage(path,replacements) {
  const mapping = replacements instanceof Map ? replacements : new Map(replacements.map(r=>[r.from,r.to]));
  const seen=new Set();
  let current=path;
  while (mapping.has(current)) {
    if (seen.has(current)) return path;
    seen.add(current);
    current=mapping.get(current);
  }
  return current;
}

function applyStudioImages(html,items) {
  if (!items.length) return html;
  const mapping=new Map(items.map(item=>[escapeHtml(item.from),escapeHtml(item.to)]));
  const result=html.replace(/\b(src|href|poster)="([^"]+)"/g,(match,attr,url)=>{
    const replacement=resolveStudioImage(url,mapping);
    return replacement===url ? match : attr+'="'+replacement+'"';
  });
  return result.replace(/(mask-image:url\(")([^"]+)("\))/g,(match,before,url,after)=>{
    const replacement=resolveStudioImage(url,mapping);
    return replacement===url ? match : before+replacement+after;
  });
}

async function imageIndex(env, studio) {
  const {results}=await db(env).prepare('SELECT key,label,live FROM cms_pages WHERE live IS NOT NULL').all();
  const pages=new Map(results.map(row=>[row.key,row]));
  const records=new Map();
  function add(url,label,page,alt='') {
    if (!url || !/^\/(?!\/)|^https:\/\//i.test(url)) return;
    if (!records.has(url)) records.set(url,{source:url,label:alt || label,places:[]});
    const record=records.get(url);
    if (!record.places.some(p=>p.key===page)) record.places.push({key:page,label});
    if (alt && record.label===label) record.label=alt;
  }
  for (const [key,def] of Object.entries(templates)) {
    const row=pages.get(key);
    const state=storedState(row?.live);
    for (const block of def.blocks) {
      const images=block.fields.filter(field=>field.kind==='image');
      for (const field of images) {
        const i=block.fields.indexOf(field);
        const alt=block.fields[i+1]?.label==='Описание изображения' ? readValue(state,block.fields[i+1].id,block.fields[i+1].value) : '';
        add(readValue(state,field.id,field.value),def.label,key,alt);
        const cloneValues=Object.entries(state.patch).filter(([id])=>id.startsWith(field.id+'~'));
        for (const [,value] of cloneValues) add(value,def.label,key,alt);
      }
    }
  }
  for (const row of results) {
    for (const block of storedState(row.live).custom) add(block.image,row.label,row.key,block.alt);
  }
  for (const section of ['events','teachers']) {
    for (const item of studio[section].items) {
      const prefix=section==='events'?'/pages/novosti/':'/pages/teacher/';
      if (!item.deleted) add(item.image,item.title || item.name,prefix+item.id,item.alt);
    }
  }
  for (const item of studio.images.items) add(item.from,'Фотография на сайте','');
  return [...records.values()].map(item=>({...item,current:resolveStudioImage(item.source,studio.images.items)}));
}

function studioText(value) {
  return (value || '').split(/\r?\n/).filter(line=>line.trim()).map(line=>'<p>'+escapeHtml(line)+'</p>').join('');
}

function studioImg(item,cl='') {
  return item.image ? '<img'+(cl?' class="'+cl+'"':'')+' src="'+escapeHtml(item.image)+'" alt="'+escapeHtml(item.alt || '')+'" loading="lazy">' : '';
}

function studioLink(href,label,cl='textlink') {
  return '<a class="'+cl+'" href="'+escapeHtml(href)+'">'+escapeHtml(label)+'</a>';
}

function eventPath(item) {
  return '/pages/novosti/'+item.id;
}

function teacherPath(item) {
  return '/pages/teacher/'+item.id;
}

function formatEvent(item) {
  const date=item.date ? studioDate(item.date) : item.publishedOn ? 'Опубликовано '+item.publishedOn : '';
  return [date,item.start && item.start+(item.end ? '–'+item.end : '')].filter(Boolean).join(' · ');
}

function publicEventCard(item) {
  const time=formatEvent(item);
  return '<a class="directory-card" href="'+escapeHtml(eventPath(item))+'">'+studioImg(item)
    +'<div>'+ (time ? '<span class="eyebrow">'+escapeHtml(time)+'</span>' : '')
    +'<h3>'+escapeHtml(item.title)+'</h3><p>'+escapeHtml(item.description.length>210 ? item.description.slice(0,207)+'…' : item.description)+'</p></div></a>';
}

function eventBand(items,home=false) {
  const active=visibleItems(items).filter(item=>!item.archived).sort((a,b)=>(a.date || '9999').localeCompare(b.date || '9999'));
  const archive=visibleItems(items).filter(item=>item.archived).reverse();
  if (home) {
    const cards=(active.length ? active : archive).slice(0,4).map(publicEventCard).join('');
    return '<section id="announcements" class="homeband"><div class="wrap"><div class="sectionbar"><div><h2>Мероприятия <em>студии</em></h2></div>'
      +studioLink('/pages/novosti','Все мероприятия')+'</div>'
      +(cards ? '<div class="directory-grid">'+cards+'</div>' : '<p>Новые мероприятия появятся здесь.</p>')+'</div></section>';
  }
  return '<section class="wrap interior-hero"><div><h1>Мероприятия <em>студии</em></h1></div></section>'
    +'<section class="wrap page-section">'+(active.length ? '<div class="directory-grid">'+active.map(publicEventCard).join('')+'</div>'
      : '<p>Новых мероприятий пока нет.</p>')+'</section>'
    +(archive.length ? '<section class="homeband warm"><div class="wrap"><h2>Архив</h2><div class="directory-grid">'+archive.map(publicEventCard).join('')+'</div></div></section>' : '');
}

function eventDetail(item) {
  return '<section class="wrap interior-hero'+(item.image ? ' interior-hero--split' : '')+'"><div class="crumbs">'+studioLink('/pages/novosti','Мероприятия','')+'</div>'
    +'<div><p class="eyebrow">'+escapeHtml([item.archived?'Архив':'Мероприятие',formatEvent(item)].filter(Boolean).join(' · '))+'</p>'
    +'<h1>'+escapeHtml(item.title)+'</h1></div>'+studioImg(item,'interior-hero__image')+'</section>'
    +'<section class="homeband warm"><div class="wrap"><div class="readable">'+studioText(item.description)+'</div>'
    +'<div class="page-actions">'+studioLink('/pages/novosti','Все мероприятия')
    +(item.archived?'':studioLink('/pages/zapis?'+new URLSearchParams({program:item.title,time:formatEvent(item)}),'Записаться','btn'))+'</div></div></section>';
}

function teamItems(items) {
  return visibleItems(items).sort((a,b)=>a.order-b.order || a.name.localeCompare(b.name,'ru'));
}

function teamBand(items,home=false) {
  const cards=teamItems(items).map(item=>'<a class="'+(home?'mini-profile':'directory-card')+'" href="'+escapeHtml(teacherPath(item))+'">'
    +studioImg(item)+'<div><h3>'+escapeHtml(item.name)+'</h3><p>'+escapeHtml(item.specialty)+'</p>'
    +(home?'':'<p>'+escapeHtml(item.summary)+'</p>')+'</div></a>').join('');
  return '<section class="homeband"'+(home?' id="instructors"':'')+'><div class="wrap"><div class="sectionbar"><div><h2>'
    +(home?'Преподаватели <em>студии</em>':'Наши <em>преподаватели</em>')+'</h2></div>'
    +(home?studioLink('/teachers','Все преподаватели'):'')+'</div>'
    +(cards ? '<div class="'+(home?'home-team':'directory-grid')+'">'+cards+'</div>' : '<p>Список преподавателей обновляется.</p>')
    +'</div></section>';
}

function teacherDetail(item) {
  const sections=[['Опыт',item.experience],['О преподавателе',item.bio],['Специализация',item.expertise],
    ['Сертификация',item.certificates],['Образование',item.education]];
  const story=sections.filter(([,body])=>body).map(([title,body])=>'<section class="studio-profile-block"><h3>'+title+'</h3>'+studioText(body)+'</section>').join('');
  return '<section class="wrap interior-hero'+(item.image?' interior-hero--split':'')+'"><div class="crumbs">'+studioLink('/teachers','Преподаватели','')+'</div>'
    +'<div><p class="eyebrow">'+escapeHtml(item.specialty)+'</p><h1>'+escapeHtml(item.fullName || item.name)+'</h1>'
    +(item.summary?'<p class="intro">'+escapeHtml(item.summary)+'</p>':'')
    +'<div class="page-actions">'+studioLink('/pages/raspisanie','Выбрать занятие','btn')+'</div></div>'+studioImg(item,'interior-hero__image')+'</section>'
    +(story?'<section class="homeband warm"><div class="wrap readable">'+story+'</div></section>':'');
}

function lessonDuration(item) {
  if (!item.end) return '';
  const min=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5));
  return String(min(item.end)-min(item.start));
}

function lessonRow(item,teachers) {
  const teacher=teachers.find(value=>value.id===item.teacher);
  const time=item.start+(item.end?'–'+item.end:'');
  const label=item.date ? studioDate(item.date) : DAY_NAMES[item.day];
  const target='/pages/zapis?'+new URLSearchParams({program:item.title,time:label+', '+time});
  return '<div class="slot schedule-slot" data-class="'+escapeHtml(item.program)+'" data-duration="'+lessonDuration(item)+'" data-teacher="'+escapeHtml(teacher ? teacherPath(teacher) : '')+'">'
    +'<time>'+escapeHtml(time)+'</time>'
    +'<div>'+(item.program?studioLink(item.program,item.title,'slot-class'):'<strong>'+escapeHtml(item.title)+'</strong>')
    +(item.description?'<p>'+escapeHtml(item.description)+'</p>':'')+'</div><span>'
    +(teacher?studioLink(teacherPath(teacher),teacher.name,'teacher-link'):'Уточняется')+'</span>'+studioLink(target,'Записаться','btn')+'</div>';
}

function scheduleBand(items, teachers, home=false, preferredDay=0) {
  const visible = visibleItems(items);
  const staff = teamItems(teachers);
  const dated=visible.filter(item=>item.date).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start));
  const recurring=visible.filter(item=>!item.date);
  const firstDay=DAY_NAMES.findIndex((_,index)=>index>0 && recurring.some(item=>item.day===index));
  const selected=preferredDay || (firstDay>0 ? firstDay : 1);
  const dayMarkup=DAY_NAMES.slice(1).map((day,i)=>{
    const id='studio-day-'+(i+1);
    return '<button type="button" aria-label="'+day+'" data-day="'+id+'" aria-controls="'+id+'" aria-pressed="'+(i+1===selected)+'"><strong>'+DAY_SHORT[i+1]+'</strong></button>';
  }).join('');
  const panels=DAY_NAMES.slice(1).map((_,i)=>{
    const slots=recurring.filter(item=>item.day===i+1).sort((a,b)=>a.start.localeCompare(b.start));
    return '<div id="studio-day-'+(i+1)+'"'+(i+1===selected?'':' hidden')+'>'
      +(slots.length?slots.map(item=>lessonRow(item,staff)).join('')+'<p class="warm-panel" data-schedule-empty hidden>По выбранным фильтрам занятий нет.</p>':'<p class="warm-panel">В этот день занятий нет.</p>')+'</div>';
  }).join('');
  const selectors=home?'':[
    ['class','Класс','Все классы',studioSeed.programs.map(p=>[p.url,p.label])],
    ['duration','Длительность','Любая длительность',[...new Set(visible.map(lessonDuration).filter(Boolean))].sort((a,b)=>a-b).map(n=>[n,n+' мин'])],
    ['teacher','Преподаватель','Все преподаватели',staff.map(p=>[teacherPath(p),p.name])]
  ].map(([key,title,initial,choices])=>'<label>'+title+'<select aria-label="'+title+'" data-schedule-filter="'+key+'"><option value="">'+initial+'</option>'
    +choices.map(([value,label])=>'<option value="'+escapeHtml(value)+'">'+escapeHtml(label)+'</option>').join('')+'</select></label>').join('');
  const singles=dated.length?'<div class="studio-dates"><h2>Занятия по датам</h2>'+dated.map(item=>'<div class="studio-date"><p class="eyebrow">'+studioDate(item.date)+'</p>'+lessonRow(item,staff)+'</div>').join('')+'</div>':'';
  return '<section class="homeband"'+(home?' id="agenda"':'')+'><div class="wrap" data-schedule><div class="sectionbar"><div>'
    +(home?'<h2>Расписание <em>занятий</em></h2>':'<h1>Расписание <em>занятий</em></h1>')+'</div>'
    +(home?studioLink('/pages/raspisanie','Полное расписание'):'')+'</div>'
    +(selectors?'<div class="schedule-filters">'+selectors+'<button type="button" class="outline-button" data-reset-filters>Сбросить</button></div>':'')
    +'<div class="days" role="group" aria-label="Дни недели">'+dayMarkup+'</div><div class="week-panels" aria-live="polite">'+panels+'</div>'
    +singles+'</div></section>';
}

function studioPage(key,studio) {
  const special={
    replace:new Map(),main:null,label:null,record:false,missing:false
  };
  const events=studio.events.items;
  const teachers=studio.teachers.items;
  if (studio.events.committed) {
    if (key==='/') special.replace.set('block-announcements-1',eventBand(events,true));
    else if (key==='/pages/novosti' || key==='/pages/novosti/kategoriya/obshchie') special.main=eventBand(events);
    else if (key.startsWith('/pages/novosti/')) {
      const item=events.find(value=>eventPath(value)===key);
      if (item) {
        special.record=true;special.missing=item.hidden || item.deleted;
        special.main=eventDetail(item);special.label=item.title;
      }
    }
  }
  if (studio.teachers.committed) {
    if (key==='/') special.replace.set('block-instructors-1',teamBand(teachers,true));
    else if (key==='/teachers') special.main=teamBand(teachers);
    else if (key.startsWith('/pages/teacher/')) {
      const item=teachers.find(value=>teacherPath(value)===key);
      if (item) {
        special.record=true;special.missing=item.hidden || item.deleted;
        special.main=teacherDetail(item);special.label=item.name;
      }
    }
  }
  if (studio.schedule.committed || studio.teachers.committed) {
    if (key==='/') special.replace.set('block-agenda-1',scheduleBand(studio.schedule.items,teachers,true));
    if (key==='/pages/raspisanie') special.main=scheduleBand(studio.schedule.items,teachers,false,studio.schedule.previewDay);
  }
  return special;
}

async function studioApi(request,url,env) {
  const name=url.pathname.split('/').at(-1);
  if (request.method==='GET' && name==='overview') {
    const studio=await studioCollections(env);
    return json({...studio,programs:studioSeed.programs,drafts:await listStudioDrafts(env)});
  }
  if (request.method==='POST' && name==='draft') return json(await saveStudioDraft(env,await readJson(request)));
  if (request.method==='POST' && name==='discard-draft') return json(await dismissStudioDraft(env,await readJson(request)));
  if (request.method==='GET' && name==='draft-preview') return studioDraftPreview(env,url);
  if (request.method==='GET' && name==='photos') {
    const studio=await studioCollections(env);
    return json(await imageIndex(env,studio));
  }
  if (request.method==='POST' && STUDIO_NAMES.includes(name)) {
    return json(await saveStudio(env,name,await readJson(request)));
  }
  throw notFound();
}

