"""One operation over the inherited pipes. No socket, host profile or token."""
from pathlib import Path
import json, os, sys, hashlib

BASE = Path(__file__).resolve().parents[1]
def check(condition, name):
    if not condition:
        raise ValueError(name)
def emit(obj):
    data=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
    check(len(data)<=256000,'size')
    sys.stdout.buffer.write(data+b'\n')
    sys.stdout.buffer.flush()
def receive(cap):
    line=sys.stdin.buffer.readline(cap+1)
    check(0<len(line)<=cap and line.endswith(b'\n'),'frame')
    return json.loads(line)
def digest(data):
    return hashlib.sha256(data).hexdigest()
def run():
    check(sys.flags.isolated and sys.dont_write_bytecode and __debug__,'flags')
    sys.path.insert(0,str(BASE/'os'))
    import runtime
    root=Path(sys.argv[1])
    check(sys.argv[2]=='local' and sys.argv[3:] in ([],['--probe'],['--check-lock']),'args')
    policy=runtime.prepare(root)
    if sys.argv[3:]==['--check-lock']:
        with runtime.transaction(root):
            emit(dict(type='locked'))
            check(receive(100)=={'release':True},'release')
        return
    probe=sys.argv[3:]==['--probe']
    if not probe:
        req=receive(550000)
        dispatch=req.pop('dispatch',None)
        route_key=req.pop('routeKey',None)
        if dispatch is not None:
            import re
            check(sys.argv[2]=='local' and dispatch in ('local','selected','denied') and isinstance(route_key,str)
                  and re.fullmatch('[a-f0-9]{64}',route_key),'route')
        check(set(req)=={'id','op','turns','replies'} and len(req['turns'])==len(req['replies'])+1,'scope')
    with runtime.transaction(root):
        sys.path.insert(0,str(BASE/'business'))
        import broker
        service=runtime.make_local(broker,root)
        check(service.cat.pin==json.loads((BASE/'baseline.json').read_bytes())['data'],'catalog')
        if probe:
            sys.path.insert(0,str(BASE/'service'))
            from decision import BOOK
            check(len(BOOK.plans)==7 and len(BOOK.rules)==5 and len(BOOK.refs)==38,'extension')
            c=service.cat.check()
            emit(dict(type='ready',extension=dict(skills=len(BOOK.plans),references=len(BOOK.refs),rules=len(BOOK.rules)),policy=policy,python=sys.version.split()[0],data=service.cat.pin,
                      records=c['records'],skills=c['skills'],methods=c['methods'],topics=c['topics'],
                      originals=c['originals'],coverage=len(c['checks']),issued=False))
            return
        op=req['op']
        if service.log.is_file():
            # Reject duplicate delivery after a lost response. Do not execute a second time.
            with service.log.open(encoding='utf-8') as journal:
                for line in journal:
                    if json.loads(line).get('op')==op:
                        emit(dict(type='error',code='DUPLICATE_OPERATION'))
                        return
        if dispatch is None:
            ans=service.send(req)
        else:
            sys.path.insert(0,str(BASE/'service'))
            import consultation
            def ask(payload):
                check(dispatch=='selected','disabled')
                emit(dict(type='consult',op=op,routeKey=route_key,payload=payload))
                x=receive(80000)
                check(x.get('type')=='consultReply' and isinstance(x.get('answer'),dict),'bridge')
                return x['answer']
            ans=consultation.send(service,req,dispatch,route_key,ask)
        t=ans['trace']
        if t.get('hash'):
            check(ans['op']==op and t['hash']==digest(ans['text'].encode()) and
                  t['branch']==digest(json.dumps(req['turns']).encode()) and
                  t['caseRef']==req['id'][:16] and t['data']==service.cat.pin[:16] and
                  t['priorVerified']==len(req['replies']) and t['n']==len(req['turns']) and
                  t['issued'] is False,'receipt')
        else:
            check(t.get('historyMismatch') or len(req['turns'])>60 or sum(map(len,req['turns']))>24000,'no receipt')
        emit(dict(type='reply',result=ans))
if __name__=='__main__':
    try:
        run()
    except BlockingIOError:
        emit(dict(type='error',code='STATE_BUSY'))
    except Exception as e:
        print(type(e).__name__,file=sys.stderr)
        emit(dict(type='error',code='WORKER_FAILURE'))
        sys.exit(1)
