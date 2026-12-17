import json, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
got = []
class H(BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get('Content-Length', 0))
        raw = self.rfile.read(n)
        try:
            parsed = json.loads(raw.decode('utf-8'))
            ok = True
        except Exception as e:
            parsed, ok = f"UNPARSEABLE: {e}", False
        got.append((self.path, parsed, ok))
        print(json.dumps({"path": self.path, "ok": ok, "body": parsed},
                         ensure_ascii=False), flush=True)
        self.send_response(200); self.send_header('Content-Length','2')
        self.end_headers(); self.wfile.write(b'{}')
    def log_message(self, *a): pass
HTTPServer(('127.0.0.1', 8099), H).serve_forever()
