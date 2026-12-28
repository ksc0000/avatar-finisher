"""Start the tool on this PC only:  python serve.py  [port]"""
import functools, http.server, pathlib, sys, threading, webbrowser

class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows sometimes maps .js to text/plain, which browsers refuse to run as a module
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".wasm": "application/wasm"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *a): pass

port = next((int(a) for a in sys.argv[1:] if a.isdigit()), 8790)
root = str(pathlib.Path(__file__).resolve().parent)
url = f"http://127.0.0.1:{port}/"
try:
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=root))
except OSError:
    sys.exit(f"ポート {port} は使用中です。別の番号で起動してください: python serve.py {port + 1}")
print(f"{url} を開きます（終了は Ctrl+C）", flush=True)
if "--no-open" not in sys.argv: threading.Timer(0.5, webbrowser.open, [url]).start()
try: server.serve_forever()
except KeyboardInterrupt: pass
