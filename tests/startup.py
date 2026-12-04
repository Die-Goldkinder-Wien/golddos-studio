"""Verify team-facing startup, fixture copying, direct LAN requests, and large HTTP uploads."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time

STUDIO=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix='studio-php-lan-') as name, tempfile.TemporaryFile() as logs:
    tmp=Path(name);root=tmp/'New Content Project'
    # Connecting a UDP socket selects a local interface; it does not send a packet.
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as probe:
        try: probe.connect(('192.0.2.1',9));ip=probe.getsockname()[0]
        except OSError:ip='127.0.0.1'
    with socket.socket() as probe:
        probe.bind(('',0));port=probe.getsockname()[1]
    env={**os.environ,'GOLDDOS_HOST':'0.0.0.0','GOLDDOS_PORT':str(port),'GOLDDOS_CACHE':str(tmp/'cache')}
    proc=subprocess.Popen(['php',str(STUDIO/'studio.php'),'--create',str(root)],env=env,stdout=logs,stderr=logs)
    try:
        for _ in range(100):
            try: sock=socket.create_connection((ip,port),timeout=.5);sock.close();break
            except OSError:time.sleep(.08)
        c=http.client.HTTPConnection(ip,port,timeout=40)
        c.request('GET','/api/project');r=c.getresponse();assert r.status==200 and json.load(r)['name']==root.name
        assert not (root/'.git').exists() and not (root/'workshop').exists()
        src=Path(env['GOLDDOS_ENGINE'])/'web/content-test/manifest.json'
        assert (root/'manifest.json').read_bytes()==src.read_bytes()
        print('PASS: CLI creates a new ordinary project, LAN IP + explicit port accept ordinary HTTP without credentials.')
        block=b'v'*(1024*1024);size=35*len(block);digest=hashlib.sha256()
        c.putrequest('POST','/api/upload');c.putheader('Content-Type','application/octet-stream');c.putheader('Content-Length',str(size));c.endheaders()
        for _ in range(35):c.send(block);digest.update(block)
        r=c.getresponse();data=json.load(r);assert r.status==200 and data=={'hash':digest.hexdigest(),'size':size},data
        c.close();print('PASS: 35 MiB binary upload streamed to a hash-addressed blob outside the Content Project.')
    finally:proc.terminate();proc.wait(timeout=10)
