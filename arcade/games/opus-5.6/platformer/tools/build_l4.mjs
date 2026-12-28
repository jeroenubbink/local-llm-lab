import { Grid } from "./author.mjs";
const comment = `
   LEVEL 4: THE LONG STAIR (the lighthouse, night, storm). Vertical: read this map from the bottom up. Mechanic: bells swap brass (B) and blue (U)

   Beat chart (rows)
     171-180  S  one bell at the foot of the stairs, blue steps in outline above it: ring, and they are real. Postbox 1
     157-170  S  brass steps, a bell on a safe ledge, blue steps
     143-156  S  outside, right: the first lightning rod, alone, on a wide balcony (light column + crackle 1 s ahead); behind it an updraft. Letter 1 in it. Postbox 2
     129-142  T  swap in mid-air: jump from brass, swat the bell, land on blue. The floor is 2 tiles below: a miss costs three seconds
     114-128  T  machine room: a wind-up Nipper, thorns, gear lifts. Postbox 3
     103-113  B  the keeper's room: stove, tea, rain on the window. Letter 2: ring the dinner bell and look up. Postbox 4
      92-113  T  outside, left: updraft, rods, a Gustling
      76- 91  W  swap over thorns (the same two moves as before, now they count), lift. Postboxes 5 and 6
      44- 75  C  the storm climb, outside, right: one wide updraft between two rods that take turns; ledges to rest on. Letter 3 on the far ledge
      28- 43  B  the last stairs: quiet. Tea, a painting of a small storm. Postbox 7
       5- 27     the lamp room: Bront`;
const W = 60, H = 190, g = new Grid(W, H);
const slab = (r, sx0, sx1, ox0, ox1) => { g.rect(sx0, r, sx1 - sx0 + 1, 2, "%"); if (ox1 >= ox0) g.row(ox0, ox1, r); };
const door = (side, r) => g.clear(side === "L" ? 12 : 46, r - 3, 2, 4); // opening of 4 high, standing on row r + 1
g.rect(0, 180, W, 10, "#").rect(0, 172, 1, 8).rect(1, 177, 1, 3).rect(52, 178, 8, 2).rect(56, 175, 4, 3).rect(59, 170, 1, 5);
g.rect(12, 28, 2, 152, "%").rect(46, 28, 2, 152, "%");
// --- foot ------------------------------------------------------------------------------------------------------------------
door("L", 179); g.set(4, 179, "S").prop("lamp", 9, 179).prop("boat", 2, 179).prop("banner", 11, 173).set(16, 179, "C").sign(19, 179, "{key:swat}", "bell").set(22, 178, "!");
g.row(25, 27, 178, "U").row(31, 33, 176, "U").row(36, 38, 174, "U").prop("barrels", 42, 179).prop("crates", 45, 179).line(25, 177, 27, 177, 2).line(31, 175, 33, 175, 2).line(36, 173, 38, 173, 2).row(41, 44, 172);
slab(170, 14, 32, 33, 45);
// --- brass, bell, blue --------------------------------------------------------------------------------------------------------
g.prop("window", 20, 165).row(36, 38, 168, "B").row(30, 32, 166, "B").line(36, 167, 38, 167, 2).line(30, 165, 32, 165, 2).row(21, 26, 165).set(22, 163, "!").sign(25, 164, "", "bell");
g.row(28, 30, 162, "U").row(34, 36, 160, "U").line(28, 161, 30, 161, 2).line(34, 159, 36, 159, 2).set(35, 169, "!").row(39, 43, 158).prop("clock", 40, 169).prop("rope", 17, 166).prop("barrels", 16, 169);
slab(156, 14, 37, 38, 45); g.set(41, 155, "C").prop("lamp", 44, 155).line(16, 155, 22, 155, 4).set(15, 155, "+").prop("books", 18, 155);
// --- first lightning ------------------------------------------------------------------------------------------------------------
door("R", 155); g.rect(48, 156, 11, 2, "%").rect(48, 158, 4, 2, "%").sign(49, 155, "", "bolt").ent("rod", 52, 155, { period: 4, offset: 0, h: 11 });
g.reg("wind", 55, 136, 4, 20, { ax: 0, ay: -7 }).line(56.6, 142, 56.6, 153, 4).set(57, 138, "L");
g.rect(48, 142, 5, 2, "%"); door("R", 141); g.prop("lamp", 50, 141).prop("weathervane", 48, 141);
// --- swap in mid-air --------------------------------------------------------------------------------------------------------------
slab(142, 14, 45, 1, 0); g.set(43, 141, "C").set(40, 140, "!").sign(41, 141, "{key:jump}{key:swat}", "bell");
g.row(34, 36, 140, "B").row(27, 29, 140, "U").set(32, 137, "!").row(20, 22, 138, "B").set(25, 135, "!").line(31, 138, 33, 138, 2).row(15, 17, 136).line(15, 135, 17, 135, 2).prop("window", 24, 133).prop("barrels", 23, 141);
g.ent("crumble", 20, 134, { w: 3 }).row(25, 28, 132).line(26, 131, 28, 131, 2).row(19, 22, 130).prop("rope", 38, 131).prop("chandelier", 33, 130);
slab(128, 27, 45, 14, 26);
// --- machine room -------------------------------------------------------------------------------------------------------------------
g.set(18, 127, "C").set(28, 127, "n").prop("clock", 23, 127).row(32, 34, 127, "^").line(31, 124, 35, 124, 3).rect(37, 127, 2, 1, "%").ent("mover", 41, 127, { path: [[41, 127], [41, 118]], speed: 2.4, w: 3 }).line(42, 119, 42, 125, 3);
g.row(35, 38, 119).ent("mover", 25, 118, { path: [[30, 118], [23, 118]], speed: 2.4, w: 3 }).line(25, 116, 31, 116, 3).row(16, 20, 117).prop("window", 30, 122).prop("rope", 21, 120).prop("barrels", 17, 116).set(38, 118, "s");
slab(114, 22, 45, 14, 21);
// --- the keeper's room -----------------------------------------------------------------------------------------------------------------
g.set(19, 113, "C").prop("rug", 27, 113).prop("stove", 25, 113).set(29, 113, "+").ent("npc", 28, 113, { who: "keeper" }).prop("books", 32, 113).prop("telescope", 41, 113).prop("painting", 24, 109).prop("window", 29, 109).prop("window", 38, 110).prop("lamp", 16, 113).prop("clock", 44, 113);
g.set(35, 111, "!").row(37, 39, 111, "U").row(34, 36, 108, "U").rect(39, 107, 7, 1, "%").set(43, 106, "L").prop("books", 45, 106).line(40, 106, 41, 106, 2);
g.rect(14, 102, 32, 2, "%"); door("L", 113);
// --- outside left ---------------------------------------------------------------------------------------------------------------------------
g.rect(1, 114, 11, 2, "%").rect(6, 116, 6, 2, "%").reg("wind", 1, 85, 4, 29, { ax: 0, ay: -7 }).line(2.6, 97, 2.6, 111, 4).sign(10, 113, "", "wind");
g.ent("rod", 7, 113, { period: 4, offset: 1, h: 9 }).row(6, 10, 103).line(7, 102, 9, 102, 2).set(8, 97, "g").rect(5, 90, 7, 2, "%").prop("lamp", 9, 89); door("L", 89);
// --- swap over thorns --------------------------------------------------------------------------------------------------------------------------
slab(90, 14, 45, 1, 0); g.set(16, 89, "C").set(20, 88, "!").row(26, 39, 89, "^").rect(24, 88, 2, 2, "%").rect(40, 87, 6, 3, "%");
g.row(27, 29, 86, "B").set(31, 83, "!").row(33, 35, 86, "U").set(37, 83, "!").line(28, 84, 28, 84, 1).line(34, 84, 34, 84, 1).prop("window", 18, 84).prop("window", 30, 79).prop("chandelier", 24, 78);
g.ent("mover", 42, 86, { path: [[42, 86], [42, 79]], speed: 2.2, w: 3 }).row(36, 39, 78).line(43, 80, 43, 84, 2).row(27, 31, 80).set(28, 79, "+").line(29, 79, 31, 79, 2);
slab(76, 14, 34, 35, 45); g.set(41, 75, "C").prop("lamp", 44, 75).prop("barrels", 30, 75).prop("clock", 25, 75).line(16, 75, 24, 75, 5).set(20, 75, "n");
g.rect(14, 62, 32, 2, "%");
// --- the storm climb -----------------------------------------------------------------------------------------------------------------------------
door("R", 75); g.rect(48, 76, 12, 2, "%").rect(48, 78, 5, 2, "%").sign(48, 75, "", "bolt");
g.reg("wind", 50, 38, 9, 38, { ax: 0, ay: -6 }).ent("rod", 52, 75, { period: 4.4, offset: 0, h: 30 }).ent("rod", 57, 75, { period: 4.4, offset: 2.2, h: 30 }).row(48, 50, 66).row(48, 50, 56).line(54.6, 46, 54.6, 72, 7).row(58, 59, 50).set(59, 49, "L");
g.rect(48, 43, 4, 2, "%"); door("R", 42);
// --- the last stairs --------------------------------------------------------------------------------------------------------------------------------
slab(43, 14, 45, 1, 0); g.rect(14, 45, 32, 17, "%").set(42, 42, "C").set(36, 42, "+").prop("painting", 30, 39).prop("bench", 33, 42).prop("lamp", 39, 42).prop("window", 24, 38).prop("banner", 18, 34).prop("rug", 34, 42);
g.row(25, 28, 41).row(18, 22, 39).row(25, 28, 37).row(18, 22, 35).row(25, 28, 33).row(18, 22, 31).row(14, 16, 29).line(26, 40, 27, 40, 2).line(19, 38, 21, 38, 2).line(26, 36, 27, 36, 2).line(19, 34, 21, 34, 2).line(26, 32, 27, 32, 2);
g.reg("indoor", 14, 28, 32, 152).reg("indoor", 14, 26, 3, 2);
// --- the lamp room ----------------------------------------------------------------------------------------------------------------------------------
g.rect(17, 26, 29, 2, "%").row(14, 16, 26).clear(12, 0, 2, 22).clear(46, 0, 2, 22).rect(12, 22, 2, 6, "%").rect(46, 22, 2, 6, "%").set(15, 25, "C");
g.row(20, 22, 23, "A").row(38, 40, 23, "A").set(30, 19, "!").ent("boss", 30, 25, { arena: { x: 17, y: 10, w: 27, h: 16 } }).prop("lamp", 45, 25);
g.write(4, { id: "tower", name: "The Long Stair", theme: "tower", par: 260, story: { intro: ["l4"], outro: ["end1", "end2", "end3", "end4"] } }, comment);
