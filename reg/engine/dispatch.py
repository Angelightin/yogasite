"""Execute the existing JS templates with a per-request SQLite transaction."""
import json, sys, pathlib, sqlite3, uuid, traceback, time, resource
root = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'vendor'))
import quickjs

def run(req):
    resource.setrlimit(resource.RLIMIT_CPU, (8,9))
    db = sqlite3.connect(root / 'data/yoga.sqlite', timeout=6)
    db.row_factory = sqlite3.Row
    output = []
    def query(sql, params):
        cur = db.execute(sql, json.loads(params))
        return json.dumps(dict(results=[dict(row) for row in cur],meta=dict(changes=max(0,cur.rowcount))),ensure_ascii=False)
    ctx=quickjs.Context()
    ctx.set_memory_limit(80*1024*1024)
    ctx.set_max_stack_size(2*1024*1024)
    ctx.add_callable("query",query)
    ctx.add_callable("uuid4",lambda:str(uuid.uuid4()))
    ctx.add_callable("finish",output.append)
    ctx.add_callable("logError",lambda s: print(s[:600],file=sys.stderr))
    for file in ['platform','content.generated','studio-drafts','studio','cms']:
        ctx.eval((root/'engine'/(file+'.js')).read_text(encoding='utf-8'))
    post=req['method']=='POST'
    public=not req['path'].startswith('/api/')
    with db:
        db.execute('BEGIN IMMEDIATE' if post or public else 'BEGIN')
        ctx.get('start')(json.dumps(req,ensure_ascii=False))
        while ctx.execute_pending_job(): pass
        result=json.loads(output[0])
        if result['status']>=400:
            db.rollback()
        elif post:
            db.execute('DELETE FROM cache')
        elif public:
            db.execute('INSERT OR REPLACE INTO cache VALUES(?,?,?)',(req['path'],int(time.time()),result['body']))
    db.close()
    return output[0]

if __name__=='__main__':
    print(run(json.load(sys.stdin)))
