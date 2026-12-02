"""Prepare the first set of studio records from the existing public site."""
import re
from html import unescape

from build_pages import DATA, ORIGINAL, PAGES, SOURCE_PAGES, href, label_for


def plain(markup):
    value = re.sub(r'</(?:p|li|h[1-6]|figcaption|blockquote)>|<br\s*/?>', '\n', markup, flags=re.I)
    value = re.sub(r'<[^>]+>', '', value)
    lines = [re.sub(r'\s+', ' ', line).strip() for line in unescape(value).splitlines()]
    return '\n'.join(dict.fromkeys(line for line in lines if line))


def route(key):
    return href(key).removesuffix('.html')


def first_photo(source):
    for entry in source.get('sections', []):
        match = re.search(r'<img\s+src="([^"]+)"', entry['html'])
        if match:
            return match.group(1)
    return ''


def studio_seed():
    events = []
    for key in DATA['news']:
        article = PAGES[key]
        source = SOURCE_PAGES.get(key, {})
        sections = '\n'.join(plain(entry['html']) for entry in source.get('sections', []))
        path = route(key)
        events.append({
            'id':path.rsplit('/',1)[1], 'title':article['title'],
            'description':sections or article.get('description',''), 'date':'',
            'start':'', 'end':'', 'image':first_photo(source) or source.get('card_image',''),
            'publishedOn':source.get('date',''), 'alt':'', 'archived':True,
            'hidden':False, 'deleted':False,
        })
    teachers = []
    teacher_keys = {}
    sections = {'Опыт':'experience','О преподавателе':'bio','Специализация':'expertise',
        'Сертификация':'certificates','Образование':'education'}
    for idx, key in enumerate(DATA['teachers']):
        p = PAGES[key]
        source = SOURCE_PAGES.get(key, {})
        teacher_id=route(key).rsplit('/',1)[1]
        teacher_keys[key]=teacher_id
        teacher = {
            'id':teacher_id, 'name':p['title'], 'fullName':source.get('full_name',''),
            'specialty':p.get('scope',''), 'summary':p.get('description',''),
            'image':'/assets/'+p['image']+'.webp', 'alt':p['title'],
            'experience':'','bio':'','expertise':'','certificates':'','education':'',
            'order':(1,3,2)[idx]*10,'hidden':False,'deleted':False,
        }
        for item in source.get('sections', []):
            dest = sections.get(item['title'])
            if dest:
                teacher[dest] = plain(item['html'])
        teachers.append(teacher)
    weekdays = {'Пн':1,'Вт':2,'Ср':3,'Чт':4,'Пт':5,'Сб':6,'Вс':7}
    slots = []
    for idx, item in enumerate(ORIGINAL.get('schedule') or DATA['schedule'],1):
        key=item['class']
        slots.append({'id':f'lesson-{idx}', 'title':label_for(key), 'description':'',
            'program':route(key),'teacher':teacher_keys.get(item['teacher'],''),
            'day':weekdays[item['day']], 'date':'', 'start':item['start'], 'end':item['end'],
            'hidden':False, 'deleted':False})
    programs=[{'url':route(key),'label':label_for(key)} for key in DATA['classes']]
    return {'events':events,'teachers':teachers,'schedule':slots,'programs':programs}
