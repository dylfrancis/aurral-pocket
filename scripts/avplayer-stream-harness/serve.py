"""
Serves an audio file the way Aurral streams a conversion: chunked, with no
Content-Length and no byte ranges, and prints each request it gets.

    python3 serve.py 18731 tone.aac [fast|slow]

"fast" sends the whole file in a few seconds, "slow" at about twice the speed
it plays. See play.swift for the other half.
"""
import http.server, sys, time
DATA = open(sys.argv[2], 'rb').read()
MODE = sys.argv[3] if len(sys.argv) > 3 else 'fast'
STARTED_AT = time.time()
class StreamHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def do_GET(self):
        rng = self.headers.get('Range')
        print(f"[{time.time()-STARTED_AT:6.1f}s] GET {self.path} Range={rng} UA={self.headers.get('User-Agent','')[:30]}", flush=True)
        self.send_response(200)
        self.send_header('Content-Type', 'audio/aac')
        self.send_header('Transfer-Encoding', 'chunked')
        self.send_header('Accept-Ranges', 'none')
        self.end_headers()
        sent = 0
        try:
            step = 65536 if MODE == 'fast' else 6000
            delay = 0.03 if MODE == 'fast' else 0.125
            while sent < len(DATA):
                chunk = DATA[sent:sent+step]
                self.wfile.write(b"%x\r\n" % len(chunk) + chunk + b"\r\n"); self.wfile.flush()
                sent += len(chunk); time.sleep(delay)
            self.wfile.write(b"0\r\n\r\n"); self.wfile.flush()
            print(f"[{time.time()-STARTED_AT:6.1f}s]   done, sent {sent}", flush=True)
        except Exception as e:
            print(f"[{time.time()-STARTED_AT:6.1f}s]   client closed after {sent} bytes ({type(e).__name__})", flush=True)
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), StreamHandler).serve_forever()
