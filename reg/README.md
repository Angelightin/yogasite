# Студия йоги на REG.RU

Эта инструкция относится к ветке `reg-ru-hosting`. Сайт работает на PHP 8.3 FastCGI и SQLite. PHP управляет сеансами, входом, файлами и кэшем. Для формирования страниц и операций редактора PHP запускает локальный Python 3.12 с QuickJS-NG. Код шаблонов и CMS взят из исходного проекта. Доступ к Cloudflare, Node.js и процесс в фоновом режиме для работы сайта не нужны.

## Повторное развёртывание

1. Сохраните действующие файлы и базу. Для копии SQLite используйте команду ниже. Приостановите правки в админке на время копирования медиатеки. Разворачивайте сборку в новом каталоге вне `www`. Существующие данные не перезаписывайте.
2. В готовом архиве каталог `release` уже собран. В нём есть исходная база на момент переноса. При восстановлении актуального сайта возьмите свежие `data/yoga.sqlite` и `data/media` из закрытой копии. Установочные данные, рабочие загрузки, сеансы и пароли не коммитьте.
3. Для сборки из исходников перейдите в каталог с папками `reg`, `admin`, `site`, `worker` и `drizzle`. Выполните `python3 reg/build.py /путь/к/новому/release`. При первом импорте из закрытого экспорта пяти таблиц в формате JSON создайте `release/data` и выполните `python3 reg/import.py /путь/cloud.json release/data/yoga.sqlite`. Для установки из архива пропустите этот шаг.
4. На сервере REG.RU из каталога распакованного архива выполните команды ниже. Путь интерпретатора указан также в `public/index.php`. Если на другом тарифе он отличается, исправьте его. При отсутствии поставляемого колеса установите ту же версию QuickJS-NG для архитектуры сервера.

```bash
set -eu
umask 077
py=/opt/python/python-3.12/bin/python3
php=/opt/php/8.3/bin/php
test -s release/data/yoga.sqlite
mkdir -p release/data/{media,sessions}
"$py" -m pip install --no-index --target release/vendor wheels/*.whl
"$php" -l release/public/index.php
"$php" -l release/engine/admin.php
"$py" -I release/engine/dispatch.py <<'EOF' >/dev/null
{"method":"GET","path":"/","params":{}}
EOF
```

5. Для запуска задайте пароль в закрытом каталоге. Введите его при запросе в SSH, используя не менее 16 символов. Настройте PHP с PDO SQLite, fileinfo, mbstring, session и proc_open. Параметры загрузки задаёт `.user.ini`. Разрешите подстановки Apache через `.htaccess`.

```bash
cd release
umask 077
read -r -s -p 'Новый пароль редактора ' secret
printf '\n'
printf '%s' "$secret" | /opt/php/8.3/bin/php -r '$v=stream_get_contents(STDIN); if(strlen($v)<16||strlen($v)>72)exit(1); file_put_contents("data/admin.hash.new",password_hash($v,PASSWORD_DEFAULT),LOCK_EX);' && mv data/admin.hash.new data/admin.hash
unset secret
test -s data/admin.hash
chmod 700 data data/media data/sessions
chmod 600 data/admin.hash data/yoga.sqlite
```

6. Расположите приватную часть в `~/yoga-release`, рядом с `~/www`. При обновлении предварительно сохраните старую версию в отдельном закрытом каталоге. Скопируйте только содержимое `public/` со скрытыми файлами в новый каталог внутри `~/www`. Назначьте публичным каталогам права 755, файлам 644. Проверьте копию на тестовом адресе. Для другого домена измените проверку Origin, канонический адрес, robots.txt и sitemap. Переключите корень сайта на готовую версию. Убедитесь, что в настройках хостинга включён редирект HTTP → HTTPS и сертификат охватывает оба имени. Правило для www находится в `.htaccess`.
7. Проверьте `/`, `/pages/raspisanie`, `/admin`, `/admin/advanced`, `/sitemap.xml`, загрузку шрифтов и старые адреса. Операции записи тестируйте на отдельной базе. Сравните публичные страницы с исходной версией. После замены шаблонов очистите таблицу `cache` либо подождите 15 минут. Публикация из админки сбрасывает кэш автоматически.

## Резервное копирование

Из домашнего каталога в SSH при отсутствии редактирования выполните

```bash
set -eu
umask 077
dest="$HOME/yoga-backup-$(date +%Y%m%d-%H%M%S)"
mkdir "$dest"
/opt/python/python-3.12/bin/python3 - "$dest" <<'PY'
import sqlite3,sys
src=sqlite3.connect('file:yoga-release/data/yoga.sqlite?mode=ro',uri=True)
out=sqlite3.connect(sys.argv[1]+'/yoga.sqlite')
src.backup(out)
assert out.execute('pragma integrity_check').fetchone()==('ok',)
out.close()
PY
tar -czf "$dest/media.tgz" -C yoga-release/data media
tar -tzf "$dest/media.tgz" >/dev/null
```

Сохраните копию на отдельном защищённом носителе. Для отката восстановите прежний каталог сайта и соответствующую ему базу. Если прежняя база WordPress сохранилась без изменений, достаточно вернуть прежний корень сайта. При необходимости импортируйте SQL в новую пустую базу и укажите её параметры в закрытой конфигурации WordPress. Сохраните текущую версию перед откатом.

## Смена пароля

В SSH перейдите в `~/yoga-release` и выполните блок задания пароля начиная со строки `umask 077`. Смена хеша завершит ранее открытые сеансы. Не передавайте пароль в командной строке и не публикуйте файлы из `data`.
