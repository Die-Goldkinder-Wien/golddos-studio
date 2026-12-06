"""Verify chapter defaults, their actual readers/writers, and scoped round trips."""
import json
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from browser import workspace
from chapter_detail import read
from driver import browser, js
from story import Editor, sample, write


chapter,scene,probe='chapter:mill','scene:pump','profile:trial'
key='pegel'  # deliberately shared by two chapters, game, flags, variables and a scene local


def project(root):
    sample(root,use_external=False);m=read(root/'manifest.json');defs=m['definitions']
    def doc(ref):return read(root/defs[ref])
    def put(ref,**props):
        kind,id=ref.split(':');path=defs.setdefault(ref,f'{kind}/{id}.json')
        write(root/path,{'kind':kind,'id':id,**props})
    def call(id,**p):
        m['requires']['capabilities']['core:'+id]=1
        return {'type':'core:'+id,'params':p}
    def var(id,scope='chapter',**p):return call(id,scope=scope,key=key,**p)
    def flag(op='flag',value=True):return call(op,key=key,value=value)
    def run(ref):return call('run-event',event=ref)
    feedback=call('feedback',text='sissi.first')
    art={'width':30,'height':40,'asset':'asset:actor'}
    def obj(id,action,**more):return {**art,'id':id,'x':40,'y':60,'label':id,'action':action,**more}

    put('event:valve',once=False,effects=[flag('set-local',False),flag('set-flag')])
    put('event:outer',once=False,steps=[feedback,run('event:valve')])
    put('event:world',once=False,effects=[var('write','global',value=17)])
    put('event:foreign',once=False,effects=[flag('set-flag'),var('add',amount=1)])
    put('puzzle:scale',title='scale',incomplete='sissi.first',when=var('value',op='gte',value=0),
        success=[feedback,var('write',value=3)])
    put('speaker:guide',name='guide')
    put('dialogue:training',entry='start',nodes={
        'start':{'text':'sissi.first','speaker':'speaker:guide','choices':[{'id':'more','label':'reply','steps':[var('add',amount=1)]}]},
        'unused':{'text':'unused','speaker':'speaker:guide','after':[var('add',amount=9)]}})
    guard=call('all',conditions=[var('value','global',value=7),call('any',conditions=[flag('local'),flag()])])
    put('entity:gate',category='object',template={**art,'label':'gate','action':feedback,'visibleWhen':guard})
    put(scene,title='mill',location='location:morning',locals={key:{'initial':False,'restore':'reset'}},objects=[
        obj('valve',run('event:outer')),{'id':'gate','entity':'entity:gate','x':30,'y':60},
        {'id':'paint','entity':'entity:gate','x':20,'y':60,'visibleWhen':flag('local'),'label':'paint'},
        obj('scale',call('solve',puzzle='puzzle:scale')),obj('guide',call('dialogue',dialogue='dialogue:training')),
        obj('dial',call('feedback',text='display',args={'level':{'scope':'chapter','key':key},'world':{'scope':'global','key':key}})),
        obj('world',run('event:world'),when=var('value','global',value=7))])
    put('profile:start',chapter=chapter,scene=scene,flags={})
    put(probe,chapter=chapter,scene=scene,flags={key:True})
    put(chapter,title='mill',entryScene=scene,scenes=[scene],profiles=['profile:start',probe],entryProfile='profile:start',
        flags={key:False},variables={key:{'initial':2}},puzzles=['puzzle:scale'],
        completion={'mode':'explicit','when':call('not',condition=var('value',value=1))})
    first=doc('chapter:intro');first['variables']={key:{'initial':19}};first['flags'][key]=True;write(root/defs['chapter:intro'],first)
    put('profile:morning',chapter='chapter:intro',scene='scene:morning',flags={key:False})
    put('scene:morning',title='title.shared',location='location:morning',objects=[obj('foreign',run('event:foreign'),when=flag())])
    game=doc(m['entryGame']);game.update(chapters=[*game['chapters'],chapter],variables={key:{'initial':7}})
    game['hud']={'buttons':{'reset':{'chapter':chapter,'label':'reset','action':run('event:zero')},
        'elsewhere':{'chapter':'chapter:intro','label':'foreign','action':run('event:foreign')}},'shortcuts':['reset','elsewhere']}
    put('event:zero',once=False,effects=[var('reset-value')])
    write(root/defs[m['entryGame']],game)
    words={'mill':'Pumpwerk','valve':'Zulauf','gate':'Schleuse','paint':'Attrappe','scale':'Messung','guide':'Aufsicht',
        'reply':'Pegel erhöhen','world':'Weltstand','foreign':'Fremdes Kapitel','dial':'Anzeige','unused':'Tote Zeile',
        'display':'Pegel: {level} / {world}','reset':'Nullstellen','engine.next':'Weiter','engine.cancel':'Beenden'}
    for path in m['locales']['files'].values():write(root/path,{**read(root/path),**words})
    write(root/'_studio/story-names.json',{'version':1,'names':{probe:'Probebetrieb','event:valve':'Zulauf öffnen'}})
    write(root/'manifest.json',m)
    return doc


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-values-') as name,tempfile.TemporaryFile() as logs,browser() as cmd:
        tmp=Path(name);root=tmp/'working';doc=project(root);ed=Editor(cmd)
        row=lambda kind,id:f'table[data-values={kind}] tr[data-value="{id}"]'
        field=lambda name:js(cmd,'return document.querySelector("#storyFields [name="+arguments[0]+"]").value',name)
        text=lambda sel:js(cmd,'return document.querySelector(arguments[0]).innerText',sel)
        query=lambda:dict((k,v[0]) for k,v in parse_qs(urlsplit(cmd('/url')).query).items())
        def expand(kind,id=key):
            sel=row(kind,id)+' .chapter-disclosure'
            if js(cmd,"return document.querySelector(arguments[0]).getAttribute('aria-expanded')",sel)!='true':ed.click(sel)
            assert (query()['kind'],query()['value'])==(kind,id)
            return cmd('/url')
        def links(group):
            return js(cmd,"const h=[...document.querySelectorAll('.value-uses h3')].find(h=>h.textContent===arguments[0]);return [...(h?.nextElementSibling.querySelectorAll('button')??[])].map(b=>b.textContent)",group)
        def visit(fragment):
            found=js(cmd,"const a=[...document.querySelectorAll('.value-uses button')].filter(e=>e.textContent.includes(arguments[0]));if(a.length===1)a[0].click();return a.length",fragment)
            assert found==1,(fragment,text('#chapterDetail'));ed.idle()
        def check_return(url):
            ed.click('#toSceneOverview' if query().get('workspace')=='scenes' else '#backContext')
            assert cmd('/url')==url and js(cmd,"return !!document.querySelector('.value-uses')")
        def fail(expected):
            ed.click('#storySubmit')
            assert expected in text('#storyError'),text('#storyError')
        def dialog_button(label):
            js(cmd,"[...document.querySelectorAll('#storyFields button')].find(e=>e.textContent===arguments[0]).click()",label)
        def play(button,profile,overridden,variables):
            def inspect():
                js(cmd,"document.querySelector('#inspectPreview').click()");ed.idle()
                return json.loads(js(cmd,"return document.querySelector('#inspection').textContent"))
            def visible(s):return next(t['visible'] for t in s['targets'] if t['id']=='gate')
            studio=cmd('/window');ed.click(button)
            [engine]=[h for h in cmd('/window/handles') if h!=studio]
            start=inspect();state=start['state']
            assert start['context']=={'chapter':chapter,'profile':profile,'scene':scene} and visible(start)==overridden
            assert state['earned']['values']=={k:d['initial'] for k,d in variables.items()} and state['global'][key]==7
            assert type(state['earned']['values'][key]) is int and state['earned']['values']['freigabe'] is False
            assert state['effectiveFlags'][key] is overridden and state['supplied']==({key:True} if overridden else {})
            if not overridden:
                cmd('/window',{'handle':engine})
                valve=cmd('/element',{'using':'css selector','value':'[data-ui=actions] button[data-id=valve]'})['element-6066-11e4-a52e-4f735466cecf']
                cmd('/element/'+valve+'/click',{});ed.wait("document.querySelector('[data-ui=scene]').dataset.busy==='false'")
                cmd('/window',{'handle':studio});after=inspect()
                assert visible(after) and after['state']['earned']['flags'][key] and not after['state']['locals'][key]
            cmd('/window',{'handle':engine});cmd('/window',None,'DELETE');cmd('/window',{'handle':studio})
        writes,reads,profiles='Wird geändert durch','Wird abgefragt von','Startwert überschrieben in:'
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle();ed.editor('chapters')
            assert not js(cmd,"return document.querySelector('#chapterOverview').hidden"),text('#validation')
            ed.chapter(chapter);ed.section('values')
            assert js(cmd,"return !document.querySelector('#sideChapter').hidden && document.querySelector('#chapterSections [aria-current=true]').dataset.section")=='values'
            assert js(cmd,"return [...document.querySelectorAll('.value-table')].map(t=>[...t.querySelectorAll('th')].map(h=>h.textContent))")==[
                ['Kennung','Anfangswert','Verwendung'],['Kennung','Typ','Anfangswert','Verwendung']]
            original=doc(chapter);other=doc('chapter:intro');game=doc('game:sample')
            ed.button('Schalter anlegen');ed.fields(key=key);fail('bereits');ed.fields(key='reserve',initial='true');ed.save()
            assert doc(chapter)['flags']=={key:False,'reserve':True}

            # The definition fits locally at max=1 but its puzzle writes 3: the
            # installed Engine still has to accept the entire candidate.
            ed.click(row('variables',key)+' .chapter-link')
            assert js(cmd,"return document.querySelector('#storyFields [name=key]').readOnly") and field('initial')=='2'
            ed.fields(initial='0',min='1',max='3');fail('Grenzen');ed.fields(min='0',max='1');fail('STATE.VALUE')
            assert doc(chapter)['variables']==original['variables']
            ed.fields(max='3');ed.save()
            ed.button('Variable anlegen');ed.fields(key='signal',type='string');ed.fields(initial='0')
            assert not js(cmd,"return !!document.querySelector('#storyFields [name=min]')")
            dialog_button('Wert hinzufügen');ed.fields(choice='offen');fail('Liste')
            dialog_button('Wert hinzufügen');js(cmd,"document.querySelectorAll('#storyFields [name=choice]')[1].value='0'")
            ed.save();ed.button('Variable anlegen');ed.fields(key='freigabe',type='boolean');ed.fields(initial='false')
            assert not js(cmd,"return !!document.querySelector('#storyFields [name=max], #storyFields [name=choice]')")
            ed.save();ed.button('Variable anlegen');ed.fields(key='leer',type='string');ed.save()
            variables={key:{'initial':0,'min':0,'max':3},'signal':{'initial':'0','choices':['offen','0']},
                'freigabe':{'initial':False},'leer':{'initial':''}}
            cmd('/refresh',{});ed.idle()
            saved=doc(chapter)['variables'];assert saved==variables and type(saved[key]['initial']) is int and saved['freigabe']['initial'] is False
            ed.click(row('variables','signal')+' .chapter-link')
            assert field('type')=='string' and field('initial')=='0' and js(cmd,"return [...document.querySelectorAll('[name=choice]')].map(f=>f.value)")==['offen','0']
            ed.click('#storyCancel')

            f=expand('flags')
            assert len(links(writes))==len(links(reads))==1 and links(profiles)==['Probebetrieb → Ein']
            assert 'Zulauf öffnen' in links(writes)[0] and 'Schritt 2' in links(writes)[0] and 'Schleuse' in links(reads)[0]
            assert 'Aus'==text(row('flags',key)+' td:nth-child(2)')
            play('#testChapter','profile:start',False,variables)
            visit('Probebetrieb');play('#testProfile',probe,True,variables);check_return(f)
            # A nested inherited guard must edit the leaf in the raw template,
            # not its siblings, the scene instance, or the definition of the flag.
            before=doc('entity:gate');raw=doc(scene);visit('Schleuse')
            assert query()['ref']=='entity:gate' and field('type')=='core:flag'
            ed.fields(key='reserve');ed.save();check_return(f)
            before['template']['visibleWhen']['params']['conditions'][1]['params']['conditions'][1]['params']['key']='reserve'
            assert doc('entity:gate')==before and doc(scene)==raw and links(reads)==[]
            assert text(row('flags','reserve')+' td:last-child')=='1 Fundstelle'
            visit('Zulauf öffnen');assert field('type')=='core:set-flag' and query()['ref']=='event:valve'
            assert not js(cmd,"return !!document.querySelector('#storyFields details')")  # /effects has no step.when
            ed.fields(value='false');ed.save();check_return(f)
            assert doc('event:valve')['effects'][1]['params']=={'key':key,'value':False} and links(writes)[0].endswith('Aus')
            visit('Probebetrieb');assert (query()['ref'],query()['profile'],query()['tab'])==(chapter,probe,'flags')
            ed.detail_fields(**{'flag.'+key:'false'});ed.click('#save');check_return(f)
            assert links(profiles)==['Probebetrieb → Aus'] and doc(chapter)['flags'][key] is False

            v=expand('variables');assert v!=f and not links(profiles)
            assert len(links(writes))==3 and len(links(reads))==3,(links(writes),links(reads))
            assert all(any(name in p for p in links(writes)) for name in ('Pegel erhöhen','Messung','Nullstellen'))
            assert all(any(name in p for p in links(reads)) for name in ('Anzeige','Messung','Kapitelabschluss'))
            assert all(s not in text('.value-uses') for s in ('Fremdes Kapitel','Weltstand','Tote Zeile','{world}','Zulauf öffnen'))
            visit('Pegel erhöhen');assert field('type')=='core:add' and query()['detail']=='start'
            ed.fields(amount='2');ed.save();check_return(v);assert '+2' in text('.value-uses')
            visit('Kapitelabschluss');assert query()['tab']=='completion' and field('type')=='core:value' and field('scope')=='chapter'
            ed.fields(scope='global');ed.save();check_return(v);assert len(links(reads))==2
            assert doc(chapter)['completion']['when']['params']['condition']['params']['scope']=='global'
            visit('Anzeige');assert field('type')=='core:feedback'
            ed.fields(**{'scope.level':'global'});ed.save();check_return(v);assert len(links(reads))==1
            assert doc(scene)['objects'][5]['action']['params']['args']=={k:{'key':key,'scope':'global'} for k in ('level','world')}
            visit('Zahl verändern');cmd('/back',{})
            ed.wait("!document.querySelector('#storyDialog').open && document.querySelector('.chapter-disclosure[aria-expanded=true]')?.getAttribute('aria-controls')==='uses-variables-pegel'")
            assert cmd('/url')==v;cmd('/refresh',{});ed.idle();assert len(links(writes))==3 and len(links(reads))==1
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert len(links('Changed by'))==3 and 'Integer' in text(row('variables',key))
            assert doc('game:sample')==game and doc('chapter:intro')==other

            print('PASS: typed defaults and rejected constraints; exact scoped reads/writes and expanded returns. Flag-gated object verified with regular and overridden starts in the running Engine.')


if __name__=='__main__':main()
