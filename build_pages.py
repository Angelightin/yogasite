"""Build the studio's interior pages. Run python build_pages.py from any location."""
from collections import defaultdict
from html import escape
from pathlib import Path
from urllib.parse import urlencode
import json
import re

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'site'
DATA = json.loads((ROOT / 'content.json').read_text(encoding='utf-8'))
PAGES = DATA['pages']
ORIGINAL = json.loads((ROOT / 'original-content.json').read_text(encoding='utf-8'))
SCHEDULE = ORIGINAL['schedule'] or DATA['schedule']
SOURCE_PAGES = ORIGINAL['pages']
BOOK = '/zapis'
DIRECTORY = '/stranicy'
TRANSLIT = dict(zip('абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
                    'a b v g d e yo zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya'.split()))
HOME_FILE = DIST / 'index.html'


def href(key):
    if key in ('/', '/teacher'):
        return {'/': '/index.html', '/teacher': '/teachers.html'}[key]
    path = ''.join(TRANSLIT.get(c, c) for c in key.lower())
    return '/pages' + path.replace('_', '-') + '.html'


def esc(txt):
    return escape(str(txt), quote=True)


def link(key, label, cls='textlink'):
    return f'<a class="{cls}" href="{esc(href(key))}">{esc(label)}</a>'


def booking(label='Записаться', **context):
    suffix = '?' + urlencode(context) if context else ''
    return f'<a class="btn" href="{href(BOOK)}{esc(suffix)}">{esc(label)}</a>'


def asset(name, alt='', cls=''):
    return f'<img class="{cls}" src="/assets/{name}.webp" alt="{esc(alt)}" loading="lazy">'


def heading(value, last_em=False):
    if not last_em or ' ' not in value:
        return esc(value)
    a, b = value.rsplit(' ', 1)
    return f'{esc(a)} <em>{esc(b)}</em>'


def label_for(key):
    p = PAGES[key]
    return p.get('label', p['title'])


def crumbs(section):
    return '<nav class="crumbs" aria-label="Хлебные крошки">' + link('/', 'Главная', '') + (
        f'<span aria-hidden="true">/</span>{link(section, label_for(section), "")}' if section else '') + '</nav>'


def intro(title, text='', section=None, eyebrow='', image=None, actions='', alt=''):
    photo = asset(image, alt, 'interior-hero__image') if image else ''
    info = f'<p class="intro">{esc(text)}</p>' if text else ''
    top = f'<p class="eyebrow flour"><b></b>{esc(eyebrow)}</p>' if eyebrow else ''
    actions = f'<div class="page-actions">{actions}</div>' if actions else ''
    css = ' interior-hero--split' if image else ''
    return f'''<section class="wrap interior-hero{css}">
  {crumbs(section)}
  <div>{top}<h1>{heading(title, True)}</h1>{info}{actions}</div>
  {photo}
</section>'''


def section(title, content, cls=''):
    return f'<section class="homeband {cls}"><div class="wrap"><h2>{heading(title, True)}</h2>{content}</div></section>'


def source_content(key, fallback=''):
    """Render the sanitized content collected from the corresponding public page."""
    blocks = SOURCE_PAGES.get(key, {}).get('sections', [])
    if not any(item['html'] for item in blocks):
        return fallback
    parts = []
    for item in blocks:
        if item['html']:
            title = f'<h3>{esc(item["title"])}</h3>' if item['title'] else ''
            parts.append(title + item['html'])
    return '<div class="source-content">' + ''.join(parts) + '</div>'


def gallery(images, label):
    if not images:
        return ''
    figures = ''.join(
        f'<a href="{file}" aria-label="{esc(label)}, фото {index}">'
        f'<img src="{file}" alt="{esc(label)}, фото {index}" loading="lazy"></a>'
        for index,file in enumerate(images,1)
    )
    return f'<div class="photo-grid source-gallery">{figures}</div>'


def paragraphs(items):
    return '<div class="readable">' + ''.join(f'<p>{esc(text)}</p>' for text in items) + '</div>'


def cards(keys, variant=''):
    entries = []
    for key in keys:
        p = PAGES[key]
        origin = SOURCE_PAGES.get(key, {})
        original_image = origin.get('card_image')
        img = (f'<img src="{original_image}" alt="" loading="lazy">' if original_image
               else asset(p['image']) if p.get('image') else '')
        desc = origin.get('card_description') or p.get('description') or p.get('author') or ''
        support = f'<p>{esc(desc)}</p>' if desc else ''
        entries.append(f'''<a href="{href(key)}" class="directory-card">
  {img}<div>{review_stars(origin.get('rating')) if variant == 'review-list' else ''}<h3>{esc(label_for(key))}</h3>{support}</div>
</a>''')
    return f'<div class="directory-grid {variant}">' + ''.join(entries) + '</div>'


def related(items):
    return '<div class="page-actions">' + ''.join(link(key, label) for key, label in items) + '</div>'


def tabs(items, current):
    return '<nav class="filter-links" aria-label="Разделы">' + ''.join(
        f'<a href="{href(key)}"{" aria-current=page" if key == current else ""}>{esc(label)}</a>' for key, label in items
    ) + '</nav>'


def catalog(key):
    filters = [
        ('/programms', 'Все занятия'), ('/practice-type/group-classes', 'Групповые'),
        ('/practice-type/individual-classes', 'Индивидуальные'),
        ('/telesno-orient', 'Телесные практики'), ('/practice-type/massazh', 'Массаж'),
        ('/practice-type/медитация', 'Медитация'), ('/practice-type/online-classes', 'Онлайн'),
        ('/practice-type/workshops', 'Мастер-классы'),
    ]
    classes = DATA['classes']
    visible = {
        '/programms': [6, 0, 10, 2, 7, 9, 8, 1, 3, 4, 5, 11],
        '/telesno-orient': [8, 11, 7, 9],
        '/practice-type/group-classes': [6, 0, 10, 2, 9, 8, 1, 3, 4, 5, 11],
        '/practice-type/individual-classes': [7],
    }.get(key, [])
    note = 'Найдите формат для знакомства со студией или регулярной практики.'
    top = intro(label_for(key), note, None if key == '/programms' else '/programms', 'Практика')
    source_keys = ORIGINAL['cats'].get(key, [])
    visible_keys = list(dict.fromkeys(source_keys + [classes[i] for i in visible])) if key == '/programms' else (
        source_keys or [classes[i] for i in visible])
    content = cards(visible_keys) if visible_keys else (
        '<div class="warm-panel"><h2>Пока нет занятий</h2>'
        '<p>По этому направлению можно уточнить набор у администратора.</p>'
        + related([('/programms', 'Все занятия'), ('/contacts', 'Связаться со студией')]) + '</div>')
    return top + f'<section class="wrap page-section">{tabs(filters, key)}{content}</section>'


CLASS_DETAILS = [
    ('Начальный уровень', 'Преподаватель последовательно показывает базовые асаны, объясняет положение тела и помогает подобрать опоры.'),
    ('Старший возраст', 'На занятиях используются стулья и другие опоры. Темп и вариант позы подбираются с учётом возможностей ученика.'),
    ('Бережная практика', 'Перед началом можно рассказать преподавателю об ограничениях и обсудить, как адаптировать упражнения.'),
    ('Практика с опорами', 'Преподаватель показывает, как использовать вспомогательные материалы, чтобы подобрать подходящий вариант позы.'),
    ('Групповой класс', 'Варианты поз и темп можно обсудить с преподавателем перед занятием.'),
    ('По предварительной записи', 'Сообщите студии срок беременности при записи, чтобы уточнить формат и условия участия.'),
    ('Первое занятие', 'Преподаватель познакомит с залом и покажет, как пользоваться ремнями, блоками и другими опорами.'),
    ('Один на один', 'Время и содержание урока заранее обсуждаются с преподавателем.'),
    ('Движение и МФР', 'Практика соединяет работу с мягкими тканями и упражнения для подвижности суставов.'),
    ('Движение и контроль', 'В классе работают над точностью движений, контролем положения тела и координацией.'),
    ('Для продолжающих', 'Практика включает более подробную работу с позами стоя и сидя, а также перевёрнутые позы.'),
    ('Групповая практика', 'Порядок первого посещения и состав группы можно уточнить у администратора студии.'),
]


def class_detail(key):
    p = PAGES[key]
    category, details = CLASS_DETAILS[p['index']]
    actions = booking(program=p['label']) + link('/raspisanie', 'Расписание')
    original = SOURCE_PAGES.get(key, {})
    top = intro(p['title'], original.get('intro') or p['description'], '/programms', category, p['image'], actions)
    contents = paragraphs([details]) + source_content(key) + gallery(original.get('images', []), p['label'])
    return top + section('Как проходит занятие', contents +
        related([('/zal', 'Оборудование в зале'), ('/faq', 'Первый визит'), ('/ceni', 'Стоимость')]), 'warm')


DAYS = [('Пн', 'Понедельник'), ('Вт', 'Вторник'), ('Ср', 'Среда'), ('Чт', 'Четверг'),
        ('Пт', 'Пятница'), ('Сб', 'Суббота'), ('Вс', 'Воскресенье')]


def schedule():
    update = ORIGINAL.get('date')
    date = f'Опубликованная неделя · {update}' if update else 'По дням недели'
    top = intro('Расписание занятий',
        'Выберите день недели и класс. Перед визитом уточните время у администратора.', eyebrow=date)
    by_day = defaultdict(list)
    for row in SCHEDULE:
        by_day[row['day']].append(row)
    buttons = []
    panels = []
    for index, (short, full) in enumerate(DAYS):
        panel = f'week-{index}'
        buttons.append(f'<button type="button" data-day="{panel}" aria-controls="{panel}" aria-label="{full}" aria-pressed="{str(not index).lower()}"><strong>{short}</strong></button>')
        rows = []
        for r in by_day[short]:
            cls = label_for(r['class'])
            teacher = link(r['teacher'], label_for(r['teacher']), 'teacher-link') if r['teacher'] else 'Уточняется'
            when = r['start'] + '–' + r['end']
            start,end = ([int(x) for x in r[key].split(':')] for key in ('start','end'))
            minutes = (end[0]-start[0])*60 + end[1]-start[1]
            rows.append(f'''<div class="slot schedule-slot" data-class="{href(r['class'])}" data-duration="{minutes}" data-teacher="{href(r['teacher']) if r['teacher'] else ''}">
  <time>{when}</time>
  {link(r['class'], cls, 'slot-class')}
  <span>{teacher}</span>
  {booking('Записаться', program=cls, time=full + ', ' + when)}
</div>''')
        panel_body = ''.join(rows) or '<p class="warm-panel">В этом примере расписания занятий на день нет.</p>'
        no_results = '<p class="warm-panel" data-schedule-empty hidden>По выбранным фильтрам занятий на этот день нет.</p>' if rows else ''
        panels.append(f'<div id="{panel}"{" hidden" if index else ""}>{panel_body}{no_results}</div>')
    filters = [
        ('class','Класс','Все классы', [(href(k),label_for(k)) for k in DATA['classes']]),
        ('duration','Длительность','Любая длительность',[(minutes, f'{minutes} мин') for minutes in (60,75,90)]),
        ('teacher','Преподаватель','Все преподаватели',[(href(k),label_for(k)) for k in DATA['teachers']]),
    ]
    selectors = []
    for name,title,initial,choices in filters:
        options = ''.join(f'<option value="{value}">{esc(label)}</option>' for value,label in choices)
        selectors.append(f'<label>{title}<select aria-label="{title}" data-schedule-filter="{name}"><option value="">{initial}</option>{options}</select></label>')
    return top + f'''<section class="wrap page-section" data-schedule>
  <div class="schedule-filters">{''.join(selectors)}<button type="button" class="outline-button" data-reset-filters>Сбросить</button></div>
  <div class="days" role="group" aria-label="Дни недели">{''.join(buttons)}</div>
  <div class="week-panels" aria-live="polite">{''.join(panels)}</div>
  <p class="schedule-help">Проверьте время перед визитом. {link('/contacts','Контакты студии')}</p>
</section>'''


def schedule_detail(key):
    title = PAGES[key]['title']
    return intro(title, 'Посмотрите дни, время и преподавателей в общем расписании студии.',
        '/raspisanie', 'Расписание', actions=link('/raspisanie','Выбрать занятие','btn')) + section(
        'Уточнить время', paragraphs(['Администратор подтвердит занятие и подскажет, какая группа вам подходит.']),
        'warm') + f'<div class="wrap page-section">{link("/contacts", "Связаться со студией")}</div>'


def pricing(key):
    filters = [('/ceni','Все цены'), ('/price-category/klassy-po-60-minut','60 минут'),
               ('/price-category/klassy-po-90-minut','90 минут')]
    minute = 60 if key.endswith('60-minut') else 90 if key.endswith('90-minut') else None
    intro_copy = SOURCE_PAGES['/ceni'].get('intro') if key == '/ceni' else ''
    top = intro(label_for(key), intro_copy or 'Пробный урок, разовое посещение и абонементы студии.',
                None if key == '/ceni' else '/ceni', 'Стоимость практики')
    plans = []
    for r in DATA['prices']:
        p = PAGES[r]
        durations = [p['minutes']] if p['minutes'] else [60,90]
        for duration in durations:
            if minute and duration != minute:
                continue
            cls = ' plan-card--trial' if not p['minutes'] else ''
            plans.append(f'''<article class="plan-card{cls}">
  <p class="eyebrow">{duration} минут на занятие</p><h3>{esc(p['label'])}</h3><p class="price">{p['price']} ₽</p>
</article>''')
    return top + f'<section class="wrap page-section">{tabs(filters,key)}<div class="directory-grid">{"".join(plans)}</div></section>' + section(
        'Скидки и оплата', source_content('/ceni') + related(
            [('/pravila-poseshcheniya','Правила посещения'),('/rekviziti','Реквизиты')]),'warm')


def price_detail(key):
    p = PAGES[key]
    time = f"{p['minutes']} минут на занятие." if p['minutes'] else 'Для первого знакомства со студией.'
    return intro(p['label'], time, '/ceni', 'Стоимость практики') + section(
        p['price'] + ' ₽', paragraphs(['Срок действия и условия использования можно уточнить при записи.'])
        + f'<div class="page-actions">{booking("Оставить заявку", program=label_for(key))}{link("/raspisanie","Расписание")}</div>', 'warm')


def studio(key):
    blocks = {
        '/o-studii': ('Йога Айенгара в небольших группах на Эльмаше.', 'studio-hall',
            'Пространство для практики', ['В студии есть классы для первого знакомства с йогой, для продолжающих и индивидуальные занятия.',
                'Преподаватели помогают подобрать опоры и объясняют положение тела в асанах.'], [
                ('/zal','Наш зал'),('/istoriya-studii','История студии'),('/teacher','Преподаватели'),
                ('/review','Отзывы'),('/pravila-poseshcheniya','Правила посещения'),('/contacts','Контакты')]),
        '/zal': ('Светлый зал с оборудованием для йоги Айенгара и телесных практик.', 'studio-hall',
            'Оборудование в зале', ['Коврики, ремни, кирпичи, стулья, болстеры, одеяла и настенные верёвки.',
                'Небольшие группы дают преподавателю возможность подойти к каждому и подобрать подходящий вариант позы.'],
                [('/programms','Выбрать занятие'),('/contacts','Как добраться')]),
        '/istoriya-studii': ('Студия Натальи Лопарёвой на Эльмаше.', 'practice-hero',
            'Йога рядом с домом', ['Студия появилась как пространство для регулярной практики йоги Айенгара в небольших группах.',
                'Здесь занимаются новички и продолжающие. Йогу дополняют пилатес, суставная гимнастика и телесные практики.'],
                [('/teacher','Познакомиться с преподавателями'),('/zal','Смотреть зал')]),
        '/pravila-poseshcheniya': ('Что уточнить перед занятием и покупкой абонемента.', None,
            'Перед первым визитом', ['Выберите занятие и подтвердите время у администратора. Возьмите удобную одежду. Коврики и опоры есть в зале.',
              'До оплаты уточните срок действия абонемента, порядок переноса и отмены занятия.'],
              [('/faq','Ответы на вопросы'),('/ceni','Цены'),('/contacts','Уточнить условия')]),
        '/rekviziti': ('Данные для оплаты по счёту можно запросить у администратора.', None,
            'Безналичная оплата', ['Студия принимает оплату по счёту от ИП и юридических лиц. Напишите на yogastudio96@yandex.ru или позвоните в студию.'],
            [('/contacts','Контакты студии'),('/ceni','Цены')]),
    }
    text, img, sub, paras, more = blocks[key]
    top = intro(label_for(key),text,None if key == '/o-studii' else '/o-studii','Студия Натальи Лопарёвой',img,alt='Зал студии йоги')
    images = ORIGINAL['gallery'].get(key, [])
    if images:
        top += '<div class="wrap page-section">' + gallery(images,'Наш зал') + '</div>'
    original = source_content(key)
    detail = original if key in ('/o-studii','/zal') and original else paragraphs(paras) + original
    return top + section(sub,detail+related(more),'warm')


def contacts():
    maps = 'https://yandex.ru/maps/?' + urlencode({'text':'Екатеринбург, переулок Ристлянда, 15'})
    socials = ''.join(
        f'<a class="textlink" href="{esc(ORIGINAL["socials"][domain])}">{name}</a>'
        for domain,name in [('vk.ru','ВКонтакте'),('max.ru','MAX')] if domain in ORIGINAL['socials'])
    map_url = ORIGINAL.get('map')
    embed = f'<iframe class="studio-map" src="{esc(map_url)}" title="Студия на карте Екатеринбурга" loading="lazy"></iframe>' if map_url else ''
    return intro('Контакты студии','Екатеринбург, Эльмаш',eyebrow='Как добраться',image='studio-hall',
        alt='Зал студии на Эльмаше') + f'''<section class="homeband warm">
  <div class="wrap interior-columns">
    <div><h2>Как найти вход</h2><p>Переулок Ристлянда, 15, офис 82. Вход с улицы.</p>
      <a class="textlink" href="{esc(maps)}">Открыть карту</a>
    </div>
    <div><h2>Связаться со студией</h2>
      <p><a class="textlink" href="tel:+79826922388">+7 (982) 692-23-88</a></p>
      <p><a class="textlink" href="mailto:yogastudio96@yandex.ru">yogastudio96@yandex.ru</a></p>
      <h3 class="contact-subheading">Наши соцсети</h3><div class="page-actions">{socials}</div>
    </div>
    {embed}
  </div>
</section>
<section class="homeband">
  <div class="wrap interior-columns">
    <div><h2>Обратная связь</h2><p>Задайте вопрос о занятиях, оплате или первом визите.</p>{booking('Записаться на занятие')}</div>
    <form class="booking-form" data-booking-form data-purpose="feedback" action="mailto:yogastudio96@yandex.ru" method="post" enctype="text/plain">
      <label for="contact-name">Имя и фамилия</label><input id="contact-name" name="name" autocomplete="name" required maxlength="120">
      <label for="contact-phone">Телефон</label><input id="contact-phone" name="phone" type="tel" autocomplete="tel" required maxlength="40">
      <label for="contact-email">Электронная почта</label><input id="contact-email" name="email" type="email" autocomplete="email" required maxlength="160">
      <label for="contact-message">Комментарий</label><textarea id="contact-message" name="message" rows="4" maxlength="1600"></textarea>
      <button class="btn" type="submit">Открыть письмо</button><p class="field-help">Откроется черновик письма для отправки из почтового приложения.</p>
    </form>
  </div>
</section>'''


def booking_page():
    return intro('Запись на занятие','Оставьте контакт в письме или позвоните в студию. Администратор подтвердит время.', '/raspisanie','Первое посещение') + '''<section class="homeband warm">
  <div class="wrap interior-columns">
    <form class="booking-form" data-booking-form action="mailto:yogastudio96@yandex.ru" method="post" enctype="text/plain">
      <label for="booking-name">Имя</label>
      <input id="booking-name" name="name" autocomplete="given-name" required maxlength="80">
      <label for="booking-phone">Телефон</label>
      <input id="booking-phone" name="phone" type="tel" autocomplete="tel" required maxlength="40">
      <label for="booking-program">Занятие</label>
      <input id="booking-program" name="program" maxlength="160" placeholder="Например, ознакомительный класс">
      <label for="booking-when">Удобное время</label>
      <input id="booking-when" name="time" maxlength="160">
      <button class="btn" type="submit">Открыть письмо</button>
      <p class="field-help">Откроется черновик письма. Отправьте его из своего почтового приложения.</p>
    </form>
    <div><h2>Запись по телефону</h2><p>Администратор подскажет, какой класс подойдёт для первого визита.</p>
      <a class="textlink" href="tel:+79826922388">+7 (982) 692-23-88</a>
    </div>
  </div>
</section>'''

def instructor(key):
    p = PAGES[key]
    bios = [
        ['Наталья практикует йогу Айенгара с 2010 года и преподаёт с 2012 года. Она прошла сертификацию Introductory II.',
         'В студии Наталья ведёт ознакомительные, начальные и основные классы. На занятиях она объясняет положение тела и помогает подобрать опоры.'],
        ['Алёна работает с телесными практиками и психосоматическим массажем. Изучала основы массажа и прошла повышение квалификации по возрастной психологии телесного развития.',
         'О формате индивидуальных и групповых занятий можно спросить у администратора.'],
        ['Татьяна более 20 лет работает в сфере фитнеса и оздоровительных практик. Преподаёт пилатес, йогу и функциональный тренинг.',
         'В студии ведёт занятия по пилатесу и классы, в которых миофасциальный релиз сочетается с суставной гимнастикой.'],
    ]
    source = SOURCE_PAGES.get(key, {})
    return intro(source.get('full_name',p['title']), p['description'], '/teacher', p['scope'], p['image'],
        link('/raspisanie','Выбрать занятие','btn'), p['title']) + section('Биография',
        source_content(key, paragraphs(bios[p['index']])) + related([('/teacher','Все преподаватели'),('/contacts','Связаться со студией')]),'warm')


def review_stars(rating):
    if str(rating) not in ('1','2','3','4','5'):
        return ''
    count = int(rating)
    filled = '★' * count
    empty = '☆' * (5-count)
    return (f'<span class="review-stars" role="img" aria-label="Оценка {count} из 5">'
            f'<span aria-hidden="true">{filled}</span>'
            f'<span class="review-stars-empty" aria-hidden="true">{empty}</span></span>')


def reviews(key):
    if key == '/review':
        return intro('Отзывы о студии','Впечатления учеников о занятиях и преподавателях.', '/o-studii') + section(
            'Истории учеников', cards(DATA['reviews'][::-1], 'review-list'))
    p = PAGES[key]
    source = SOURCE_PAGES.get(key, {})
    date = source.get('date', '')
    date_markup = f'<time datetime="{esc("-".join(reversed(date.split("."))))}">{esc(date)}</time>' if date else ''
    quote = f'''<figure class="review-quote">
      {review_stars(source.get('rating'))}
      <blockquote>{paragraphs(source.get('review_text') or [p['quote']])}</blockquote>
      <figcaption><span>{esc(p['author'])}</span>{date_markup}</figcaption>
    </figure>'''
    return intro(p['title'],section='/review',eyebrow='Отзыв ученика') + section('Впечатления о занятиях',
        quote+related([('/review','Все отзывы'),('/faq','Первое посещение')]),'warm')


def help_page(key):
    identifiers = DATA['faq']
    if key == '/faq':
        qa = ''.join(f'<details open><summary>{esc(PAGES[k]["title"])}</summary><p>{esc(ORIGINAL["faq"].get(k,PAGES[k]["description"]))}</p>{link(k,"Подробнее")}</details>' for k in identifiers)
        qa += '<details open><summary>Как найти вход?</summary><p>Переулок Ристлянда, 15, офис 82. Вход с улицы.</p>' + link('/contacts','Адрес и контакты') + '</details>'
        return intro('Перед первым занятием','Что взять с собой, как записаться и найти студию.',eyebrow='Для новичков',actions=booking()) + section(
             'Ответы на вопросы',f'<div class="q-list readable">{qa}</div>')
    p=PAGES[key]
    follow = [('/programms','Выбрать занятие'),('/zal','Оборудование в зале'),('/raspisanie','Посмотреть расписание')][identifiers.index(key)]
    answer = ORIGINAL['faq'].get(key,p['description'])
    return intro(p['title'],answer,'/faq','Перед первым визитом',actions=link(*follow,cls='btn')) + section(
        'Другие вопросы',cards([k for k in identifiers if k!=key]),'warm')


def method(key):
    history, features = DATA['yoga']
    historic = [
        'Беллур Кришнамачар Сундарараджа Айенгар (1918–2004) вырос на юге Индии. Он начал изучать йогу у Шри Тирумалая Кришнамачарьи.',
        'Айенгар преподавал в Пуне и со временем разработал собственный подход к работе с асанами. Его занятия посетил скрипач Иегуди Менухин, который помог познакомить европейскую аудиторию с методом.',
        'В традиции Айенгара обращают внимание на положение частей тела, порядок выполнения поз и время, которое ученик проводит в асане.',
    ]
    basics = [
        'В методе Айенгара преподаватель подробно объясняет, как расположить части тела в каждой позе. Позы осваивают последовательно и постепенно.',
        'Ремни, блоки, стулья, болстеры и другие опоры помогают подобрать положение под опыт ученика и возможности его тела.',
        'На первом занятии преподаватель знакомит с базовыми позами и объясняет, как пользоваться оборудованием.',
    ]
    if key in ('/yoga-content','/yoga-direction/ayengara','/content-type/history'):
        list_keys = [history] if key == '/content-type/history' else [features,history,*DATA['articles']]
        return intro(label_for(key),'Особенности практики, история метода и материалы студии.',eyebrow='Йога Айенгара') + section(
            'Материалы',cards(list_keys)+related([('/article','Статьи'),('/novosti','Новости'),('/poleznye-ssylki','Полезные ссылки'),('/faq','Вопросы')]))
    use_history = key not in (features,'/o-joge-ajengara')
    return intro(label_for(key), 'Б.К.С. Айенгар и развитие метода.' if use_history else 'Точность, постепенность и работа с опорами.',
                 '/yoga-content', 'История' if use_history else 'Метод Айенгара') + section(
        'Как появился метод' if use_history else 'Как устроена практика',
        source_content(key, paragraphs(historic if use_history else basics))+related([
          (features,'Особенности метода') if use_history else (history,'История метода'),
          (DATA['classes'][6],'Ознакомительный класс')]),'warm')


def editorial(key):
    if key in ('/article','/author/admin','/novosti','/novosti/kategoriya/obshchie'):
        is_news = key.startswith('/novosti')
        group = DATA['news'] if is_news else DATA['articles']
        title = 'Новости студии' if is_news else 'Статьи о йоге'
        if key == '/novosti/kategoriya/obshchie':
            title = 'Общие новости'
        elif key == '/author/admin':
            title = 'Материалы студии'
        return intro(title, 'Анонсы и архив событий.' if is_news else 'О методе Айенгара, занятиях и первом визите.') + section(
            'Архив' if is_news else 'Читать материалы', cards(group)+related([
                ('/yoga-content','О йоге Айенгара'),('/article' if is_news else '/novosti','Статьи' if is_news else 'Новости')]))
    p = PAGES[key]
    if key in DATA['news']:
        items = [
            ['В архиве студии есть сообщение об обновлении расписания на ноябрь. Дни и время регулярных классов собраны в разделе расписания.'],
            ['Студия объявляла день открытых дверей на 22 августа. О ближайших событиях можно узнать у администратора.'],
        ][p['index']]
        return intro(p['title'],p['description'],'/novosti','Архив новостей',p['image']) + section('О событии',
            source_content(key, paragraphs(items))+related([('/novosti','Все новости'),('/raspisanie','Расписание'),('/contacts','Контакты')]),'warm')
    texts = [
        ['В йоге движение сочетается с вниманием к положению тела и дыханию. На занятии преподаватель объясняет последовательность и показывает варианты поз.',
         'Чтобы познакомиться с методом Айенгара, начните с ознакомительного занятия. На нём объясняют базовые позы и работу с оборудованием.'],
        ['Для начала выберите ознакомительный класс или группу начального уровня. Перед визитом проверьте время и уточните запись у администратора.',
         'Возьмите удобную одежду. В студии есть коврики, ремни, блоки и другие опоры. Преподаватель объяснит, как пользоваться оборудованием.'],
        ['Йога Айенгара выросла из традиции хатха-йоги. На занятиях уделяют внимание положению тела и последовательному освоению асан.',
         'Ремни, одеяла, блоки и стулья помогают адаптировать позы. Новичкам преподаватель показывает простые варианты и объясняет, как использовать эти материалы.'],
    ][p['index']]
    return intro(label_for(key),p['description'],'/article','Статья',p['image']) + section('Что стоит знать',
        source_content(key, paragraphs(texts))+related([('/article','Все статьи'),('/faq','Перед первым визитом')]),'warm')


def resources(key):
    keys = DATA['resources']
    filters = [('/poleznye-ssylki','Все ссылки'),('/ssylki/kategoriya/resursy','Ресурсы'),('/ssylki/kategoriya/soobshchestvo','Сообщество')]
    if key in [k for k,_ in filters]:
        visible = keys[:2] if key.endswith('/resursy') else keys[2:] if key.endswith('/soobshchestvo') else keys
        return intro(label_for(key),'Материалы и сообщества о йоге.') + f'<section class="wrap page-section">{tabs(filters,key)}{cards(visible)}</section>'
    p=PAGES[key]
    if p['domain']:
        action=f'<a class="btn" href="https://{p["domain"]}">Открыть {esc(p["label"])}</a>'
        desc=p['domain']
    else:
        action=link('/contacts','Уточнить у студии','btn')
        desc='Актуальный адрес канала можно уточнить у администратора.'
    return intro(p['title'],p['description'],'/poleznye-ssylki','Полезные ссылки') + section(
        desc, f'<div class="page-actions">{action}{link("/poleznye-ssylki","Все ссылки")}</div>', 'warm')


def directory():
    sections=[]
    for group, keys in DATA['groups']:
        links=''.join(f'<li>{link(k, label_for(k), "")}</li>' for k in keys)
        sections.append(f'<section><h2>{esc(group)}</h2><ul class="directory-links">{links}</ul></section>')
    return intro('Все страницы') + f'<div class="wrap page-section page-directory">{"".join(sections)}</div>'


def body(key):
    if key in ('/programms','/telesno-orient') or key.startswith('/practice-type/'):
        return catalog(key)
    if key in DATA['classes']:
        return class_detail(key)
    if key == '/raspisanie':
        return schedule()
    if key.startswith('/schedule_item/'):
        return schedule_detail(key)
    if key == '/ceni' or key.startswith('/price-category/'):
        return pricing(key)
    if key in DATA['prices']:
        return price_detail(key)
    if key in ('/o-studii','/zal','/istoriya-studii','/pravila-poseshcheniya','/rekviziti'):
        return studio(key)
    if key == '/contacts':
        return contacts()
    if key == BOOK:
        return booking_page()
    if key in DATA['teachers']:
        return instructor(key)
    if key == '/review' or key in DATA['reviews']:
        return reviews(key)
    if key == '/faq' or key in DATA['faq']:
        return help_page(key)
    if key in ('/o-joge-ajengara','/istoriya-yogi-ayengara') or key.startswith(('/yoga-content','/yoga-direction','/content-type')):
        return method(key)
    if key in ('/article','/novosti','/author/admin') or key.startswith(('/article/','/novosti/')):
        return editorial(key)
    if key == '/poleznye-ssylki' or key.startswith(('/ssylki/','/poleznye-ssylki/')):
        return resources(key)
    if key == DIRECTORY:
        return directory()
    raise ValueError(f'No template for {key}')


def render():
    home = HOME_FILE.read_text(encoding='utf-8')
    header = re.search(r'<header>.*?</header>',home,re.S).group()
    footer = re.search(r'<footer .*?</footer>',home,re.S).group()
    targets = [k for k in PAGES if k not in ('/','/teacher')] + [BOOK,DIRECTORY]
    urls = [href(k) for k in targets]
    if len(set(urls)) != len(urls):
        raise SystemExit('Page URL collision')
    for key in targets:
        title = 'Все страницы' if key == DIRECTORY else 'Запись на занятие' if key == BOOK else label_for(key)
        page = f'''<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>{esc(title)} · Студия Натальи Лопарёвой</title>
  <link rel="icon" href="/assets/logo.svg">
  <link rel="stylesheet" href="/style.css">
  <script src="/app.js" defer></script>
</head>
<body>
  <a class="skip" href="#main">К содержанию</a>
  {header}
  <main id="main">
    {body(key)}
  </main>
  {footer}
</body>
</html>
'''
        destination = DIST / href(key).lstrip('/')
        destination.parent.mkdir(parents=True,exist_ok=True)
        destination.write_text(page,encoding='utf-8')
    print(f'{len(targets)} interior pages built, plus the home and team pages.')


if __name__ == '__main__':
    render()


