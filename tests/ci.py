"""Optional external CI client, not part of the PHP server. Machine-readable result and exit status."""
import argparse
import json
import sys
from urllib.parse import urljoin
from urllib.request import urlopen
from driver import browser, js

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('url',help='Running Studio URL')
    parser.add_argument('--profile',choices=['development','prototype','production'],default='production')
    parser.add_argument('--scope',default='',help='chapter:id or scene:id; default: complete package')
    parser.add_argument('--export',metavar='NEW_FOLDER')
    parser.add_argument('--scenarios',action='store_true',help='Run the project’s declared cases in an isolated Engine context')
    args=parser.parse_args()
    # Resolve the public directory entry without executing any editor JavaScript.
    with urlopen(args.url,timeout=10) as entry:
        base=entry.geturl()
    with browser() as cmd:
        cmd('/url',{'url':urljoin(base,'automation.html')})
        report=js(cmd,"""
          const w=await import('./workflow.js'),c=await w.prepare();
          const report=await w.validate(c,arguments[0],arguments[1]);
          return report;
        """,args.profile,args.scope)
        if report['status']=='passed' and (args.scenarios or args.export):
            info=js(cmd,"const w=await import('./workflow.js'),p=await w.inspect();if(p.savedRevision!==arguments[0])throw Error('Source changed during CI');return p;",report['revision'])
            if args.scenarios:
                cmd('/url',{'url':urljoin(base,'scenario.html')})
                results=js(cmd,"return await (await import('./scenario.js')).runScenarios(arguments[0])",info['savedRevision'])
                report['functional']=results;report['status']=results['status']
            if args.export and report['status']=='passed':
                if args.scope or args.profile!='production':raise ValueError('Export requires complete production preflight')
                report['export']=js(cmd,"return await (await import('./workflow.js')).exportSaved(arguments[0],arguments[1])",info,args.export)
    print(json.dumps(report,ensure_ascii=False))
    return 0 if report['status']=='passed' else 1

if __name__=='__main__':
    try: sys.exit(main())
    except Exception as e:
        print(json.dumps({'status':'failed','error':str(e)}));sys.exit(2)
