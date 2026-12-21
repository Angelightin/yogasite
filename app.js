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
        const values = {class:lesson,teacher,duration};
        slot.hidden = filters.some(filter => filter.value && values[filter.dataset.scheduleFilter] !== filter.value);
      }
      const empty = day.querySelector('[data-schedule-empty]');
      const visible=slots.some(slot => !slot.hidden);
      if (empty) empty.hidden = visible;
      if (day.classList.contains('studio-date')) day.hidden = !visible;
    });
  }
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
  studioLocation.prepend(name);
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
