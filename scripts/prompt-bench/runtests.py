# Runs each program in its own process (4 at a time, 6 s each): reads [{id, code}] on stdin, prints {id: pass}.
import sys, json, subprocess, concurrent.futures as f
def run(j):
    try: return j["id"], subprocess.run([sys.executable, "-I", "-c", j["code"]], capture_output=True, timeout=6).returncode == 0
    except subprocess.TimeoutExpired: return j["id"], False
with f.ThreadPoolExecutor(4) as ex: print(json.dumps(dict(ex.map(run, json.load(sys.stdin)))))
