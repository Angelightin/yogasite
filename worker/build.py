"""Compile the existing site into templates and editable fields for the Worker."""

import json
import re
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from studio_seed import studio_seed
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
RAW_TAGS = {'script', 'style'}
REPEATED_CLASSES = {
    'directory-card', 'card', 'plan-card', 'schedule-slot', 'slot', 'source-fact',
    'mini-profile', 'book', 'class-card',
}
THEME = [
    ('paper', 'Фон сайта', 'color', '#fefefe'),
    ('surface', 'Фон тёплых блоков', 'color', '#fbf5ef'),
    ('ink', 'Цвет заголовков', 'color', '#333239'),
    ('body', 'Цвет обычного текста', 'color', '#47474d'),
    ('accent', 'Акцент и ссылки', 'color', '#2780ae'),
    ('line', 'Цвет разделительных линий', 'color', '#cbd9e1'),
    ('sky', 'Фон карточек расписания', 'color', '#e8f4fa'),
    ('logo-color', 'Цвет знака', 'color', '#2780ae'),
    ('logo-width', 'Ширина логотипа на компьютере, px', 'number', '124'),
    ('logo-width-mobile', 'Ширина логотипа на телефоне, px', 'number', '78'),
    ('logo', 'Файл логотипа', 'image', '/assets/logo.svg'),
]


class PageParser(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.root = ['e', 'root', {}, []]
        self.stack = [self.root]
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        self.push(tag, attrs, tag not in VOID)

    def handle_startendtag(self, tag, attrs):
        self.push(tag, attrs, False)

    def push(self, tag, attrs, nest):
        node = ['e', tag, dict(attrs), []]
        self.stack[-1][3].append(node)
        if nest:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index][1] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1][3].append(['t', data])


def elements(node, tag=None):
    for child in node[3]:
        if child[0] == 'e':
            if tag is None or child[1] == tag:
                yield child
            yield from elements(child, tag)


def text_of(node):
    if node[0] == 't':
        return node[1]
    return re.sub(r'\s+', ' ', ' '.join(text_of(child) for child in node[3])).strip()


def label_for(node, fallback):
    if node[0] == 't':
        return text_of(node).strip()[:90] or fallback
    attrs = node[2]
    for attr in ('aria-label', 'alt', 'title'):
        if attrs.get(attr):
            return attrs[attr][:90]
    for tag in ('h1', 'h2', 'h3', 'summary', 'time'):
        h = next(elements(node, tag), None)
        if h and text_of(h):
            return text_of(h)[:90]
    return text_of(node)[:90] or fallback


def block(node, block_id, name, place):
    fields, groups = [], []
    counters = defaultdict(int)

    def field(label, kind, value, item):
        counters['field'] += 1
        identifier = f'{block_id}:f{counters["field"]}'
        fields.append({'id': identifier, 'label': label, 'kind': kind, 'value': value, 'item': item})
        return identifier

    def accepts_collection(parent, child):
        ptag, pattrs = parent[1:3]
        tag, attrs = child[1:3]
        pclasses = set(pattrs.get('class', '').split())
        classes = set(attrs.get('class', '').split())
        if attrs.get('id') or any(e[2].get('id') for e in elements(child)):
            return False
        return (
            bool(classes & REPEATED_CLASSES) or
            (tag == 'li' and ptag in ('ul', 'ol')) or
            (tag == 'tr' and ptag == 'tbody') or
            (tag == 'details' and 'q-list' in pclasses) or
            (tag == 'a' and (pclasses & {'source-gallery', 'footlinks', 'wide', 'menugrid', 'filter-links'}))
        )

    def visit(entry, parent=None, item=None):
        if entry[0] == 't':
            word = entry[1]
            if not word.strip() or parent is None:
                return
            tag = parent[1]
            if tag in RAW_TAGS or tag in ('svg', 'path'):
                return
            labels = {'title':'Заголовок вкладки', 'h1':'Заголовок', 'h2':'Заголовок',
                'h3':'Подзаголовок', 'h4':'Подзаголовок', 'a':'Текст ссылки',
                'time':'Время', 'button':'Текст кнопки', 'option':'Название варианта', 'summary':'Вопрос'}
            label = labels.get(tag, 'Текст')
            entry.append(field(label, 'text', word.strip(), item))
            return

        _, tag, attrs, children = entry[:4]
        if tag in RAW_TAGS or tag in ('svg', 'path'):
            return
        edits = {}
        editable = {
            'a': {'href': ('Адрес ссылки', 'url')},
            'img': {'src': ('Файл изображения', 'image'), 'alt': ('Описание изображения', 'text')},
            'iframe': {'src': ('Адрес карты', 'embed'), 'title': ('Название карты', 'text')},
            'input': {'placeholder': ('Подсказка в поле', 'text')},
            'textarea': {'placeholder': ('Подсказка в поле', 'text')},
            'form': {'action': ('Куда отправлять форму', 'form-url')},
            'meta': {'content': ('Описание для поиска', 'text')} if attrs.get('name') == 'description' else {},
        }.get(tag, {})
        if tag in ('button', 'nav', 'a') and attrs.get('aria-label'):
            editable = {**editable, 'aria-label': ('Подпись для доступности', 'text')}
        for attr, (label, kind) in editable.items():
            if attr in attrs or attr in ('alt', 'placeholder'):
                edits[attr] = field(label, kind, attrs.get(attr, ''), item)
        entry.append(edits)

        candidates = [child for child in children if child[0] == 'e' and item is None
                      and accepts_collection(entry, child)]
        identities = {}
        if candidates:
            counters['group'] += 1
            g_id = f'{block_id}:g{counters["group"]}'
            items = []
            for index, child in enumerate(candidates, 1):
                i_id = f'{g_id}:i{index}'
                identities[id(child)] = i_id
                child[:] = [*child, {}, i_id]
                items.append({'id': i_id, 'label': label_for(child,'Элемент')})
            groups.append({'id':g_id, 'label':f'Список · {items[0]["label"]}', 'items':items})
        for child in children:
            if id(child) in identities:
                item_id = identities[id(child)]
                child.pop(4)
                child.pop(4)
                visit(child, entry, item_id)
                child.append(item_id)
            else:
                visit(child, entry, item)
        if identities:
            entry.extend([None, g_id])

    visit(node)
    return {'id':block_id, 'label':name, 'place':place, 'fields':fields, 'groups':groups, 'node':node}


def document(file, key):
    parser = PageParser(file.read_text(encoding='utf-8-sig'))
    root = parser.root
    head = next(elements(root,'head'))
    body = next(elements(root,'body'))
    main = next(elements(body,'main'))
    h1 = next(elements(main,'h1'), None)
    title = text_of(h1) if h1 else key
    has_description = any(e[2].get('name') == 'description' for e in elements(head,'meta'))
    if not has_description:
        head[3].append(['e','meta',{'name':'description','content':title + ' · Студия йоги Натальи Лопарёвой'},[]])
    sections = [block(head, 'meta', 'Название вкладки и описание', 'head')]
    counters = defaultdict(int)
    for entry in main[3]:
        if entry[0] != 'e':
            continue
        base = entry[2].get('id') or entry[1]
        counters[base] += 1
        name = label_for(entry, 'Блок страницы')
        sections.append(block(entry, 'block-' + base + '-' + str(counters[base]), name, 'main'))
    for entry in body[3]:
        if entry[0] == 'e' and entry[1] in ('dialog',):
            name = label_for(entry,'Всплывающее окно')
            sections.append(block(entry, 'dialog-' + str(len(sections)), name, 'after'))
    return {'key':key,'label':title,'kind':'page','blocks':sections}


def compile_site():
    source = ROOT / 'site'
    pages = {}
    home = PageParser((source / 'index.html').read_text(encoding='utf-8-sig')).root
    for block_id, category, label in [
        ('@header', 'header','Шапка и меню'),
        ('@footer', 'footer','Подвал и контакты'),
    ]:
        node = next(elements(home,category))
        pages[block_id] = {'key':block_id,'label':label,'kind':category,
            'blocks':[block(node, category, label, category)]}
    pages['@theme'] = {'key':'@theme','label':'Цвета и логотип','kind':'theme',
        'blocks':[{'id':'theme','label':'Оформление сайта','place':'theme','groups':[],
            'fields':[{'id':k,'label':l,'kind':t,'value':v,'item':None} for k,l,t,v in THEME]}]}
    for file in sorted(source.rglob('*.html')):
        route = '/' + file.relative_to(source).as_posix().removesuffix('.html')
        key = '/' if route == '/index' else route
        pages[key] = document(file, key)
    return pages


if __name__ == '__main__':
    pages = compile_site()
    generated = ('// Generated by npm run build:content.\nconst templates = '
        + json.dumps(pages,ensure_ascii=False,separators=(',',':')) + ';\n')
    generated += 'const studioSeed = ' + json.dumps(studio_seed(),ensure_ascii=False,separators=(',',':')) + ';\n'
    (ROOT / 'worker' / 'content.generated.js').write_bytes(generated.encode('utf-8'))
    print(f'{len(pages) - 3} pages, 3 shared settings')


