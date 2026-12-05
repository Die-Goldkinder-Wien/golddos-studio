"""Use the chapter table and the shared Save button; verify independent on-disk changes."""
import json
import tempfile
from pathlib import Path
from browser import workspace
from driver import browser, js
from story import Editor, sample, write


def main():
    with tempfile.TemporaryDirectory(prefix='studio-chapter-overview-') as name, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(name);root=tmp/'working';sample(root,use_external=False)
        manifest=json.loads((root/'manifest.json').read_text())
        defs=manifest['definitions'];game_ref=manifest['entryGame']
        game_file=root/'world'/'adventure.json';game_file.parent.mkdir()
        (root/defs[game_ref]).rename(game_file);defs[game_ref]='world/adventure.json'
        def game(): return json.loads(game_file.read_text())
        initial=game()['entryChapter']
        chapter=json.loads((root/defs[initial]).read_text())
        # A registered scene counts only if it is assigned to this chapter.
        original_scene=json.loads((root/defs[chapter['entryScene']]).read_text())
        defs['scene:annex']='scenery/annex.json'
        write(root/defs['scene:annex'],{**original_scene,'id':'annex','objects':[]})
        chapter['scenes'].append('scene:annex');write(root/defs[initial],chapter)
        write(root/'manifest.json',manifest)
        ed=Editor(cmd)
        def text(selector): return js(cmd,'return document.querySelector(arguments[0]).textContent',selector)
        def rows():
            return js(cmd,"return [...document.querySelector('#chapterRows').rows].map(r=>[r.dataset.ref,r.cells[1].innerText.trim(),r.cells[2].innerText.trim()])")
        def page(key): ed.click(f'#sideChapters [data-chapter-page={key}]')
        def active(): return js(cmd,"return document.querySelector('#sideChapters [aria-current=true]').dataset.chapterPage")
        def start(): return js(cmd,"return document.querySelector('#startChapter').value")
        def move(ref,step): ed.click(f'#chapterRows [data-ref="{ref}"] [data-step="{step}"]')
        def reload():
            cmd('/refresh',{});ed.wait("!document.querySelector('#launch').disabled");ed.editor('chapters')

        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.wait("!document.querySelector('#launch').disabled")
            ed.editor('chapters')
            assert active()=='overview' and text('#pageTitle')=='Kapitelübersicht'
            assert js(cmd,"return [...document.querySelectorAll('#sideChapters button')].map(b=>b.textContent)")==['Übersicht','Globale Einstellungen']
            assert js(cmd,"return [...document.querySelectorAll('.chapter-table th')].map(c=>c.textContent)")==['Reihenfolge','Kapiteltitel','Szenen']
            assert rows()==[[initial,'Hof','2']] and js(cmd,"return document.querySelectorAll('#chapterRows button:disabled').length")==2
            assert js(cmd,"const b=document.querySelector('#createChapter').getBoundingClientRect(),t=document.querySelector('.chapter-table').getBoundingClientRect();return b.bottom<=t.top && Math.abs(b.right-t.right)<1")
            ed.chapter(initial)
            assert text('#pageTitle')=='Hof' and not js(cmd,"return document.querySelector('#chapterDetail').hidden")
            page('overview');assert text('#pageTitle')=='Kapitelübersicht'
            ed.chapter(initial);ed.editor('chapters');assert text('#pageTitle')=='Kapitelübersicht'
            for title in ['Werkstatt','Am Ufer']:
                ed.click('#createChapter')
                ed.fields(**{'chapterName.de':title,'chapterName.en':title,'source':'existing','existing':chapter['entryScene']})
                ed.save();ed.editor('chapters')
            base=game();a,b,c=base['chapters']
            assert rows()==[[a,'Hof','2'],[b,'Werkstatt','1'],[c,'Am Ufer','1']] and base['entryChapter']==a

            move(a,1);assert [r[0] for r in rows()]==[b,a,c]
            move(c,-1);order=[b,c,a]
            assert [r[0] for r in rows()]==order and game()==base
            assert js(cmd,"return [...document.querySelector('#chapterRows').rows].map(r=>[r.querySelector('span').textContent,...[...r.querySelectorAll('[data-step]')].map(b=>b.disabled)])")==[['1',True,False],['2',False,False],['3',False,True]]
            page('settings');assert active()=='settings' and start()==a
            ed.click('#save');assert game()=={**base,'chapters':order}
            reload();assert [r[0] for r in rows()]==order
            page('settings')
            assert text('#pageTitle')=='Globale Einstellungen' and text('label[for=startChapter]')=='Startkapitel'
            assert text('#startChapterHint')=='Mit diesem Kapitel beginnt ein neues Spiel.'
            assert js(cmd,"return document.querySelectorAll('#chapterSettings :is(select,input,textarea)').length")==1
            assert js(cmd,"return [...document.querySelector('#startChapter').options].map(o=>o.text)")==['Werkstatt','Am Ufer','Hof'] and start()==a
            ed.click(f'#startChapter option[value="{c}"]')
            assert game()['entryChapter']==a
            ed.click('#save');assert game()=={**base,'chapters':order,'entryChapter':c}
            reload();assert [r[0] for r in rows()]==order
            page('settings');assert start()==c
            ed.click('#uiLanguage summary');ed.click('#uiLanguage button[value=en]')
            assert text('#pageTitle')=='Global settings' and start()==c
            page('overview');assert text('#pageTitle')=='Chapter overview'
            print('PASS: one- and three-chapter entry, title → detail → overview, both arrow directions, scene counts; separate order and start changes verified through Save and reload.')


if __name__=='__main__':main()
