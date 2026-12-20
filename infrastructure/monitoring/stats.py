"""Read only fixed Docker Engine endpoints. No request data is forwarded."""
import http.client
import json
import socket
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer


class Engine(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(4)
        self.sock.connect('/var/run/docker.sock')


def get(path):
    conn = Engine('localhost')
    try:
        conn.request('GET', '/v1.45/' + path)
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(response.status)
        return json.load(response)
    finally:
        conn.close()


def sample(c):
    try:
        stats = get('containers/' + c['Id'] + '/stats?stream=false&one-shot=true')
        cpu = stats['cpu_stats']['cpu_usage']['total_usage'] / 1e9
        mem = stats['memory_stats']['usage']
        label = 'service=' + json.dumps(c['Labels']['com.docker.compose.service'])
        return (f'container_cpu_seconds_total{{{label}}} {cpu}\n'
                f'container_memory_bytes{{{label}}} {mem}\n'
                f'container_version_info{{{label},image={json.dumps(c["Image"])}}} 1\n')
    except (KeyError, RuntimeError, OSError):
        return ''


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != '/metrics':
            return self.send_error(404)
        containers = [c for c in get('containers/json')
                      if c['Labels'].get('com.docker.compose.project') == 'fashionhub']
        with ThreadPoolExecutor(10) as pool:
            data = ''.join(pool.map(sample, containers))
        self.send_response(200)
        self.send_header('Content-Type', 'text/plain; version=0.0.4')
        self.end_headers()
        self.wfile.write(data.encode())


HTTPServer(('0.0.0.0', 9101), Handler).serve_forever()
