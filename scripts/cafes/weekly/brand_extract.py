"""Weekly: which NEW café websites name a matcha brand? (2026-12-06) Reads C:/temp/brandscan/sites.jsonl (brand_scan.py), finds "matcha from <brand>" style sentences for
websites not yet reviewed, and writes them to brand_review.json for a HAND CHECK. It publishes nothing: brand-near-matcha text is often a shop, news or a look-alike name.
After checking, add approved rows [brand, host, page, sentence] to brand_approved.json, add the host to brand_reviewed_hosts.json, run brand_links.py."""
import os
HERE0=os.path.dirname(os.path.abspath(__file__)); REVIEWED=set(__import__("json").load(open(HERE0+"/brand_reviewed_hosts.json",encoding="utf-8")))
import json,glob,re,collections,sqlite3,sys
sys.stdout.reconfigure(encoding='utf-8')
R=os.path.abspath(os.path.join(HERE0,"..","..",".."))+"/"
db=sqlite3.connect(R+'data/matcha.db'); brands=[r[0] for r in db.execute('select name from brands')]
GEN=re.compile(r"\b(tea|teas|co|company|matcha|garden|farm|farms|house|seicha|en|inc|llc|ltd|of|the)\b",re.I)
AL={}
for b in brands:
    AL.setdefault(b.lower(),b)
    core=re.sub(r"\s+"," ",GEN.sub(" ",b)).strip().lower()
    if len(core)>=5: AL.setdefault(core,b)
for w in ['green','premium','tradition','legion','kirkland','wild foods','dona','kanes','navitas','kuma','ceremony matcha','ceremony','leopard','encha','chaism','rya','kettl','kaju','golde','dona','365','kiyo','tezumi','ikkyu','blue bottle','chamberlain coffee',"trader joe's"]: AL.pop(w,None)
# extra names of real brands not yet in DB (checked later) 
EXTRA=['wazuka','nekohama','wabi matcha','isshiki matcha','michi usucha','matchakari','thunder thunder tea','hug the tea','eli tea bar','konomi','yamamasa','marukyu']
for e in EXTRA: AL.setdefault(e,e.title())
alt="|".join(sorted(map(re.escape,AL),key=len,reverse=True))
B=r"(?<![\w])("+alt+r")(?![\w])"
cue1=re.compile(r"(?:matcha|tea|powder|green tea)[^.|]{0,70}?\b(?:from|by|sourced|supplied|imported|provided|made by|grown by|via)\b[^.|]{0,40}?"+B,re.I)
cue2=re.compile(r"\b(?:from|by|using|uses?|use|with|serving|serves|featuring|features|partner(?:ed)?(?: with)?|carry|carries|source[sd]? (?:from|our)|powered by)\s+(?:our\s+|the\s+|premium\s+|ceremonial[- ]grade\s+|ceremonial\s+|organic\s+|single[- ]origin\s+)*"+B+r"[’']?s?\s+(?:[\w-]+\s+){0,3}?(?:matcha|ceremonial|tea|powder)",re.I)
cue3=re.compile(B+r"[’']?s?\s+(?:[\w-]+\s+){0,2}?matcha",re.I)
NEG=re.compile(r"\b(sold out|add to cart|gift|shop all|\$\d+(?:\.\d\d)?\s*(?:\||add)|best matcha (?:in|of)|rated|review)",re.I)
hosts=collections.defaultdict(lambda: collections.defaultdict(list))
for l in open('C:/temp/brandscan/sites.jsonl',encoding='utf-8'):
    r=json.loads(l)
    if r['host'] in REVIEWED: continue
    for u,w in r['w']:
        for cue in (cue1,cue2,cue3):
            for m in cue.finditer(w):
                b=AL[m.group(1).lower()]
                if len(hosts[r['host']][b])<3: hosts[r['host']][b].append([u,w[max(0,m.start()-70):m.end()+90]])
out=[[b,h,u,t] for h,d in hosts.items() for b,lst in d.items() for u,t in lst[:1] if not NEG.search(t)]
json.dump(out,open(HERE0+"/brand_review.json","w",encoding="utf-8"),ensure_ascii=False,indent=0)
print(len(out),"new brand sentences to check in brand_review.json")
