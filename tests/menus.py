"""Verify the shared selection marker and real keyboard navigation across menu layouts."""
import tempfile
from pathlib import Path
from browser import workspace
from driver import browser, js
from story import Editor, sample


def main():
    with tempfile.TemporaryDirectory() as td, tempfile.TemporaryFile() as logs, browser() as cmd:
        tmp=Path(td); root=tmp/'working'; sample(root,use_external=False)
        ed=Editor(cmd)
        def key(value):
            cmd('/actions',{'actions':[{'type':'key','id':'keys','actions':[
                {'type':'keyDown','value':value},{'type':'keyUp','value':value}]}]})
            ed.idle()
        def marker(selector):
            js(cmd,"""const el=document.querySelector(arguments[0]),s=getComputedStyle(el);
                if (!el.getClientRects().length || s.borderInlineStartColor!=='rgb(90, 50, 180)' ||
                    s.borderInlineStartWidth!=='3px' || s.boxShadow!=='none' ||
                    s.borderBottomColor!=='rgba(0, 0, 0, 0)' || s.fontWeight!=='700') throw Error(el.outerHTML);
                """,selector)
        with workspace(root,tmp,logs) as url:
            cmd('/url',{'url':url});ed.idle()
            # Change only the selected marker in the loaded stylesheet, like DevTools.
            js(cmd,"""const sheet=[...document.styleSheets].find(s=>s.href?.endsWith('/menus.css'));
                const rule=[...sheet.cssRules].find(r=>r.style?.borderInlineStartColor.includes('--gd-gold'));
                rule.style.borderInlineStartColor='rgb(90, 50, 180)';""")
            for theme in ('light','dark'):
                ed.click('#uiTheme summary');ed.click(f'#uiTheme button[value="{theme}"]')
                ed.click('.menus details:first-child summary');ed.click('.menus [data-tool=filesTool]')
                for tool in ('checksTool','previewTool','historyTool','filesTool'):
                    ed.click(f'#sideTools [data-tool={tool}]')
                    marker('#sideTools [aria-current=true]')
                    assert js(cmd,"return [...document.querySelectorAll('#toolsPage > section:not([hidden])')].map(s=>s.id)")==[tool]
                    assert js(cmd,"return document.querySelector('#sideTools [aria-current=true]').dataset.tool")==tool
                ed.editor('game-settings');ed.click('#gameSettingsNav [data-page=display]')
                marker('#gameSettingsNav [data-page=display]')
                ed.click('#editorPicker summary');key('\ue011')  # Home: focus first (selected) editor
                marker('#editorChoices [aria-current=page]')
                assert js(cmd,"return document.activeElement.matches('#editorChoices [aria-current=page]:focus-visible') && getComputedStyle(document.activeElement).outlineStyle!=='none'")
                key('\ue015');key('\ue007')  # ArrowDown, Enter: open Chapters
                marker('#sideChapters [aria-current=true]')
                ed.chapter('chapter:intro');ed.section('goals')
                marker('#chapterDetail .chapter-tabs [aria-current=page]')
                assert not js(cmd,"return !!document.querySelector(':is(.menu,.sidebar,.record-tabs) :is(button,a):not(.menu-entry)')")
            print('PASS: one live CSS marker across menus and tabs, all four tool panels, mouse and keyboard in both themes.')


if __name__=='__main__':main()
