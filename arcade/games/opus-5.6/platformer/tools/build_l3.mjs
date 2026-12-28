import { Grid } from "./author.mjs";
const comment = `
   LEVEL 3: THE DROWNED ARCADE (a sunken shopping arcade, teal light, lamps still burning). Mechanic: swimming

   Beat chart (air lasts 22 s = about 110 tiles of swimming; there is never more than ~35 tiles between two places to breathe)
     x   0- 42  S  a pool of 4 deep with stairs on both sides: swim, dip, climb out. Nothing hurts here. Postbox 1 on the quay behind it
     x  43- 78  S  the basin: open sky above all of it, so the surface is always the way out. Button trails lead down; bell-jellies bounce you (T). Letter 1 in a lit alcove under the quay
     x  79-124  T  the arcade hall, two floors joined by holes: LOWER floor = eels in their holes (first one alone, in view for long), UPPER gallery = Pufferlamps. Air bells on both. Pick a way
     x 125-140  B  the clockmaker's shop: a dry air pocket with a stove, tea, postbox 3
     x 141-184  W  the lower arcade: a current that pulls you down the stairwell, then one that pushes back: rest behind the counters. Letter 2: a shop door in the stairwell's left wall, a lamp behind it
     x 185-232  W  the winter garden: four currents turn round a bandstand like a carousel; ride it up and over, get off at the lamp on the right (miss it and you go round again). Tea inside. Postbox 5
     x 233-248  C  the great light shaft: an upward current between two eels; letter 3 in a niche across the stream (a well-timed stroke). Then a jelly bounce out into the evening air
     x 241-270  B  the far quay. Exit`;
const W = 274, H = 50, g = new Grid(W, H), w = (x0, x1, y0, y1) => g.rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1, "~");
const shop = (x, y, ww, hh) => g.rect(x, y, ww, hh, "%");
g.rect(0, 11, W, H - 11, "#").rect(0, 0, 3, 12, "%");
// --- quay and first pool ----------------------------------------------------------------------------------------------------
g.set(6, 10, "S").prop("shop_sign", 3, 7).prop("lamp", 9, 10).prop("bench", 4, 10).sign(12, 10, "{key:move}", "swim");
g.clear(14, 11, 21, 1); w(14, 34, 12, 12); w(16, 32, 13, 13); w(18, 30, 14, 14); w(19, 29, 15, 16);
g.arc(15, 11, 33, 11, -4, 9).prop("arrow_light", 24, 9).prop("bench", 24, 16).prop("seaweed", 21, 16).prop("seaweed", 28, 16);
g.set(38, 10, "C").sign(41, 10, "{key:jump}", "swim").prop("lamp", 36, 10).prop("shop_sign", 40, 8);
// --- the basin ----------------------------------------------------------------------------------------------------------------
g.clear(43, 11, 36, 1); w(43, 78, 12, 33); w(47, 74, 34, 35);
shop(43, 12, 2, 6); shop(43, 24, 3, 3); // under the quay
w(38, 42, 27, 30); g.set(39, 30, "L").prop("lamp", 41, 30).prop("books", 38, 30).line(43, 30, 46, 30, 2); // letter 1 alcove
shop(51, 21, 3, 15); shop(50, 20, 5, 1); shop(62, 12, 3, 11); shop(61, 23, 5, 1).rect(61, 11, 5, 1, "%"); shop(70, 27, 3, 9); shop(69, 26, 5, 1); // drowned columns with capitals
g.set(47, 19, "j").set(57, 27, "j").set(67, 19, "j").arc(46, 15, 58, 15, -9, 8).line(58, 31, 66, 29, 4).line(75, 22, 77, 28, 3).prop("statue", 52, 19).prop("seaweed", 49, 35).prop("seaweed", 59, 35).prop("coral", 65, 35).prop("seaweed", 68, 35).prop("arrow_light", 76, 23).prop("coral", 56, 35);
g.row(66, 70, 7).row(73, 76, 5).line(66, 6, 70, 6, 3).set(75, 4, "+").set(68, 11, "j").prop("crates", 73, 4); // from the surface: jelly bounce to a balcony
// --- the arcade hall: two floors ------------------------------------------------------------------------------------------------
w(79, 124, 25, 35); w(82, 124, 16, 22); w(93, 97, 23, 24); w(110, 114, 23, 24); // lower, upper, holes in the slab
shop(82, 23, 11, 2); shop(98, 23, 12, 2); shop(115, 23, 6, 2); w(121, 124, 23, 24);
g.set(97, 31, "C").ent("airbell", 90, 27, {}).sign(86, 35, "", "air").prop("lamp", 88, 35).prop("arrow_light", 95, 26).reg("current", 77, 26, 6, 6, { ax: 3, ay: 0 });
shop(79, 33, 2, 3); shop(79, 0, 4, 12); shop(78, 3, 6, 1); // facade: the only way in is under water
for (let x = 83; x < 228; x++) { const k = (x - 83) % 14, hgt = 2 + (k < 7 ? k : 13 - k); g.rect(x, 11 - Math.min(6, hgt), 1, Math.min(6, hgt), "%"); } // glass roof skyline, out of reach
g.prop("banner", 82, 8);
shop(91, 32, 8, 4); g.prop("shop_sign", 93, 31); // counter
shop(103, 25, 2, 5); g.prop("window", 100, 33).line(100, 33, 106, 33, 3); // hanging wall: pass below it
shop(112, 31, 4, 5); g.ent("eel", 111, 33, { dir: "left", len: 6, period: 4 }).prop("banner", 107, 26).ent("airbell", 109, 27, {}).line(113, 28, 118, 28, 3);
shop(119, 25, 2, 6); g.ent("eel", 120, 34, { dir: "left", len: 4, period: 4.5 }); g.rect(121, 32, 4, 4, "%"); w(121, 124, 25, 31);
// upper gallery
g.set(89, 19, "u").line(84, 21, 92, 21, 4).prop("window", 86, 18).ent("airbell", 100, 18, {}).set(106, 20, "u").line(102, 21, 110, 21, 4).prop("chandelier", 96, 16).prop("chandelier", 112, 16).prop("window", 104, 18).prop("bench", 101, 22).prop("coral", 90, 22).prop("seaweed", 118, 22);
g.rect(98, 16, 1, 3, "%").set(116, 18, "u");
// --- the clockmaker's shop (air) ---------------------------------------------------------------------------------------------------
g.clear(121, 14, 26, 7); w(121, 126, 21, 24); shop(127, 20, 14, 30); shop(121, 13, 26, 1); w(141, 146, 21, 43); w(125, 126, 25, 28); shop(125, 29, 2, 7);
g.row(121, 122, 19).set(130, 19, "C").set(136, 19, "+").prop("clock", 128, 19).prop("stove", 133, 19).prop("rug", 134, 19).prop("books", 138, 19).prop("chandelier", 131, 14).ent("npc", 135, 19, { who: "clockmaker" }).reg("indoor", 121, 14, 26, 7).line(123, 27, 123, 22, 3);
// --- stairwell down and the lower arcade ---------------------------------------------------------------------------------------------
g.reg("current", 141, 23, 6, 15, { ax: 0, ay: 3.5 }).line(143, 24, 143, 38, 5).prop("arrow_light", 144, 22);
w(131, 140, 33, 36); g.set(133, 36, "L").prop("lamp", 136, 36).prop("clock", 132, 36).prop("books", 134, 36).line(137, 35, 140, 35, 2); // letter 2
w(141, 184, 36, 44); w(150, 156, 45, 45); g.rect(147, 35, 38, 1, "%");
g.set(143, 44, "C").ent("airbell", 150, 38, {}).prop("lamp", 146, 44).sign(148, 44, "", "air");
shop(155, 41, 3, 5); shop(154, 40, 5, 1); g.reg("current", 157, 36, 22, 5, { ax: -3.2, ay: 0 }).set(163, 43, "u").line(159, 44, 166, 44, 4); // above: against the stream; below: Pufferlamps
shop(168, 41, 3, 4); shop(167, 40, 5, 1); g.ent("airbell", 172, 43, {}).ent("eel", 177, 43, { dir: "left", len: 5, period: 4.2 }); shop(178, 41, 2, 4);
g.line(160, 38, 176, 38, 5).prop("shop_sign", 156, 39).prop("statue", 169, 39).prop("coral", 160, 44).prop("seaweed", 165, 44).prop("seaweed", 175, 44).prop("window", 162, 38).prop("window", 174, 38);
// --- the winter garden: a carousel of currents round a drowned bandstand ---------------------------------------------------------------
w(180, 184, 36, 40); w(185, 226, 24, 44); shop(200, 31, 12, 7); w(202, 209, 33, 35); w(205, 206, 36, 37); // hollow middle, open below
g.rect(185, 24, 3, 2).rect(224, 24, 3, 2).rect(185, 43, 4, 2).rect(223, 43, 4, 2).rect(188, 24, 2, 1).rect(222, 24, 2, 1);
g.reg("current", 190, 25, 30, 6, { ax: 3.6, ay: 0 }).reg("current", 213, 27, 13, 15, { ax: 0, ay: 3.2 }).reg("current", 190, 38, 30, 6, { ax: -3.6, ay: 0 }).reg("current", 186, 27, 13, 15, { ax: 0, ay: -3.2 });
g.ent("airbell", 204, 34, {}).ent("airbell", 220, 27, {}).set(203, 27, "u").set(208, 42, "u").arc(190, 34, 220, 34, 7, 8).line(207, 34, 208, 34, 2).set(208, 35, "+");
g.prop("statue", 205, 30).prop("bench", 202, 35).prop("coral", 195, 44).prop("seaweed", 200, 44).prop("seaweed", 213, 44).prop("coral", 218, 44).prop("lamp", 201, 30).prop("lamp", 210, 30);
w(227, 232, 32, 35); g.set(229, 35, "C").prop("lamp", 231, 35).prop("lamp", 225, 42).line(222, 33, 227, 34, 4); g.ox = 48;
// --- the light shaft ------------------------------------------------------------------------------------------------------------------
w(185, 192, 12, 37); g.clear(185, 11, 8, 1).reg("current", 185, 14, 5, 22, { ax: 0, ay: -4 });
g.ent("airbell", 191, 35, {}).ent("eel", 185, 25, { dir: "right", len: 6, period: 4.4 }).ent("eel", 192, 20, { dir: "left", len: 6, period: 4.4, offset: 2.2 }).line(187, 34, 187, 15, 6);
w(193, 199, 27, 30); g.set(198, 30, "L").set(196, 28, "u").prop("lamp", 199, 30).prop("coral", 194, 30).ent("airbell", 191, 18, {}); // letter 3 across the stream
g.set(191, 11, "j").row(184, 187, 9).line(191, 6, 191, 9, 2);
// --- far quay ---------------------------------------------------------------------------------------------------------------------------
g.rect(195, 7, W - 195 - 48, 6, "#").rect(193, 9, 2, 4, "#").rect(178, 5, 7, 7, "%");
g.line(197, 6, 206, 6, 4).prop("lamp", 199, 6).prop("bench", 203, 6).prop("shop_sign", 208, 4).set(214, 6, "E").prop("boat", 218, 6).rect(223, 0, 3, 8, "%");
g.ox = 0; g.reg("dark", 131, 33, 54, 12);
g.write(3, { id: "arcade", name: "The Drowned Arcade", theme: "arcade", par: 190, story: { intro: [], outro: ["l4"] } }, comment);
