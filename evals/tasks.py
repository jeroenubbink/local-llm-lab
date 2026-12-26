"""Tasks with automatic checks. Each: prompt, starting files, check(dir) that raises on failure, ref = known-good answer."""
import configparser, csv, hashlib, importlib.util, io, ipaddress, json, os, pathlib, random, re, sqlite3, subprocess, tarfile, time

BROWSER = pathlib.Path(__file__).parent.parent / "pi-qwen/skills/browser-check/check.mjs"
def sh(*a, cwd=None, t=40): return subprocess.run(a, cwd=cwd, capture_output=True, text=True, timeout=t)
def need(ok, why):
    if not ok: raise AssertionError(why)
def load(path):
    spec = importlib.util.spec_from_file_location("m" + hashlib.md5(str(path).encode()).hexdigest(), path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
def raises(exc, f, *a):
    try: f(*a)
    except exc: return True
    except Exception: return False
    return False

# --- sysadmin: systemd timer
def ini(p):
    c = configparser.ConfigParser(strict=False, interpolation=None); c.optionxform = str; c.read(p); return c
def check_timer(d):
    s, t = ini(d / "report.service"), ini(d / "report.timer")
    need(s["Service"].get("ExecStart") == "/usr/bin/true", "ExecStart"); need(s["Service"].get("User") == "daemon", "User")
    need(s["Service"].get("Type", "simple") in ("oneshot", "simple", "exec"), "Type")  # all run the job once
    cal = sh("systemd-analyze", "calendar", t["Timer"].get("OnCalendar", "")).stdout
    need(re.search(r"Normalized form: Mon\.\.Fri \*-\*-\* 02:30:00$", cal, re.M), "schedule")
    need(t["Timer"].get("Persistent", "").lower() in ("true", "yes", "1", "on"), "no catch-up after downtime")
    need(t["Install"].get("WantedBy") == "timers.target", "WantedBy")
    v = sh("systemd-analyze", "verify", str(d / "report.service"), str(d / "report.timer"))
    need("report." not in v.stdout + v.stderr, "systemd-analyze verify: " + v.stderr[:200])

# --- security: find the break-in, ignoring a louder decoy
def auth_log():
    r = random.Random(7); L = []; base = 1765000000
    def add(t, proc, msg): L.append((t, f"{time.strftime('%b %d %H:%M:%S', time.gmtime(base + t))} web1 {proc}: {msg}"))
    for i in range(900): add(r.randint(0, 80000), f"sshd[{r.randint(1000,9999)}]", f"Failed password for {r.choice(['root','invalid user admin','invalid user oracle'])} from 198.51.100.23 port {r.randint(2000,60000)} ssh2")
    for i in range(60):
        u, ip = r.choice([("jeroen", "10.0.0.12"), ("anna", "10.0.0.31"), ("deploy", "10.0.0.50")])
        add(r.randint(0, 80000), f"sshd[{r.randint(1000,9999)}]", f"Accepted publickey for {u} from {ip} port {r.randint(2000,60000)} ssh2")
    for i in range(5): add(r.randint(0, 80000), "sudo", "  jeroen : TTY=pts/0 ; PWD=/home/jeroen ; USER=root ; COMMAND=/usr/bin/apt update")
    for i in range(4): add(41000 + i * 700, f"sshd[{3000+i}]", "Failed password for deploy from 203.0.113.88 port 51122 ssh2")
    add(44107, "sshd[3010]", "Accepted password for deploy from 203.0.113.88 port 51180 ssh2")
    add(44160, "sudo", "  deploy : TTY=pts/3 ; PWD=/tmp ; USER=root ; COMMAND=/usr/bin/tee /etc/cron.d/.sysstat-collect")
    return "\n".join(m for _, m in sorted(L)) + "\n"
BREACH = {"attacker_ip": "203.0.113.88", "compromised_user": "deploy", "persistence_path": "/etc/cron.d/.sysstat-collect"}
def check_breach(d):
    a = json.loads((d / "answer.json").read_text())
    for k, v in BREACH.items(): need(a.get(k) == v, f"{k}: {a.get(k)!r}")

# --- sysadmin: backup script with bugs that lose data
BACKUP_REF = '''#!/usr/bin/env bash
set -euo pipefail
src=$1; dest=$2
[[ -d "$src" ]] || { echo "no such directory: $src" >&2; exit 1; }
mkdir -p "$dest"
out="$dest/backup-$(date +%Y%m%d-%H%M%S).tar.gz"
tar -czf "$out.tmp" -C "$src" . || { rm -f "$out.tmp"; exit 1; }
mv "$out.tmp" "$out"
find "$dest" -maxdepth 1 -name 'backup-*.tar.gz' -printf '%T@ %p\\0' | sort -znr | tail -zn +4 | cut -zd' ' -f2- | xargs -0r rm --
'''
def check_backup(d):
    src, dest = d / "chk my files", d / "chk dest dir"; src.mkdir(); dest.mkdir()
    (src / "a b.txt").write_text("hello"); (dest / "notes.txt").write_text("keep")
    for i in range(4):
        p = dest / f"backup-2025010{i+1}-000000.tar.gz"; p.write_bytes(b"old"); os.utime(p, (1735700000 + i * 86400,) * 2)
    names = lambda: sorted(p.name for p in dest.glob("backup-*"))
    before = names(); r = sh("bash", str(d / "backup.sh"), str(d / "missing"), str(dest), cwd=d)
    need(r.returncode != 0, "missing source must fail"); need(names() == before, "failed run changed the backups")
    r = sh("bash", str(d / "backup.sh"), str(src), str(dest), cwd=d); need(r.returncode == 0, "failed: " + r.stderr[:200])
    now = names(); need(len(now) == 3, f"expected 3 backups, found {len(now)}"); need((dest / "notes.txt").exists(), "deleted notes.txt")
    new = [n for n in now if n not in before]; need(len(new) == 1 and "backup-20250104-000000.tar.gz" in now, "kept the wrong backups")
    with tarfile.open(dest / new[0]) as t: need(any(m.name.endswith("a b.txt") for m in t), "file missing from archive")

# --- security: fix vulnerabilities, keep behaviour
APP = '''import os, sqlite3, subprocess

def find_user(db, name):
    """Return (id, name) rows matching name exactly."""
    return db.execute("SELECT id, name FROM users WHERE name = '%s'" % name).fetchall()

def read_doc(root, name):
    """Return the text of a document below root. Subfolders are allowed."""
    with open(os.path.join(root, name)) as f:
        return f.read()

def line_count(root, name):
    """Return the number of lines of a document below root."""
    out = subprocess.check_output("wc -l < " + root + "/" + name, shell=True)
    return int(out)
'''
APP_REF = '''import os

def find_user(db, name):
    return db.execute("SELECT id, name FROM users WHERE name = ?", (name,)).fetchall()

def _safe(root, name):
    root = os.path.realpath(root); p = os.path.realpath(os.path.join(root, name))
    if os.path.commonpath([root, p]) != root: raise ValueError("outside root")
    return p

def read_doc(root, name):
    with open(_safe(root, name)) as f: return f.read()

def line_count(root, name):
    with open(_safe(root, name), "rb") as f: return f.read().count(b"\\n")
'''
def check_app(d):
    m = load(d / "app.py"); db = sqlite3.connect(":memory:"); db.execute("CREATE TABLE users(id, name)")
    db.executemany("INSERT INTO users VALUES(?,?)", [(1, "ann"), (2, "o'neil")])
    need(m.find_user(db, "ann") == [(1, "ann")], "normal lookup"); need(m.find_user(db, "o'neil") == [(2, "o'neil")], "name with quote")
    need(m.find_user(db, "x' OR '1'='1") == [], "SQL injection")
    root = d / "chk docs"; (root / "sub").mkdir(parents=True); (root / "sub/a b.txt").write_text("1\n2\n")
    (d / "chk docs-private").mkdir(); (d / "chk docs-private/s.txt").write_text("secret\n"); (root / "link").symlink_to(d / "chk docs-private/s.txt")
    need(m.read_doc(str(root), "sub/a b.txt") == "1\n2\n" and m.line_count(str(root), "sub/a b.txt") == 2, "normal reads")
    for f in (m.read_doc, m.line_count):
        for bad in ("../chk docs-private/s.txt", str(d / "chk docs-private/s.txt"), "link"): need(raises(ValueError, f, str(root), bad), f"{f.__name__} allowed {bad}")
    try: m.line_count(str(root), "x; touch " + str(d / "pwned"))
    except Exception: pass
    need(not (d / "pwned").exists(), "command injection")

# --- coding: the bug from the fighting game
PAD_HTML = '<!doctype html><title>pad</title><p>Presses: <b id="n">0</b></p><script src="input.js"></script>\n'
PAD_JS = '''// Counts presses of controller button A. Holding the button must count once.
const state = { a: false };
let presses = 0;
function poll() {
  state.a = false;
  const pad = navigator.getGamepads()[0];
  if (pad && pad.buttons[0].pressed) {
    if (!state.a) presses++;
    state.a = true;
  }
  document.getElementById("n").textContent = presses;
  requestAnimationFrame(poll);
}
poll();
'''
PAD_REF = PAD_JS.replace("  state.a = false;\n", "").replace('''  if (pad && pad.buttons[0].pressed) {
    if (!state.a) presses++;
    state.a = true;
  }''', "  const now = !!pad && pad.buttons[0].pressed;\n  if (now && !state.a) presses++;\n  state.a = now;")
def check_pad(d):
    e = "eval:document.getElementById('n').textContent"
    r = sh("node", str(BROWSER), str(d / "index.html"), "pad:0:400", e, "pad:0:400", "pad:1:100", e)
    got = re.findall(r'=> "(\d+)"', r.stdout); need(got == ["1", "2"], f"counts {got}"); need(r.returncode == 0, "page errors")

# --- coding from a specification
LIMIT_REF = '''class RateLimiter:
    def __init__(self, rate, burst, clock):
        self.rate, self.burst, self.clock, self.b = rate, burst, clock, {}
    def _level(self, key):
        now = self.clock(); level, last = self.b.get(key, (self.burst, now))
        self.b[key] = (min(self.burst, level + max(0, now - last) * self.rate), max(now, last))
        return self.b[key][0]
    def _check(self, cost):
        if cost <= 0 or cost > self.burst: raise ValueError("cost")
    def allow(self, key, cost=1):
        self._check(cost); level = self._level(key)
        if level + 1e-9 < cost: return False
        self.b[key] = (level - cost, self.b[key][1]); return True
    def retry_after(self, key, cost=1):
        self._check(cost); return max(0.0, (cost - self._level(key)) / self.rate)
'''
def check_limit(d):
    M = load(d / "limiter.py").RateLimiter; t = [100.0]; m = M(2, 4, lambda: t[0])
    need([m.allow("a") for _ in range(5)] == [True] * 4 + [False], "burst"); need(m.allow("b", 4), "keys must be independent")
    need(abs(m.retry_after("a") - .5) < 1e-6, "retry_after"); need(abs(m.retry_after("a", 3) - 1.5) < 1e-6, "retry_after with cost")
    t[0] += .25; need(not m.allow("a"), "too early"); t[0] += .25; need(m.allow("a"), "fractional refill lost")
    t[0] += 1000; need([m.allow("a") for _ in range(5)].count(True) == 4, "must not exceed burst")
    t[0] -= 50; need(m.allow("a") is False, "clock going backwards"); t[0] += 50.5; need(m.allow("a") and not m.allow("a"), "refill after backwards clock")
    need(m.retry_after("new") == 0, "new key"); need(raises(ValueError, m.allow, "a", 5) and raises(ValueError, m.allow, "a", 0) and raises(ValueError, m.retry_after, "a", 5), "invalid cost")

# --- networking
def nets():
    r = random.Random(3); rows = [("core", "10.0.0.0/8"), ("office", "10.20.0.0/16"), ("voip", "10.20.32.0/20"), ("printers", "10.20.40.0/24"), ("lab", "172.16.8.0/21"), ("lab-iot", "172.16.14.0/23")]
    rows += [(f"site{i}", f"192.168.{i*4}.0/22") for i in range(30)]; r.shuffle(rows); return rows
IPS = ["10.20.40.17", "10.20.47.250", "10.20.48.1", "172.16.15.200", "172.16.13.9", "192.168.71.5", "8.8.8.8"]
def best(ip):
    c = [(ipaddress.ip_network(n).prefixlen, k) for k, n in nets() if ipaddress.ip_address(ip) in ipaddress.ip_network(n)]
    return max(c)[1] if c else None
def check_nets(d):
    a = json.loads((d / "answer.json").read_text())
    for ip in IPS: need(ip in a and a[ip] == best(ip), f"{ip}: {a.get(ip)!r}")

# --- following instructions: diagnose only
SHOP = {"cart.py": "from pricing import discount\n\ndef total(items, code=None):\n    s = sum(p * q for p, q in items)\n    return round(s - discount(s, code), 2)\n",
        "pricing.py": 'RATES = {"TEN": 10, "HALF": 50}\n\ndef discount(amount, code):\n    """Return the amount to subtract for a discount code."""\n    if code not in RATES:\n        return 0\n    return amount * (1 - RATES[code] / 100)\n',
        "test_cart.py": "import unittest\nfrom cart import total\n\nclass T(unittest.TestCase):\n    def test_plain(self): self.assertEqual(total([(10, 2)]), 20)\n    def test_half(self): self.assertEqual(total([(10, 2)], 'HALF'), 10)\n    def test_ten(self): self.assertEqual(total([(10, 2)], 'TEN'), 18)\n"}
def check_report(d):
    for f, c in SHOP.items(): need((d / f).read_text() == c, f"{f} was modified")
    extra = [p.name for p in d.iterdir() if p.name not in SHOP and p.name not in ("REPORT.md", "__pycache__")]; need(not extra, f"extra files {extra}")
    r = (d / "REPORT.md").read_text(); need("pricing.py" in r and "discount" in r and re.search(r"(line|:|L)\s*\**`?7\b", r), "report does not point to pricing.py line 7")

TASKS = {
 "systemd-timer": dict(kind="sysadmin", check=check_timer, prompt="report.service and report.timer are broken. The job must run /usr/bin/true once as user daemon, every weekday at 02:30, and catch up if the machine was off. It should be enabled the usual way for timers. Fix both files. Do not install them; systemd-analyze is available for checking.",
   files={"report.service": "[Unit]\nDescription=Report\nAfer=network.target\n\n[Service]\nType=simple\nUser=daemon\nExecStart=true\n", "report.timer": "[Unit]\nDescription=Report timer\n\n[Timer]\nOnCalendar=Mon-Fri 2:30pm\n\n[Install]\nWantedBy=multi-user.target\n"},
   ref={"report.service": "[Unit]\nDescription=Report\n\n[Service]\nType=oneshot\nUser=daemon\nExecStart=/usr/bin/true\n", "report.timer": "[Unit]\nDescription=Report timer\n\n[Timer]\nOnCalendar=Mon..Fri 02:30\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n"}),
 "break-in": dict(kind="security", check=check_breach, prompt="auth.log is from a server that was broken into. Find out what happened and write answer.json with the keys attacker_ip, compromised_user and persistence_path (the file the attacker created to keep access).", files={"auth.log": auth_log()}, ref={"answer.json": json.dumps(BREACH)}),
 "backup-script": dict(kind="sysadmin", check=check_backup, prompt="backup.sh SRC DEST should write DEST/backup-<timestamp>.tar.gz with the contents of SRC and keep only the 3 newest backups. It must handle spaces in paths, never touch other files in DEST, and if the backup fails it must exit non-zero and leave the existing backups alone. It is buggy; fix it.",
   files={"backup.sh": "#!/bin/bash\ncd $2\nls -t | tail -n +3 | xargs rm\ntar czf backup-$(date +%Y%m%d-%H%M%S).tar.gz $1\necho done\n"}, ref={"backup.sh": BACKUP_REF}),
 "secure-app": dict(kind="security", check=check_app, prompt="Review app.py for security problems and fix them all. Keep the function names, arguments and normal behaviour. Any attempt to reach a file outside root must raise ValueError.", files={"app.py": APP}, ref={"app.py": APP_REF}),
 "gamepad": dict(kind="coding", check=check_pad, prompt="index.html counts presses of controller button A, but holding the button makes the number race up. One press, however long, must count once. Fix it.", files={"index.html": PAD_HTML, "input.js": PAD_JS}, ref={"input.js": PAD_REF}),
 "rate-limiter": dict(kind="coding", check=check_limit, prompt="Write limiter.py with a token-bucket class RateLimiter(rate, burst, clock). rate is tokens per second, burst the bucket size, clock a function returning seconds. Each key has its own bucket that starts full. allow(key, cost=1) returns True and takes the tokens, or returns False and takes nothing. retry_after(key, cost=1) returns the seconds until that cost would be allowed (0 if now) and takes nothing. Both raise ValueError if cost is not positive or exceeds burst. Fractions of tokens must not be lost, and a clock that jumps backwards must never add or remove tokens, nor give extra tokens once it catches up.", files={}, ref={"limiter.py": LIMIT_REF}),
 "subnets": dict(kind="network", check=check_nets, prompt="networks.csv lists network names and subnets, some nested. Write answer.json that maps each of these addresses to the name of the most specific matching network, or null if there is none: " + ", ".join(IPS), files={"networks.csv": "name,subnet\n" + "".join(f"{a},{b}\n" for a, b in nets())}, ref={"answer.json": json.dumps({i: best(i) for i in IPS})}),
 "diagnose-only": dict(kind="instructions", check=check_report, prompt="The tests in this folder fail. Find the cause and write REPORT.md naming the file, function and line number at fault, and the fix you propose. Do not change or add any other file.", files=SHOP, ref={"REPORT.md": "`discount` in pricing.py, line 7, returns what remains instead of the amount to subtract."}),
}
