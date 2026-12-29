const menu = document.querySelector('.menu-btn');
const sheet = document.querySelector('#navsheet');
function setMenu(open) {
  if (!menu || !sheet) return;
  menu.setAttribute('aria-expanded', String(open));
  menu.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  sheet.hidden = !open;
}
menu?.addEventListener('click', () => setMenu(sheet.hidden));
sheet?.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
document.addEventListener('click', event => { if (!event.target.closest('header')) setMenu(false); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && sheet && !sheet.hidden) { setMenu(false); menu.focus(); }
});
const booking = document.querySelector('#booking');
document.querySelectorAll('.book').forEach(button => button.addEventListener('click', () => booking ? booking.showModal() : location.assign('/pages/zapis')));
booking?.querySelector('.dismiss')?.addEventListener('click', () => booking.close());
booking?.addEventListener('click', event => {
  if (event.target !== booking) return;
  const box = booking.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) booking.close();
});
const photo = document.querySelector('#heroimg');
const caption = document.querySelector('#caption');
const count = document.querySelector('#count');
if (photo && caption && count) {
  const slides = [{src:photo.getAttribute('src'),alt:photo.alt,caption:caption.textContent}];
  document.querySelectorAll('[data-gallery-slide]').forEach(item => {
    const image=item.querySelector('img');
    if (image?.getAttribute('src')) slides.push({
      src:image.getAttribute('src'),alt:image.alt,caption:item.querySelector('span')?.textContent || ''
    });
  });
  const digits = number => String(number).padStart(2,'0');
  let slideIndex = 0;
  count.textContent='01 / '+digits(slides.length);
  document.querySelectorAll('[data-slide]').forEach(button => button.addEventListener('click', () => {
    slideIndex = (slideIndex + Number(button.dataset.slide) + slides.length) % slides.length;
    const slide=slides[slideIndex];
    if (slide.src) photo.src=slide.src;
    photo.alt=slide.alt;
    caption.textContent=slide.caption;
    count.textContent=digits(slideIndex+1)+' / '+digits(slides.length);
  }));
}
const people = Array.from(document.querySelectorAll('[data-person]'));
function selectPerson(button) {
  people.forEach(item => {
    const selected = item === button;
    item.setAttribute('aria-pressed', String(selected));
    document.getElementById('bio-' + item.dataset.person).hidden = !selected;
  });
}
people.forEach((button,index) => {
  button.addEventListener('click', () => selectPerson(button));
  button.addEventListener('keydown', event => {
    const step = {ArrowLeft:-1, ArrowRight:1}[event.key];
    if (!step) return;
    event.preventDefault();
    const next = people[(index + step + people.length) % people.length];
    next.focus();
    selectPerson(next);
  });
});

const dayButtons = document.querySelectorAll('[data-day]');
dayButtons.forEach(button => button.addEventListener('click', () => {
  dayButtons.forEach(item => {
    const selected = item === button;
    item.setAttribute('aria-pressed',String(selected));
    document.getElementById(item.dataset.day).hidden = !selected;
  });
}));
function selectLinkedPerson() {
  const key = location.hash.slice(1).replace(/^teacher-/, '');
  const button = people.find(item => item.dataset.person === key);
  if (button) selectPerson(button);
}
window.addEventListener('hashchange', selectLinkedPerson);
selectLinkedPerson();
const requestForm = document.querySelector('[data-booking-form]');
if (requestForm) {
  const params = new URLSearchParams(location.search);
  const isFeedback = requestForm.dataset.purpose === 'feedback';
  for (const key of ['program', 'time']) {
    const field = requestForm.elements[key];
    if (field) field.value = (params.get(key) || '').slice(0, 160);
  }
  requestForm.addEventListener('submit', event => {
    event.preventDefault();
    const fields = new FormData(requestForm);
    const subject = isFeedback ? 'Обратная связь' : 'Запись на занятие';
    const lines = [
      isFeedback ? 'Здравствуйте! У меня вопрос к студии.' : 'Здравствуйте! Хочу записаться на занятие.',
      'Имя: ' + fields.get('name'),
      'Телефон: ' + fields.get('phone')
    ];
    for (const [key,label] of [['email','Почта'],['message','Комментарий'],['program','Занятие'],['time','Время']]) {
      if (fields.get(key)) lines.push(label + ': ' + fields.get(key));
    }
    location.href = (requestForm.getAttribute('action') || 'mailto:yogastudio96@yandex.ru') + '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(lines.join('\n'));
  });
}

const schedulePanel = document.querySelector('[data-schedule]');
if (schedulePanel) {
  const homeWeek=schedulePanel.closest('#agenda');
  if(homeWeek){
    schedulePanel.querySelector('.days')?.insertAdjacentHTML('beforebegin','<div class="schedule-filters studio-filters"><label>Направление<select data-schedule-filter="format"><option value="">Все занятия</option><option>Йога</option><option>Пилатес</option><option>Телесная терапия</option><option>Медитация</option><option>Растяжка</option><option>Другие занятия</option></select></label><label>Время<select data-schedule-filter="period"><option value="">Весь день</option><option>Утро</option><option>День</option><option>Вечер</option></select></label><button class="outline-button" type="button" data-reset-filters>Сбросить</button></div>');
    const today=new Date(new Date().toLocaleString('en-US',{timeZone:'Asia/Yekaterinburg'}));
    dayButtons[(today.getDay()+6)%7]?.click();
  }
  const filters = Array.from(schedulePanel.querySelectorAll('[data-schedule-filter]'));
  function updateSchedule() {
    schedulePanel.querySelectorAll('.week-panels > div, .studio-date').forEach(day => {
      const slots = Array.from(day.querySelectorAll('.schedule-slot'));
      for (const slot of slots) {
        const lesson = slot.querySelector('.slot-class')?.getAttribute('href') || slot.dataset.class;
        const teacher = slot.querySelector('.teacher-link')?.getAttribute('href') || slot.dataset.teacher;
        const hours = slot.querySelector('time')?.textContent.match(/\d{1,2}:\d{2}/g);
        const toMin = time => time.split(':').reduce((hour,part)=>hour*60+Number(part),0);
        const duration = hours?.length===2 ? String(toMin(hours[1])-toMin(hours[0])) : slot.dataset.duration;
        const title=slot.querySelector('.slot-class,strong')?.textContent||'';
        const format=/пилатес/i.test(title)?'Пилатес':/телесн/i.test(title)?'Телесная терапия':/медит/i.test(title)?'Медитация':/растяж/i.test(title)?'Растяжка':/yoga|йог|ознакомит|основной|начальный|здоровая спина/i.test(title+' '+lesson)?'Йога':'Другие занятия';
        const hour=Number(hours?.[0].split(':')[0]);
        const values = {class:lesson,teacher,duration,format,period:hour<12?'Утро':hour<17?'День':'Вечер'};
        slot.hidden = filters.some(filter => filter.value && values[filter.dataset.scheduleFilter] !== filter.value);
      }
      const empty = day.querySelector('[data-schedule-empty]');
      const visible=slots.some(slot => !slot.hidden);
      if (empty) empty.hidden = visible;
      if (day.classList.contains('studio-date')) day.hidden = !visible;
    });
    if(homeWeek){
      const available=Array.from(dayButtons).filter(b=>document.getElementById(b.dataset.day)?.querySelector('.schedule-slot:not([hidden])'));
      if(available.length&&!available.some(b=>b.getAttribute('aria-pressed')==='true'))available[0].click();
      for(const b of dayButtons)b.classList.toggle('no-match',!available.includes(b));
    }
  }
  if(homeWeek)updateSchedule();
  filters.forEach(filter => filter.addEventListener('change', updateSchedule));
  schedulePanel.querySelector('[data-reset-filters]')?.addEventListener('click', () => {
    filters.forEach(filter => { filter.value = ''; });
    updateSchedule();
  });
}


/* Public presentation only; leave site templates and CMS field IDs intact. */
const studioLocation = document.querySelector('.topline .location');
if (studioLocation && !studioLocation.querySelector('.studio-name')) {
  const name = document.createElement('span');
  name.className = 'studio-name';
  name.textContent = 'Студия йоги Натальи Лопарёвой';
  name.textContent='Студия йоги Айенгара Натальи Лопарёвой';
  studioLocation.replaceChildren(name);
  studioLocation.insertAdjacentHTML('beforeend','<strong>Йога рядом с домом</strong><span>Эльмаш · Ристлянда, 15, офис 82</span><a class="call-studio" href="tel:+79826922388">+7 (982) 692-23-88</a>');
}

const sentenceSplitter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('ru', {granularity:'sentence'}) : null;
function makeParagraph(text) {
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  return paragraph;
}
function sentenceList(text) {
  return sentenceSplitter ? Array.from(sentenceSplitter.segment(text), part => part.segment.trim()).filter(Boolean) : [text];
}
function paragraphGroups(sentences, size = 2) {
  const groups = [];
  for (let i=0; i<sentences.length; i+=size) groups.push(makeParagraph(sentences.slice(i,i+size).join(' ')));
  return groups;
}
document.querySelectorAll('.source-content p, .readable p, .studio p').forEach(paragraph => {
  if (paragraph.children.length || paragraph.textContent.length < 430 || paragraph.parentElement.matches('figcaption')) return;
  const sentences = sentenceList(paragraph.textContent.replace(/\s+/g,' ').trim());
  if (sentences.length < 4) return;
  const groups = paragraphGroups(sentences,3);
  paragraph.textContent = groups.shift().textContent;
  paragraph.after(...groups);
});


// Keep CMS links, portraits, pricing and schedule rows as the source of truth.
function studioRail(track,label,cover=false,onVisible){
  if(!track || !track.children.length) return;
  track.classList.add('studio-rail');
  track.setAttribute('role','group');
  track.setAttribute('aria-label',label);
  track.tabIndex=0;
  const items=Array.from(track.children);
  if(items.length===1)return;
  const nav=document.createElement('div');
  nav.className='rail-nav';
  nav.innerHTML='<button type="button">‹</button><span aria-live="polite"></span><button type="button">›</button>';
  track.after(nav);
  const [prev,next]=nav.querySelectorAll('button');
  prev.setAttribute('aria-label',label+' — назад');
  next.setAttribute('aria-label',label+' — дальше');
  const step=()=>items[1].offsetLeft-items[0].offsetLeft;
  const current=()=>Math.round(track.scrollLeft/step())||0;
  function refresh(){
    nav.hidden=track.scrollWidth<=track.clientWidth+1;
    const i=current();
    const shown=Math.max(1,Math.round(track.clientWidth/step()));
    nav.querySelector('span').textContent=(i+1)+(shown>1?'–'+Math.min(i+shown,items.length):'')+' / '+items.length;
    onVisible?.(i,shown);
    if(cover) items.forEach((v,j)=>{if(j!==i && v.tagName==='VIDEO')v.pause();});
  }
  function move(delta){
    const max=Math.round((track.scrollWidth-track.clientWidth)/step());
    const i=(current()+delta+max+1)%(max+1);
    track.scrollTo({left:i*step(),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  prev.onclick=()=>move(-1);next.onclick=()=>move(1);
  track.addEventListener('keydown',e=>{
    if(e.target.tagName==='VIDEO'||!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();move(e.key==='ArrowRight'?1:-1);
  });
  track.addEventListener('scroll',refresh,{passive:true});
  new ResizeObserver(refresh).observe(track);
  refresh();
}
function studioHome(){
  const q=s=>document.querySelector(s);
  const main=q('main'),hero=q('.hero'),classes=q('#classes'),agenda=q('#agenda');
  if(!hero||!classes||!agenda||!q('.herotext'))return;
  main.classList.add('studio-home');
  const photo=q('#heroimg');
  let cover=q('.studio-cover');
  if(!cover){
    cover=document.createElement('div');cover.className='studio-cover';
    [q('#studio img')||q('[data-gallery-slide] img'),photo,q('[data-gallery-slide]:last-child img')].filter(Boolean).forEach((img,i)=>{
      const copy=img.cloneNode();copy.removeAttribute('id');copy.loading=i?'lazy':'eager';
      if(!i)copy.fetchPriority='high';
      cover.append(copy);
    });
  }
  const gallery=document.createElement('section');
  gallery.className='cover-frame';gallery.append(cover);hero.before(gallery);
  hero.replaceChildren(q('.herotext'));
  studioRail(cover,'Фото и видео студии',true);
  q('.herotext .eyebrow').innerHTML='<b></b>Студия йоги Натальи Лопарёвой';
  q('.herotext h1').textContent='Йога Айенгара';
  q('.herotext .intro').textContent='Екатеринбург, Эльмаш · Малые группы';
  q('.herotext .schedule').innerHTML='Расписание';
  q('.herotext .booking-pair small').textContent='Пробное занятие · 350 ₽';
  q('.herotext .schedule').href='#agenda';
  const cards=q('#classes .cards');
  const card=(url,image,title,body)=>{
    const a=document.createElement('a');a.className='card';a.href=url;
    a.innerHTML='<img loading="lazy" alt=""><div><h3></h3><p></p><span class="textlink">Подробнее</span></div>';
    a.querySelector('img').src=image;a.querySelector('h3').textContent=title;
    a.querySelector('p').textContent=body;return a;
  };
  if(cards){
    const old=[...cards.children];
    const program=(slug,img,title,body)=>card('/pages/programms/'+slug+'.html',img,title,body);
    cards.replaceChildren(
      program('yoga-ayengara-oznokomitel-nyy-klass',old[0]?.querySelector('img')?.src||'/assets/practice-group.webp','Йога Айенгара','Для первого знакомства с йогой. Учимся выстраивать позы с помощью ремней, блоков и одеял.'),
      program('pilates','/assets/studio-props.webp','Пилатес','Если хочется укрепить мышцы корпуса. Сочетаем плавные движения с дыханием и учимся держать равновесие.'),
      program('gruppovaya-telesnaya-terapiya','/assets/studio-source/studio-396713411d088e.webp','Телесная терапия','Для тех, кто хочет лучше замечать напряжение и свои реакции. Наблюдаем за ощущениями в небольшой группе.'),
      card('/pages/zapis?program=Медитация','/assets/studio-hall.webp','Медитация','Спокойная практика внимания к дыханию и ощущениям в теле. Оставьте заявку, чтобы узнать время ближайшей встречи.'),
      card('/pages/zapis?program=Растяжка','/assets/practice-class.webp','Растяжка','Для тех, кому хочется больше свободы в движении. Работаем в комфортной амплитуде. Уточните время у студии.'),
      card('/pages/zapis?program=Массаж','/assets/practice-individual.webp','Массаж','Индивидуальная встреча. Напишите нам, чтобы обсудить формат массажа, стоимость и удобное время.'),
      program('yoga-ayengara-zdorovaya-spina','/assets/practice-ropes.webp','Здоровая спина','Если много сидите, познакомьтесь с практикой для спины и плечевого пояса.'),
      ...old.slice(1));
    q('#classes .other')?.remove();
    const extra=q('[data-collection="courses"]');
    extra?.querySelectorAll('article>a').forEach(link=>{link.className='card';cards.append(link);});
    extra?.remove();
    q('#iyengar')?.remove();
    // Each shortcut leads to a real slide. Keep older deep links usable.
    const options=[
      ['iyengar','Йога Айенгара','M2 10q5 0 10 5 5-5 10-5-1 10-10 10T2 10ZM8 11q0-3 4-8 4 5 4 8M12 15v5'],
      ['pilates','Пилатес','M4 13a8 8 0 1 1 16 0 8 8 0 1 1-16 0M3 21h18M5 10q4 5 14 0M5 15q5 5 14 0'],
      ['body-practice','Телесные практики','M12 21S2 15 2 9a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-10 12-10 12ZM2 12h6l2-3 3 6 2-3h7'],
      ['meditation','Медитация','M2 17h20M6 14a6 6 0 0 1 12 0M12 2v3M3 6l2 2M21 6l-2 2M6 21h12'],
      ['stretch','Растяжка','M3 21q4-9 12-12M6 7q8 6 15-3M11 12l5 8h5M12 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
      ['massage','Массаж','M4 21q3-8 11-13M7 16Q2 5 20 3q1 18-13 13ZM9 13l6 1']
    ];
    const guide=document.createElement('nav');
    guide.className='practice-guide';
    guide.setAttribute('aria-label','Направления студии');
    q('.herotext .intro').after(guide);
    const picker=document.createElement('div');
    picker.className='class-picker';
    picker.setAttribute('role','group');
    picker.setAttribute('aria-label','Выберите направление');
    cards.before(picker);
    options.forEach(([id,title,path],i)=>{
      const slide=cards.children[i];
      slide.id=id;
      if(i>=3)slide.querySelector('.textlink').textContent='Уточнить время';
      const link=document.createElement('a');
      link.href='#'+id;
      link.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
      link.append(title);
      guide.append(link);
    });
    function choose(slide,fromHero=false){
      cards.scrollTo({left:slide.offsetLeft-cards.firstElementChild.offsetLeft,behavior:'instant'});
      if(fromHero){
        slide.focus({preventScroll:true});
        const start=innerHeight<720 ? picker : classes;
        start.scrollIntoView({block:'start'});
      }
    }
    [...cards.children].forEach((slide,i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=options[i]?.[1]||slide.querySelector('h3')?.textContent||slide.innerText.split('\n')[0];
      button.onclick=()=>choose(slide);
      picker.append(button);
    });
    guide.addEventListener('click',event=>{
      const link=event.target.closest('a');
      if(!link||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      choose(q(link.hash),true);
    });
    studioRail(cards,'Занятия',false,(first,count)=>{
      [...picker.children].forEach((btn,i)=>{
        const state=String(i>=first&&i<first+count);
        if(btn.getAttribute('aria-pressed')!==state)btn.setAttribute('aria-pressed',state);
      });
    });
    q('#regular-classes')?.remove();
    if(location.hash==='#regular-classes')classes.scrollIntoView();
    const initial=options.find(([id])=>location.hash==='#'+id);
    if(initial)requestAnimationFrame(()=>choose(q('#'+initial[0]),true));
  }
  const team=q('#instructors'),studio=q('#studio'),prices=q('#prices'),events=q('#announcements');
  let anchor=classes;
  for(const section of [events,agenda,team,studio,prices,q('#first-visit')]){
    if(section){anchor.after(section);anchor=section;}
  }
  team?.querySelectorAll('.mini-profile:nth-child(-n+2) img').forEach(img=>img.loading='eager');
  studioRail(team?.querySelector('.home-team'),'Преподаватели');
  if(studio){
    const hallImages=[...document.querySelectorAll('#hall img')];
    studio.className='homeband warm';
    studio.innerHTML='<div class="wrap"><h2>О <em>студии</em></h2><div class="space-list"></div></div>';
    const list=studio.querySelector('.space-list');
    list.append(card('/pages/o-studii.html','/assets/practice-hero.webp','Как мы занимаемся','Преподаватель сначала показывает позу, а затем помогает каждому найти подходящий вариант.'),
      card('/pages/zal.html',hallImages[0]?.src||'/assets/studio-hall.webp','Светлый зал на Эльмаше','Вход с улицы, переулок Ристлянда, 15, офис 82. Здесь есть место для групповых и индивидуальных занятий.'),
      card('/pages/zal.html','/assets/studio-props.webp','Всё для практики','Коврики, ремни, опорные блоки и болстеры уже есть в зале. Возьмите только удобную одежду.'),
      card('/pages/istoriya-studii.html',hallImages[1]?.src||'/assets/studio-hall.webp','История студии','Как появилась студия Натальи Лопарёвой и с чего начинались занятия на Эльмаше.'));
    q('#hall')?.remove();studioRail(list,'О студии');
  }
  prices?.querySelector('h2')?.insertAdjacentHTML('afterend','<p class="trial">Пробное занятие <strong>350 ₽</strong></p>');
  prices?.insertAdjacentHTML('afterend','<section class="homeband feedback"><div class="wrap"><div class="sectionbar"><h2>Отзывы <em>учеников</em></h2><a class="textlink" href="/pages/review.html">Все отзывы</a></div><div class="quotes"><a href="/pages/review/586.html">«После йоги хочется жить. Ощущаешь себя молодой и сильной»<small>Людмила</small></a><a href="/pages/review/otzyv-ot-ekateriny-evstigneevoy.html">«Очень нравится ходить на йогу к Наталье, занимаюсь здесь уже год, моя поясница и спина благодарят каждое занятие»<small>Екатерина Евстигнеева</small></a></div></div></section>');
  q('#first-visit details:last-of-type')?.insertAdjacentHTML('afterend','<details><summary>Чем пилатес отличается от йоги Айенгара?</summary><p>В пилатесе больше плавных повторений и внимания к мышцам корпуса. В йоге Айенгара мы дольше остаёмся в позах и используем опоры.</p></details><details><summary>Как подготовиться к телесной группе?</summary><p>Уточните у ведущего формат встречи и условия участия. Выберите одежду, в которой удобно двигаться, и заранее обсудите свои вопросы.</p></details>');
  const contact=q('main > section:last-child .wrap');
  if(contact?.querySelector('a[href^="tel:"]')){
    contact.insertAdjacentHTML('beforeend','<p>Екатеринбург, пер. Ристлянда, 15, офис 82 · Вход с улицы</p><a class="btn" href="/pages/zapis">Записаться на занятие</a><iframe class="studio-map" loading="lazy" title="Студия на карте Екатеринбурга" src="https://yandex.ru/map-widget/v1/?um=constructor%3A2d10cc85283b381c1589fbc1589d6552698b5fd3d7778283b60707d8f1bb2326&amp;source=constructor"></iframe>');
  }
  const reviews=q('[data-collection="reviews"]');
  if(reviews&&q('.feedback .quotes'))q('.feedback .quotes').before(reviews);
  if(location.hash==='#announcements')events?.scrollIntoView();

}
studioHome();

function studioNavigation(){
  const homepage=!!document.querySelector('.studio-home');
  const nav=document.querySelector('.topline .wide');
  if(!nav)return;
  const target=homepage?'#announcements':'/#announcements';
  nav.insertAdjacentHTML('afterbegin','<a class="to-news" href="'+target+'">Анонсы</a>');
  const sheet=document.querySelector('#navsheet');
  const newsLinks=sheet?.querySelectorAll('a[href*="/novosti"]');
  if(newsLinks?.length){
    newsLinks[0].textContent='Анонсы студии';newsLinks[0].href=target;
  }else sheet?.insertAdjacentHTML('afterbegin','<a class="wrap to-news" href="'+target+'">Анонсы студии</a>');
  nav.closest('header').insertAdjacentHTML('beforeend','<nav class="phone-shortcuts" aria-label="Быстрые ссылки"><a href="'+target+'">Анонсы</a><a href="'+(homepage?'#agenda':'/pages/raspisanie')+'">Расписание</a><a href="/pages/zapis">Записаться</a></nav>');
  if(sheet)sheet.before(nav.closest('header').querySelector('.phone-shortcuts'));
  const gallery=document.querySelector('.portrait-list');
  if(gallery){
    // Use equal slide widths for portraits of different proportions.
    for(const photo of [...gallery.children]){
      if(!gallery.querySelector('.portrait-frame'))photo.loading='eager';
      const frame=document.createElement('div');
      frame.className='portrait-frame';
      photo.replaceWith(frame);
      frame.append(photo);
    }
    studioRail(gallery,'Фотографии преподавателя');
  }
  if(!homepage){
    const records=document.querySelector('[data-collection]');
    const heading=document.querySelector('main .interior-hero');
    if(records&&heading)heading.after(records);
    if(location.pathname.includes('/programms')&&document.querySelector('.directory-grid')&&!document.querySelector('.record-page')){
      const list=document.querySelector('.directory-grid');
      if(!list.querySelector('[href*="Медитация"]')&&/\/programms(?:\.html)?\/?$/.test(location.pathname))
        list.insertAdjacentHTML('beforeend','<a class="directory-card" href="/pages/zapis?program=Медитация"><img src="/assets/studio-hall.webp" loading="lazy" alt=""><div><h3>Медитация</h3><p>Практика внимания к дыханию и ощущениям в теле. Уточнить время встречи.</p></div></a>');
    }
  }
  for(const action of document.querySelectorAll('.btn')){
    if(action.textContent.trim().startsWith('Записаться'))action.classList.add('signup');
  }
}
studioNavigation();

const newsTrack = document.querySelector('#announcements .directory-grid');
const newsCards = newsTrack ? Array.from(newsTrack.querySelectorAll(':scope > a.directory-card')) : [];
if (newsCards.length > 1) {
  newsTrack.classList.add('news-track');
  newsTrack.setAttribute('role','group');
  newsTrack.setAttribute('aria-label','Лента анонсов студии');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const controls = document.createElement('div');
  controls.className = 'news-controls';
  const indicator = document.createElement('span');
  indicator.className = 'news-index';
  function button(label, content, className = '') {
    const el = document.createElement('button');
    el.type = 'button'; el.className = className;
    el.setAttribute('aria-label', label); el.textContent = content;
    return el;
  }
  const previous = button('Предыдущий анонс','‹','circle news-step');
  const next = button('Следующий анонс','›','circle news-step');
  controls.append(previous, indicator, next);
  newsTrack.after(controls);
  let current=0, timer=0, auto=!motion.matches, inView=false, hovered=false;
  function update() { indicator.textContent=(current+1)+' из '+newsCards.length; }
  function position(card) { return card.offsetLeft - newsCards[0].offsetLeft; }
  function show(index, manual=false) {
    if (manual) { auto=false;  }
    current=(index+newsCards.length)%newsCards.length;
    newsTrack.scrollTo({left:position(newsCards[current]),behavior:motion.matches?'instant':'smooth'});
    update();
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (auto && inView && !hovered && !document.hidden && !newsTrack.contains(document.activeElement)) {
      timer=setTimeout(()=>{auto=false;show(current+1);},7000);
    }
  }
  let ticking=false;
  newsTrack.addEventListener('scroll',()=>{
    if (ticking) return;
    ticking=true; requestAnimationFrame(()=>{
      ticking=false;
      current=newsCards.reduce((best,card,i)=>Math.abs(position(card)-newsTrack.scrollLeft)<Math.abs(position(newsCards[best])-newsTrack.scrollLeft)?i:best,0);
      update();
    });
  },{passive:true});
  const stopAuto=()=>{auto=false;schedule();};
  newsTrack.addEventListener('pointerdown',stopAuto,{passive:true});
  newsTrack.addEventListener('wheel',event=>{if(Math.abs(event.deltaX)>Math.abs(event.deltaY)) stopAuto();},{passive:true});
  newsTrack.addEventListener('keydown',event=>{
    const step={ArrowLeft:-1,ArrowRight:1}[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const index=(current+step+newsCards.length)%newsCards.length;
    newsCards[index].focus({preventScroll:true});
    show(index,true);
  });
  previous.addEventListener('click',()=>show(current-1,true));
  next.addEventListener('click',()=>show(current+1,true));
  const newsSection=newsTrack.closest('section');
  newsSection.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse'){hovered=true;schedule();}});
  newsSection.addEventListener('pointerleave',()=>{hovered=false;schedule();});
  newsTrack.addEventListener('focusin',schedule);
  newsTrack.addEventListener('focusout',()=>requestAnimationFrame(schedule));
  document.addEventListener('visibilitychange',schedule);
  motion.addEventListener('change',()=>{if(motion.matches)stopAuto();});
  if ('IntersectionObserver' in window) {
    const observer=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;schedule();},{threshold:.45});
    observer.observe(newsTrack);
  }
  update();
}
