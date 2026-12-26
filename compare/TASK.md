This folder holds a browser fighting game (start with README.md). Do the two parts below, test your work in the browser, and update README.md and the in-game controls screen where they change.

PART 1 - fix these bugs I ran into:
1. When I pause a fight, the round clock keeps running.
2. Tapping the same direction twice slowly (about a second apart) makes my fighter dash. Only a quick double tap should dash: the second tap within 14 frames of the first.
3. Double-tapping the D-pad or the stick on my controller never dashes. It should work just like the keyboard.

PART 2 - add a throw, because blocking has no real counter now:
- Input: punch and kick together (J+K, or X+B on the controller). People never hit two buttons on exactly the same frame, so it must also work when one lands up to 3 frames after the other, in either order.
- It grabs a standing or crouching opponent whose x is at most 80 pixels from the thrower's, and it goes straight through blocking.
- Damage is 15 times the thrower's power stat. The opponent is thrown away: they end up at least 120 pixels from the thrower and cannot act for at least 25 frames.
- It cannot grab an opponent who is in the air.
- A throw that misses does nothing and leaves the thrower unable to act for at least 20 frames in total.
- Give it its own animation pose and sound or effect, so it is easy to recognise.
- The CPU should also throw sometimes, mostly when the player keeps blocking, but normal attacks must stay more common.

Punch alone, kick alone, combos, blocking and everything else must keep working as they do now. Keep the existing names that other code relies on: NF.game.G with p1 and p2, and each fighter's x, y, hp, onGround and canAct().
