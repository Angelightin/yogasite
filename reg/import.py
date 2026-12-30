import json,sqlite3,sys,pathlib,re
root=pathlib.Path(__file__).resolve().parents[1]
src=json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
target=pathlib.Path(sys.argv[2])
if target.exists(): raise ValueError("Create a new database for import")
db=sqlite3.connect(target)
db.executescript("CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);")
for f in sorted((root/"drizzle").glob("000[0-3]*.sql")): db.executescript(f.read_text(encoding="utf8"))
for name in ['d1_migrations','cms_pages','cms_history','studio_content','studio_drafts']:
    fields=[r[1] for r in db.execute(f"pragma table_info({name})")]
    rows=src[name]
    if not fields or any(sorted(r)!=sorted(fields) for r in rows): raise ValueError(name)
    db.executemany(f"insert into {name} values("+','.join('?'*len(fields))+")",[[row[k] for k in fields] for row in rows])
    assert [dict(zip(fields,r)) for r in db.execute(f"select * from {name}")]==rows
    print(name,len(rows))
db.executescript("""
CREATE TABLE media (key TEXT PRIMARY KEY, metadata TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE attempts (ip TEXT PRIMARY KEY, since INTEGER, tries INTEGER);
CREATE TABLE cache (path TEXT PRIMARY KEY, date TEXT NOT NULL, html TEXT NOT NULL);
""")
db.commit()
assert db.execute('pragma integrity_check').fetchone()==('ok',)
print('Integrity OK')
db.close()
