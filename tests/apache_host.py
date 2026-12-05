"""Disposable Debian/Apache + mod_php host. No launcher, rewrite rules or site-root aliases."""
import os
import shutil
import socket
import subprocess
import time
import urllib.error
import urllib.request
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def apache_workspace(studio, engine, root, tmp, log):
    if not os.getuid():
        raise RuntimeError('Run the isolated Apache test as a normal user.')
    modules=Path('/usr/lib/apache2/modules')
    php=next(iter(sorted(modules.glob('libphp8.*.so'),reverse=True)),None)
    if not php:
        raise RuntimeError('The optional hosted test requires Apache 2.4 with mod_php 8.2+.')
    site=tmp/'public'/'studio'
    site.mkdir(parents=True)
    for folder in ('php','app'):
        shutil.copytree(studio/folder,site/folder)
    for name in ('index.php','studio.config.example.php'):
        shutil.copy2(studio/name,site/name)
    (tmp/'out').mkdir()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    conf=tmp/'apache.conf'
    conf.write_text(f'''ServerRoot "{tmp}"
DefaultRuntimeDir "{tmp}"
PidFile "{tmp}/apache.pid"
ErrorLog "{tmp}/apache.log"
ServerName 127.0.0.1
Listen 127.0.0.1:{port}
LoadModule mpm_prefork_module "{modules}/mod_mpm_prefork.so"
LoadModule authz_core_module "{modules}/mod_authz_core.so"
LoadModule dir_module "{modules}/mod_dir.so"
LoadModule php_module "{php}"
User #{os.getuid()}
Group #{os.getgid()}
KeepAlive Off
DocumentRoot "{site.parent}"
<Directory "{site.parent}">
    Require all granted
    AllowOverride None
    Options None
    DirectoryIndex index.php
    <FilesMatch "\\.php$">
        SetHandler application/x-httpd-php
    </FilesMatch>
</Directory>
''')
    entry=f'http://127.0.0.1:{port}/studio/'
    env={k:v for k,v in os.environ.items() if not k.startswith('GOLDDOS_')}
    with subprocess.Popen(['/usr/sbin/apache2','-X','-f',str(conf)],env=env,stdout=log,stderr=log) as proc:
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    log.seek(0)
                    raise RuntimeError(log.read().decode(errors='replace')[-2000:] or (tmp/'apache.log').read_text())
                try:
                    with socket.create_connection(('127.0.0.1',port),timeout=.5): break
                except OSError: time.sleep(.05)
            # DirectoryIndex → canonical script directory; the query survives.
            try: urllib.request.urlopen(entry+'?setup=1')
            except urllib.error.HTTPError as error:
                setup=error.read()
                assert error.code==503 and error.url==entry+'index.php/?setup=1' and b'studio.config.php' in setup
                assert b'href="./handbook"' in setup
            else: raise AssertionError('Expected setup instructions before installing the config.')
            with urllib.request.urlopen(entry+'index.php/handbook?chapter=world') as page:
                assert page.status==200 and b'<article id="scene"' in page.read()
            paths={'project':root,'engine':engine,'export':tmp/'out','cache':tmp/'cache'}
            def php_path(path):
                return "'"+str(path).replace('\\','\\\\').replace("'","\\'")+"'"
            (site/'studio.config.php').write_text('<?php return [\n'+''.join(f"    '{k}' => {php_path(v)},\n" for k,v in paths.items())+'];\n')
            yield entry
        finally:
            proc.terminate()
            proc.wait(timeout=10)
