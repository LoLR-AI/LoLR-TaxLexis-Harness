"""Replaceable internal draft store, not a production authentication authority.
Arguments identify authenticated host principals and already-confirmed business scope.
The client has no write or query access to this file. Never put its contents into a model context.
"""
from .source import h,require,Archive,registry
from .decision import replay
import json,secrets,sqlite3
from contextlib import contextmanager
def dump(x):return json.dumps(x,sort_keys=True,ensure_ascii=False,separators=(',',':'))
def org(client):return len(client)==2 and all(type(a)is str and a.strip() for a in client)

class Desk:
    def __init__(self,path,library):
        self.db=sqlite3.connect(path,timeout=4,isolation_level=None)
        self.library=library
        self.db.executescript("""
        CREATE TABLE IF NOT EXISTS paper(id TEXT PRIMARY KEY, matter TEXT NOT NULL, n INTEGER NOT NULL,
            root TEXT NOT NULL, packet TEXT NOT NULL, result TEXT NOT NULL, digest TEXT NOT NULL, state TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS access(matter TEXT PRIMARY KEY, org TEXT, reader TEXT, author TEXT, reviewer TEXT, latest TEXT, enabled INTEGER);
        CREATE TABLE IF NOT EXISTS versions(root TEXT PRIMARY KEY, enabled INTEGER);
        """)
    def close(self):self.db.close()
    @contextmanager
    def transaction(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield
            self.db.commit()
        except BaseException:self.db.rollback();raise
    def _receipt(self,root,packet):
        p,m,records=self.library[root]
        a=Archive(m,root,records)
        trail=list(replay(p,packet,a));last,w=trail[-1]
        require(h(last)==w['original'] and w['binding']==last['binding'],'bad draft')
        return w
    def start(self,org,reader,author,reviewer,root,packet,expected,previous=None):
        principals=[org,reader,author,reviewer]
        require(all(type(x)is str and x.strip() for x in principals)and len(set(principals[1:]))==3,'principal')
        key=h([org,packet['subject'],packet['matter']])
        n=len(packet['turns'])
        require(n>0,'empty')
        with self.transaction():
            self.db.execute('INSERT OR IGNORE INTO versions VALUES(?,1)',(root,))
            require(self.db.execute('SELECT enabled FROM versions WHERE root=?',(root,)).fetchone()==(1,),'stale rule')
            head=self.db.execute('SELECT org,reader,author,reviewer,latest,enabled FROM access WHERE matter=?',(key,)).fetchone()
            if not head:
                require(n==1 and previous is None,'first')
                self.db.execute('INSERT INTO access VALUES(?,?,?,?,?,?,1)',(key,*principals,None))
            else:
                require(list(head[:4])==principals and bool(previous)and head[4:]==(previous,1),'stale or unauthorized')
                prior=self.db.execute('SELECT packet,root FROM paper WHERE id=?',(previous,)).fetchone()
                require(prior and prior[1]==root and json.loads(prior[0])==dict(packet,turns=packet['turns'][:-1]),'history')
            w=self._receipt(root,packet)
            require(w==expected,'detached draft')
            token=secrets.token_hex(16)
            self.db.execute('INSERT INTO paper VALUES(?,?,?,?,?,?,?,?)',(token,key,n,root,dump(packet),dump(w),h([token,key,n,root,packet,w]),'review'))
            self.db.execute('UPDATE access SET latest=? WHERE matter=?',(token,key))
        return token
    def _read(self,t):
        return self.db.execute("""SELECT p.matter,p.n,p.root,p.packet,p.result,p.digest,p.state,a.org,a.reader,a.author,a.reviewer,a.latest,a.enabled,v.enabled
            FROM paper p JOIN access a ON p.matter=a.matter JOIN versions v ON v.root=p.root WHERE p.id=?""",(t,)).fetchone()
    def _check(self,t,r):
        if not r[12]:return 'revoked'
        if r[11]!=t:return 'superseded'
        if not r[13]:return 'updating'
        key,n,root,packet,result,digest,state=r[:7]
        try:
            packet=json.loads(packet);w=json.loads(result)
            if h([t,key,n,root,packet,w])!=digest or key!=h([r[7],packet['subject'],packet['matter']]):return 'denied'
            if n!=len(packet['turns']) or self._receipt(root,packet)!=w:return 'denied'
            if w['view']['kind']!='complete':return 'returned'
        except (KeyError,TypeError,ValueError,IndexError):return 'denied'
        return state if state in ('current','review','returned')else 'denied'
    def read(self,user,t):
        with self.transaction():
            row=self._read(t)
            if not row or tuple(user)!=row[7:9]:return dict(state='denied')
            state=self._check(t,row)
            if state!='current':return dict(state=state)
            w=json.loads(row[4])
            return dict(state=state,view=w['view'],view_digest=w['view_digest'],binding=w['binding'],root=w['catalog'],id=t)
    def review(self,user,t,decision,expected_view):
        with self.transaction():
            row=self._read(t)
            require(row and tuple(user)==(row[7],row[10]) and row[10]!=row[9],'wrong role')
            require(self._check(t,row)=='review'and decision in ('current','returned'),'invalid transition')
            require(json.loads(row[4])['view_digest']==expected_view,'wrong review')
            self.db.execute('UPDATE paper SET state=? WHERE id=?',(decision,t))
    def revoke(self,user,t):
        with self.transaction():
            row=self._read(t)
            require(row and tuple(user)==(row[7],row[8])and t==row[11],'denied')
            self.db.execute('UPDATE access SET enabled=0 WHERE matter=?',(row[0],))
    def retire(self,root):
        # Host-only operation, no end-user surface.
        with self.transaction():
            require(self.db.execute('UPDATE versions SET enabled=0 WHERE root=?',(root,)).rowcount==1,'root')

def library(pack,texts):
    m,docs=registry(pack,texts)
    return {h(m):(pack,m,docs)}
