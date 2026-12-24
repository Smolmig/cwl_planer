"""Generate only synthetic Aurora workbooks. Use checked #492 headers, never run PR JS."""
import json,re,subprocess,sys
from pathlib import Path
from openpyxl import Workbook
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=False)
def source(name):
    return subprocess.check_output(['git','show','227fb78fdee202693110126c32bfe2614220676a:tests/clashperk-'+name+'.test.cjs'],text=True)
s=source('evidence')
u=source('upload-browser')
clan='#000002'
p=clan+'00'
title='Test ('+clan+')'
def head(prefix):
    h=next(h for h in re.findall(r'"([^"\n]*\|[^"\n]*)"',s) if h.startswith(prefix))
    return (h+clan if h.endswith('|') else h).split('|')
def book(name,*sheets):
    w=Workbook()
    w.remove(w.active)
    for label,headers,rows in sheets:
        tab=w.create_sheet(label)
        tab.append(headers)
        for row in rows: tab.append(row)
    w.save(out/(name+'.xlsx'))
log=json.loads(u.split('const head=')[1].split(';')[0])
miss=json.loads(u.split('const missedHead=')[1].split(';')[0])
def hit(i,enemy,home=True,cwl=True):
    a,d=(p,'#LYQ') if home else ('#LYQ',p)
    v=3 if home else 2
    return [a,'A',1,15,i,1 if home else 2,a,d,v,v,100 if home else 80,d,'B',1,15,int(home),clan,'Test','Master I',enemy,'Other','Master I',45443+i,1 if cwl else 2,'CWL' if cwl else 'Regular']
opp=['#GG'+v for v in 'PYLQGRJ']
book('01-CW',(title,log,[hit(31,'#QQQ',True,False)]))
book('02-CWL',(title,log,[hit(i,t,h) for i,t in enumerate(opp,1) for h in (True,False)]))
book('03-Missed',('Missed Attacks',miss,[['A',p,'Test','Other',31,45476,'Regular',2,1],['B',clan+'20','Test','Other',31,45476,'Regular',2,2]]))
book('04-War-Stats',(title,head('Name|Tag|Town Hall|Wars Participated|Number of Attacks|Total Stars'),[['A',p,14,1,1,3,3,3,3,100,100,1,0,0,0,0,1,3,3,100,100,1,-1,0]]))
book('05-CWL-Stats',(title,head('Name|Tag|Town Hall|Wars Participated|Number of Attacks|Attack Percentage'),[['A',p,15,7,7,100,21,3,21,3,700,100,7,0,0,0,0,7,14,2,560,80,0,0,1,0]]),
 ('Ranking',head('Rank|Clan|'),[[i+1,'Test',t,7,14 if i else 91,700] for i,t in enumerate([clan]+opp)]),
 ('Rounds',head('Round|Clan|'),[[i,'Test',clan,1,3,100,'Other',t,1,2,80] for i,t in enumerate(opp,1)]),
 *[('Round '+str(i)+' - Test',head('Clan|Opponent|'),[['Test','Other','A',p,3,3,0,100,'B','#LYQ',1,15,1,15,2,80]]) for i in range(1,8)])
book('06-Season',('1 Jan – 29 Jan 2024',head('Name|Tag|Discord|'),[['A',p,None,None,None,None,15,0,None,100,2,-7,1200,0,9,7,0,1,2,500,40,20,999]]))
book('07-Members',('All Members',head('NAME|TAG|Discord'),[['A',p,None,None,None,'Test','Mem',1200,'Gold','out',15,0,90,80,40,1234]]),
 ('Units',head('NAME|TAG|Town-Hall|Rushed'),[['A',p,15,0,40,8]]),('Equipment',head('NAME|TAG|Town-Hall|Orb'),[['A',p,15,8]]))
book('08-Capital',(title,head('Weekend|League'),[['2024-01-05','Gold',1200,200,6,2,100,50,-2,'Stayed']]))
for i,n in enumerate([1,52],9):
    book(f'{i:02}-Raids-{n}',(title,head('Name|Tag|Total Loot'),[['A',p,1200,5,1,6,0,1,n]]))
book('11-Last-Wars',('All Clans',head('Name|Tag|Clan|Total Wars'),[['A',p,'Test',5,45292,'days']]))
