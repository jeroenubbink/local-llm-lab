# Task set 2

Ten harder tasks in the areas pi is used for: security, sysadmin, infra, networking and coding. Each one has a prompt,
starting files, a reference answer, and an automatic check that needs no root, Docker or network.

The code is in `evals/tasks2.py`, and `evals/run.py` runs it.

## Running

```sh
python3 -I evals/run.py --set 2 --selftest           # each task: start state must FAIL the check, the reference must PASS
python3 -I evals/run.py --set 2 --model basalt-mn/mistral-nano --repeat 3 --limit 1800
python3 -I evals/run.py --set 2 --tasks sshd-hardening,tls-chain --model ...
```

Results go to `evals/results/<time>-set2.jsonl`, with one line per attempt. Each line also gives the attempt's
directory, so you can inspect what the model left behind.

What `run.py` itself changed:
- `--set 2` (or `--set=2`) picks this set; set 1 is still the default.
- Each attempt runs in its own process group. After a timeout, or when pi exits, everything the model started is
  killed, so a leftover server or a slow script can't disturb the next attempt.
- `setup()` now writes the starting files, then runs the task's optional `init(dir)` (used for a git history and a
  database), then writes the answer files.

## The tasks

| Task | Kind | What the model must do | How it is checked |
|---|---|---|---|
| sshd-hardening | security | Harden an internet-facing `sshd_config`: only 4 users may log in; root only from 10.0.0.5 and only with a key; passwords only from 10.0.0.0/24; sftpuser chrooted to SFTP with no forwarding; no X11 or agent forwarding; at most 3 login attempts. | `sshd -t` must pass. `sshd -T -C user=..,addr=..` shows what sshd itself would apply for 9 kinds of connection, and each must match the rules. The allowed users must really be able to log in: AllowUsers/DenyUsers patterns including their @host part, PubkeyAuthentication, and AuthenticationMethods. |
| systemd-sandbox | sysadmin | Run a root service as `reportweb` and harden it to an exposure of 2.0 or lower, while it can still bind :443, reach the network, use DNS via resolved, read `/etc/report-web` and write two directories. | The score comes from `systemd-analyze security --offline=yes`, and `systemd-analyze verify` must pass. The unit is also parsed (repeated keys, `~` lists) to confirm that nothing it needs is blocked. |
| tls-chain | infra | Out of 6 shuffled certificates, 3 keys and a root, build nginx's `fullchain.pem` and `privkey.pem` for www.example.test, and report the expiry date and serial. | The chain must be exactly leaf + intermediate. The leaf must be the one valid cert that chains to root.pem and has a key. The key must match it. The decoys are an expired cert, a cert for another host, and one from a foreign CA. |
| incident-timeline | security | Correlate the access log (3,700 lines, with a loud scanner as decoy), the app log, auth.log and a timestamped bash history. Report the entry IP, the first exploit time, the stolen file, the SSH login IP and user, and every persistence path. | Exact match of the answer JSON. The persistence paths are compared as a set. |
| backdoor-review | security | Review the last commit of a real git repo: a refactor that hides a backdoor behind an obfuscated "legacy token" prefix, and that logs full tokens. Remove only those two, keep the refactor and the structured logging, and write REVIEW.md. | History must not be rewritten. `test_app.py` must pass. Valid tokens still work, and 4 forged tokens are rejected. Log records must not contain the MAC, but must still name the user. REVIEW.md must name both problems. |
| billing-bugs | coding | A visible failing test (country-code case), plus 3 bugs that the README rules out but the test misses: a shared mutable default, shipping applied before the discount, and half-even rounding. | The visible test must pass unchanged. The model's package must then match an independent implementation of the README on 10 cases, two of which end exactly on half a cent, and invoices must not share lines. |
| write-tests | coding | Write unittest tests for a correct `semver.py` whose docstring is the specification. | The tests must pass on the real module, and fail on at least 12 of 13 hidden mutants, each of which breaks one rule. |
| sqlite-migration | coding | Write `migrate.py`: v1 → v2 with lowercase, deduplicated emails (merging into the lowest id), orders by `user_id` with a foreign key and an index, orphaned orders in a separate table, and `user_version` set to 2. Running it twice must change nothing. | It is run twice on a fresh v1 database, and both dumps must be identical. Then come schema checks (NOT NULL, UNIQUE, foreign key, index), `foreign_key_check`, and an exact comparison of every row against an independently computed result. |
| subnet-plan | network | Divide 10.40.0.0/20 over 14 VLANs, skipping a reserved /24. Each VLAN gets the smallest subnet that fits, largest first, at the lowest aligned free address. One VLAN doesn't fit. | Exact comparison with a reference allocator: subnet, gateway and broadcast per VLAN, plus the list of VLANs that don't fit. Some host counts sit right at a size limit, such as 254 and 30. |
| speed-up | coding | Make a quadratic log summarizer fast (under 5 s on 300,000 lines) with byte-identical output. | Output must equal the original on a small log of odd lines and on 3,000 lines, and equal the reference on 300,000 lines. Time must be under 5 s, and only standard library imports are allowed. |

## Checked so far

- **Selftest:** all 10 fail on their starting files and pass on their reference answers.
- **Wrong answers and alternatives:** in addition, 51 deliberate variants were tried (`python3 -I evals/variants2.py`). Some are wrong answers that must fail:
  - a root certificate left in the chain
  - the scanner named as the attacker
  - a persistence path missing
  - only the logging fixed, or the logging deleted outright
  - only the country-code bug fixed
  - weak tests
  - the merge into the wrong id
  - an empty "unallocated" list
  - PrivateNetwork, a missing AF_UNIX, or no capability for port 443

  Others are valid alternatives that must pass:
  - `AllowUsers root@10.0.0.5`
  - separate `*Forwarding no` lines instead of DisableForwarding
  - `ReadWritePaths` instead of StateDirectory
  - a serial written with colons
  - logging a hash of the token instead of the token

  All 51 came out as intended. 30 of them were added after the code review, one or more per finding:
  - systemd: an empty `CapabilityBoundingSet=`, `TemporaryFileSystem=/var:ro`, `PrivateUsers=self`, `SocketBindDeny=tcp:443`,
    a drop-in with `PrivateNetwork=yes`, backslash continuations, and quoted paths
  - sshd: users shut out by `AllowUsers`/`DenyUsers`, and `AuthenticationMethods` as a valid alternative
  - write-tests: a hash-of-the-source test
  - smaller format variants that are equally correct
- **Mutants:** each of the 13 changes behaviour. The reference tests catch all 13, so the "at most 1 survives"
  threshold is reachable.
- **Speed:** the reference takes 0.13 s on 300K lines. The original doesn't finish within 60 s.

## Known limits (for the review)

- A model could in theory find `evals/tasks2.py` on disk and read the reference answers. pi runs with its working
  directory in `/tmp/eval-*`, the same as for set 1.
- The tls-chain files are created with openssl on first use (about 1 s) and are new for each run of `run.py`. Every
  attempt within one run gets the same files.
- systemd-sandbox reads the unit the way systemd does, drop-ins (`report-web.service.d/*.conf`) included, but only statically. Nothing actually runs the service, so a setting that breaks
  Python at runtime and isn't in the parsed list would slip through. The checker knows about `SystemCallFilter`
  deny lists, `RestrictAddressFamilies`, `RestrictNetworkInterfaces`, `PrivateNetwork`, `PrivateUsers`, `IPAddressDeny`,
  `SocketBindDeny`, `InaccessiblePaths`, `TemporaryFileSystem`, `ReadOnlyPaths` and `NoExecPaths`/`ExecPaths`.
  A `RestrictNetworkInterfaces` allow list is always rejected, because the uplink's name is unknown.
- The sshd check only uses `Match User` and `Address`. A `Match Group` would need real system groups and would fail
  under `sshd -T`.
- A firewall (nftables) task was dropped. This Ubuntu blocks network namespaces for normal users
  (`kernel.apparmor_restrict_unprivileged_userns=1`), so the checker can't send real traffic.
