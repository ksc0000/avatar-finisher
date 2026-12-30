"""Start the tool on this PC only:  python serve.py  [port]"""
import functools, http.server, json, pathlib, sys, threading, webbrowser

class Live:
    """what the page with the microphone hands to the transparent page; kept in memory only"""
    def __init__(self): self.on, self.model, self.setup, self.now, self.n, self.viewers = threading.Condition(), None, None, None, {"model": 0, "setup": 0, "now": 0}, 0
    def put(self, what, data):
        with self.on:
            setattr(self, what, data); self.n[what] += 1
            if what == "model": self.setup = None  # belongs to the character before
            self.on.notify_all()
live, MOST = Live(), {"model": 300 << 20, "setup": 1 << 20, "now": 1000}

class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"; disable_nagle_algorithm = True  # small messages leave at once
    # Windows sometimes maps .js to text/plain, which browsers refuse to run as a module
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *a): pass
    def here(self): return self.headers.get("Host", "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost")
    def answer(self, code, body=b"", kind="application/json"):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)

    def do_POST(self):
        what, size = self.path.removeprefix("/live/"), self.headers.get("Content-Length", "")
        # the extra header cannot be sent by other websites without this server agreeing
        if not self.here() or self.headers.get("X-Live") != "1" or what not in MOST or not size.isdigit() or int(size) > MOST[what]:
            self.close_connection = True; return self.answer(403)
        data = self.rfile.read(int(size))
        if what != "model":
            try: json.loads(data)
            except ValueError: return self.answer(400)
        live.put(what, data); self.answer(204)

    def do_GET(self):
        path = self.path.split("?")[0]
        if not path.startswith("/live/"): return super().do_GET()
        if not self.here(): return self.answer(403)
        if path in ("/live/stream", "/live/watch"): return self.stream(path.endswith("stream"))
        data = {"/live/model": live.model, "/live/setup": live.setup}.get(path)
        self.answer(404) if data is None else self.answer(200, data, "application/octet-stream" if path.endswith("model") else "application/json")

    def stream(self, viewer):
        self.close_connection = True; self.send_response(200); self.send_header("Content-Type", "text/event-stream"); self.send_header("Connection", "close"); self.end_headers()
        def state():
            if not viewer: return json.dumps({"viewers": live.viewers, "fresh": live.model is None})
            return '{"model":%d,"setup":%d,"n":%d,"now":%s}' % (live.n["model"] if live.model else 0, live.n["setup"] if live.setup else 0, live.n["now"], (live.now or b"null").decode())
        def count(d):
            if viewer:
                with live.on: live.viewers += d; live.on.notify_all()
        count(1); seen = None
        try:
            while True:
                with live.on:
                    if state() == seen: live.on.wait(1)
                    new = state()
                self.wfile.write(b": still here\n\n" if new == seen else f"data: {new}\n\n".encode()); seen = new
        except OSError: pass  # the page was closed
        finally: count(-1)

class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, *a):
        if not isinstance(sys.exc_info()[1], OSError): super().handle_error(*a)

port = next((int(a) for a in sys.argv[1:] if a.isdigit()), 8790)
root = str(pathlib.Path(__file__).resolve().parent)
url = f"http://127.0.0.1:{port}/"
try:
    server = Server(("127.0.0.1", port), functools.partial(Handler, directory=root))
except OSError:
    sys.exit(f"ポート {port} は使用中です。別の番号で起動してください: python serve.py {port + 1}")
print(f"{url} を開きます（終了は Ctrl+C）", flush=True)
if "--no-open" not in sys.argv: threading.Timer(0.5, webbrowser.open, [url]).start()
try: server.serve_forever()
except KeyboardInterrupt: pass
