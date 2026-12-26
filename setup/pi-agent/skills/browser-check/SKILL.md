---
name: browser-check
description: Open a web page or browser game in a real headless browser, press keys or controller buttons, and get JavaScript errors, missing files, visible text and screenshots. Use after creating or changing any HTML, CSS or browser JavaScript, and to reproduce reported browser bugs.
---

# Browser check

Run `node <this skill directory>/check.mjs <file.html or http URL> [steps...]`. Local files are served over http automatically.

Steps run in order:

- `key:Enter` `key:KeyJ` press a key (KeyboardEvent.code names); `key:KeyD:800` holds it for 800 ms
- `pad:0` press a controller button by standard index (0=A 1=B 2=X 3=Y 9=Start 12-15=D-pad); `pad:9:500` holds it
- `click:400,300` click at a position
- `wait:1000` wait in ms
- `eval:EXPRESSION` print a JavaScript value, to inspect state
- `shot:NAME` save a screenshot; open the printed path with the `read` tool to see it

Example: `node check.mjs index.html shot:title key:Enter wait:500 shot:after "eval:document.title"`

Exit code 1 means there were errors or missing files. Fix those first. A clean exit only means no errors: check the screenshots and state too.
