import { Grid } from "./author.mjs";
const comment = `
   LEVEL 2: THE KITE FARMS (terraced hills that hang from kites, late afternoon to sunset). Non-linear: hub + three spokes

   Beat chart
     x   0- 48  S  a stroll over terraces; the first river of wind over a shallow valley (walk through it, or open the umbrella and be carried)
     x  49- 88  T  wind over a wider dip (steps out on both sides). First Burr, alone, on top of a hill you see from far. Postbox 1 before it
     x  89-207     THE HUB: a farm yard and the meadow under the kites (wind over brambles, a Burr on a hill, an orchard). At its right end the great gate, in a cliff nobody
                   can fly over; beside it an updraft into the river of wind that carries you back to the yard. Three mills open the gate, any order:
       m1 CLIFF  (up, left):  planks, a wind column, hanging terraces, crumbling ledges (T), second column (W), mill on the plateau. Way back: jump off and glide to the hub
       m2 BURROWS (down):     dark tunnels under the hub: Gustling (S, no danger behind you), Burr slope (T), brambles between stones (T), mill; its wind shaft blows you up to the hub
       m3 KITES  (up, right): riding kites (S low, T high) and a river of wind in the sky (T, a kite waits below for whoever falls). Way back: the wind river to the left. Whoever falls lands in the meadow
     x 208-280  W  behind the gate, at sunset: a kite over a bramble valley with a Gustling, a wind column, the last long glide to the coast
   Letters: 1 in the wind over the first valley (easy), 2 in a side burrow behind the lower tunnel (curious), 3 above the last mill terrace (skill: held jumps and a glide).`;
const W = 282, H = 64, g = new Grid(W, H), T = 38; // T = hub ground row
// === ground first, then carve ===
g.land(0, 14, 34).rect(0, 12, 3, 24).land(3, 6, 33).land(15, 20, 35).land(21, 24, 37).land(25, 35, 38).land(36, 38, 37).land(39, 47, 35).land(42, 45, 34);
g.land(48, 52, 33).land(53, 56, 31).land(57, 58, 34).land(59, 60, 36).land(61, 66, 38).land(67, 68, 36).land(69, 70, 34).land(71, 76, 32).land(77, 79, 33).land(80, 82, 34).land(83, 85, 35).land(86, 88, 36);
g.land(89, 160, T).land(108, 115, T - 1).land(110, 113, T - 2).land(161, 281, T);
g.land(124, 135, T - 1).land(127, 132, T - 2); // a knoll between yard and meadow
g.rect(208, 0, 10, T).rect(207, 6, 1, 9).rect(206, 9, 1, 4).rect(218, 8, 1, 12).rect(207, 20, 1, 7).clear(207, T - 5, 12, 5).rect(207, T - 5, 12, 1); // the pass: a cliff up to the sky with the gate in its foot
// --- approach ------------------------------------------------------------------------------------------------------------------
g.set(5, 32, "S").prop("mailsack", 4, 32).prop("fence", 9, 33).prop("tree", 14, 33).prop("kite", 11, 27);
g.sign(12, 33, "{key:jump}{key:jump}", "wind").reg("wind", 16, 28, 22, 6, { ax: 9, ay: -0.6 }).line(18, 32, 34, 31, 6).set(37, 29, "L");
g.prop("scarecrow", 30, 37).line(27, 37, 33, 37, 3).prop("haybale", 43, 33).prop("bush", 46, 34);
g.set(50, 32, "C").prop("fence", 54, 30).reg("wind", 57, 24, 14, 7, { ax: 9, ay: -0.8 }).line(59, 29, 69, 28, 5).prop("bush", 62, 37).set(64, 37, "+").prop("kite", 63, 22);
g.set(74, 31, "b").sign(71, 31, "{key:swat}", "swat").prop("fence", 81, 33);
// --- hub -----------------------------------------------------------------------------------------------------------------------
g.set(97, T - 1, "C").sign(105, T - 1, "", "lever").prop("banner", 103, T - 1).ent("npc", 107, T - 1, { who: "miller" }).prop("bench", 112, T - 3).prop("tree", 110, T - 3).prop("haybale", 117, T - 1).prop("fence", 121, T - 1).prop("fence", 129, T - 3);
g.ent("gate", 211, T - 1, { id: "great", needs: ["m1", "m2", "m3"], h: 4 }).prop("banner", 209, T - 7).prop("banner", 214, T - 7).prop("lamp", 206, T - 1).sign(204, T - 1, "", "lever");
// --- m1: the cliff ----------------------------------------------------------------------------------------------------------------
g.row(94, 97, 35).row(89, 92, 33).line(89, 32, 92, 32, 3).line(94, 34, 97, 34, 2).sign(94, 34, "", "wind");
g.reg("wind", 88, 14, 5, 18, { ax: 0, ay: -7 }).line(90, 17, 90, 29, 5);
g.island(72, 24, 14, 5, 5).set(83, 23, "C").prop("fence", 80, 23).prop("bush", 74, 23).set(77, 23, "^").set(78, 23, "^").prop("kite", 82, 16);
g.ent("crumble", 67, 23, { w: 3 }).ent("crumble", 61, 22, { w: 3 }).line(67, 21, 69, 21, 2).line(61, 20, 63, 20, 2).sign(73, 23, "", "run");
g.island(48, 21, 9, 4, 11).set(49, 20, "+").prop("bush", 55, 20).prop("kite", 50, 13).reg("wind", 51, 4, 4, 16, { ax: 0, ay: -7 }).line(52.6, 7, 52.6, 17, 4);
g.island(57, 10, 28, 7, 9).prop("haybale", 60, 9).set(68, 9, "b").prop("fence", 72, 9).set(74, 9, "C").ent("mill", 81, 9, { id: "m1" }).ent("lever", 78, 9, { opens: "m1" }).sign(76, 9, "{key:swat}", "lever").prop("tree", 58, 9).line(86, 11, 95, 26, 8);
// --- m2: the burrows ----------------------------------------------------------------------------------------------------------------
g.clear(99, T, 4, 6).row(99, 102, T).sign(98, T - 1, "{key:down}{key:jump}", "dive").prop("rope", 101, T + 1).row(100, 102, 41); // lid: down + jump
g.cave(98, 122, 42, 46, 3).set(105, 46, "C").prop("lamp", 102, 46).prop("barrels", 107, 46).set(114, 43, "g").line(108, 46, 120, 46, 5);
g.cave(123, 140, 44, 48, 5).rect(123, 47, 2, 1, " ").rect(123, 48, 2, 1, "#").prop("lamp", 126, 48).set(130, 48, "+").line(133, 48, 139, 48, 3);
g.cave(141, 152, 44, 59, 8).row(148, 152, 50).row(141, 144, 53).row(147, 150, 56).line(150, 49, 143, 52, 3).line(143, 55, 149, 58, 3); // the way down, planks
g.cave(118, 140, 53, 59, 2).land(128, 134, 57, "#", 60).land(130, 132, 56, "#", 60).set(131, 55, "b").set(139, 59, "C").prop("lamp", 137, 59); // C at the start of the way back
g.cave(98, 117, 54, 59, 4).rect(113, 59, 3, 1, "^").rect(107, 58, 6, 2, "#").rect(104, 59, 3, 1, "^").arc(117, 57, 111, 56, 2, 4).arc(109, 56, 102, 57, 2, 4).prop("lamp", 110, 57);
g.cave(89, 97, 54, 59, 6).ent("lever", 97, 59, { opens: "m2" }).ent("mill", 94, 59, { id: "m2" }).sign(99, 59, "{key:swat}", "lever");
g.clear(90, T, 3, 17).row(90, 92, T).reg("wind", 90, 29, 3, 31, { ax: 0, ay: -8.5, when: "m2" }).line(91, 42, 91, 55, 5);
g.cave(72, 86, 57, 59, 7).clear(87, 57, 2, 3).set(74, 59, "L").line(77, 59, 87, 59, 4).prop("lamp", 80, 59).prop("statue", 76, 59); // letter 2: on past the mill
g.reg("dark", 72, 42, 82, 19).reg("indoor", 72, 41, 82, 20).reg("indoor", 99, 38, 4, 3).reg("indoor", 90, 38, 3, 3);
// --- m3: the kites --------------------------------------------------------------------------------------------------------------------
g.row(116, 119, 35).row(121, 124, 32).line(116, 34, 119, 34, 2).sign(122, 31, "", "wind").line(121, 31, 124, 31, 2);
g.ent("mover", 117, 29, { path: [[116, 30], [116, 21]], speed: 2.2, w: 3 }).line(117, 19, 117, 27, 3);
g.island(121, 19, 12, 4, 13).set(125, 18, "C").prop("kite", 131, 12).prop("fence", 129, 18).prop("bush", 122, 18);
g.reg("wind", 133, 12, 25, 7, { ax: 9, ay: -0.8 }).line(136, 17, 155, 15, 7).ent("mover", 143, 22, { path: [[140, 22], [150, 22]], speed: 2.4, w: 3 });
g.island(159, 20, 9, 4, 17).prop("bush", 160, 19).set(163, 19, "+").prop("kite", 166, 13);
g.ent("mover", 170, 19, { path: [[170, 19], [177, 15]], speed: 2.4, w: 3 }).line(172, 16, 179, 12, 4).set(176, 9, "g");
g.island(182, 13, 17, 6, 19).set(184, 12, "C").ent("mill", 194, 12, { id: "m3" }).ent("lever", 190, 12, { opens: "m3" }).sign(188, 12, "{key:swat}", "lever").prop("haybale", 186, 12).prop("tree", 197, 12);
g.row(199, 201, 10).row(204, 206, 7).set(205, 6, "L").line(200, 9, 200, 9, 1).line(203, 6, 203, 6, 1);
g.reg("wind", 130, 23, 74, 6, { ax: -10, ay: -0.4 }).reg("wind", 200, 23, 4, 14, { ax: 0, ay: -6 }).line(140, 25, 192, 25, 9).line(201.6, 28, 201.6, 35, 3);
// --- the meadow --------------------------------------------------------------------------------------------------------------------
g.prop("fence", 140, T - 1).sign(143, T - 1, "", "wind");
g.rect(146, T, 9, 2, " ").row(146, 154, T + 1, "^").rect(150, T, 1, 2, "#").reg("wind", 144, T - 7, 13, 6, { ax: 9, ay: -0.8 }).line(146, T - 3, 154, T - 4, 5);
g.land(162, 164, T - 1, "#", T).land(165, 167, T - 2, "#", T).land(168, 174, T - 4, "#", T).land(175, 177, T - 2, "#", T).set(172, T - 5, "b").prop("haybale", 169, T - 5);
g.set(188, T - 1, "C").set(186, T - 1, "+").prop("tree", 184, T - 1).prop("tree", 190, T - 1).prop("bench", 192, T - 1).line(178, T - 1, 181, T - 1, 2); // orchard
// --- behind the gate ---------------------------------------------------------------------------------------------------------------------
g.ox = 26; g.land(192, 195, T - 1, "#", T).rect(196, T, 18, 3, " ").row(196, 213, T + 2, "^").ent("mover", 197, T - 1, { path: [[197, T - 1], [210, T - 1]], speed: 3, w: 3 }).row(203, 205, T - 4).line(203, T - 5, 205, T - 5, 3).set(208, T - 6, "g");
g.land(214, 219, T).reg("wind", 216, 18, 4, 19, { ax: 0, ay: -7.5 }).line(217.6, 21, 217.6, 35, 5);
g.island(222, 24, 10, 5, 23).set(224, 23, "C").prop("kite", 229, 17).prop("scarecrow", 228, 23).land(222, 255, 41).clear(222, T, 34, 3);
g.line(233, 24, 241, 34, 7).set(244, 40, "E").prop("fence", 237, 40).prop("boat", 247, 40).prop("lamp", 241, 40);
g.ox = 0; g.write(2, { id: "farms", name: "The Kite Farms", theme: "farms", par: 200, story: { intro: [], outro: ["l3"] } }, comment);
