"""Optional acceptance/CI utility. Plain W3C WebDriver HTTP, no npm or Python packages."""
import json
import os
import shutil
import subprocess
import tempfile
import socket
import time
import urllib.request
import urllib.error
from contextlib import contextmanager


def request(url, data=None, method=None, timeout=90):
    payload = None if data is None else json.dumps(data).encode()
    req = urllib.request.Request(url, data=payload, method=method, headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError(error.read().decode()) from error


@contextmanager
def browser():
    family=os.environ.get('STUDIO_BROWSER','firefox')
    drivers={'firefox':('GECKODRIVER','geckodriver'),'chromium':('CHROMEDRIVER','chromedriver'),'webkit':('WEBKITDRIVER','WebKitWebDriver')}
    env,name=drivers[family]
    binary=os.environ.get(env) or shutil.which(name)
    if not binary:
        raise RuntimeError(f'Set {env} to the native {family} driver for this optional browser test.')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
    if family=='firefox':
        args=['--host','127.0.0.1','--port',str(port)]
        caps={'browserName':'firefox','moz:firefoxOptions':{'args':['-headless']}}
    elif family=='chromium':
        args=['--port='+str(port)];options={'args':['--headless','--disable-dev-shm-usage']}
        if os.getenv('CHROME_BINARY'):options['binary']=os.environ['CHROME_BINARY']
        caps={'browserName':'chrome','goog:chromeOptions':options}
    else:
        args=['--host=127.0.0.1','--port='+str(port)];caps={'browserName':'MiniBrowser'}
    with tempfile.TemporaryFile() as logs:
        driver = subprocess.Popen([binary,*args],stdout=logs,stderr=logs,text=True)
        sid = None
        try:
            host=f'http://127.0.0.1:{port}'
            for _ in range(100):
                if driver.poll() is not None: raise RuntimeError(f'{name} exited with {driver.returncode}')
                try: request(host+'/status',timeout=1);break
                except OSError:time.sleep(.05)
            sid=request(host+'/session',{'capabilities':{'alwaysMatch':caps}})['value']['sessionId']
            cmd=lambda path,data=None,method=None:request(host+'/session/'+sid+path,data,method)['value']
            cmd('/timeouts',{'script':85000,'pageLoad':40000})
            yield cmd
        finally:
            if sid:
                try: cmd('',None,'DELETE')
                except Exception: pass
            driver.terminate();driver.wait(timeout=10)


def js(cmd, body, *args):
    code="const done=arguments[arguments.length-1];(async()=>{"+body+"})().then(value=>done({value}),e=>done({failure:String(e)+'\\n'+(e.stack||'')}));"
    result=cmd('/execute/async',{'script':code,'args':list(args)})
    if 'failure' in result: raise RuntimeError(result['failure'])
    return result.get('value')
