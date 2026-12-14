"""Private desktop sidecar. Its parent's stdin pipe is its lifetime."""
import hmac
import json
import os
import sys
import threading
from urllib.parse import urlsplit

from serve import BridgeError, Handler, Server


class DesktopHandler(Handler):
    def check_origin(self):
        super().check_origin()
        if not hmac.compare_digest(self.headers.get('X-GazeDeck-Session', ''), self.server.desktop_key):
            raise BridgeError('invalid_session', 'Desktop session required', 403)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/soundcraft' or path.startswith('/api/soundcraft/'):
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        self.send_error(405)


def run():
    key = os.environ.pop('GAZEDECK_BRIDGE_KEY')
    with Server(('127.0.0.1', 0), DesktopHandler, soundcraft_port=int(sys.argv[1])) as server:
        server.desktop_key = key

        def watch_parent():
            try:
                sys.stdin.buffer.read()
            finally:
                server.shutdown()

        threading.Thread(target=watch_parent, daemon=True).start()
        print(json.dumps({'port': server.server_port}), flush=True)
        server.serve_forever(poll_interval=0.15)


if __name__ == '__main__':
    run()
