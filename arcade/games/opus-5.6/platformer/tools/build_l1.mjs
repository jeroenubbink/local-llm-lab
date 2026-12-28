import { Grid } from "./author.mjs";
const comment = `
   LEVEL 1: TIN ROOF MORNING (harbour rooftops, golden morning)

   Beat chart (S = safe lesson, T = test, W = twist, B = breather)
     x   0- 36  S  run, small steps, one jump over a dry trench (2 deep, walk out)
     x  37- 60  S  swat: a Nipper in a pen, behind bollards. Postbox 1
     x  61- 96  S  first awning, no danger; T second awning, onto the high roof. Postbox 2
     x  97-122  S  first glide over a deep street; whoever falls lands softly and finds planks + an awning back up. T first Sootling, alone
     x 123-150  S  chimney updraft (reaches down to the street, so falling is only a detour); letter 1 hangs in it. Postbox 3
     x 150-174  B  laundry courtyard. Letter 2: the lit cellar door BACK under the roof you just left
     x 175-212  T  Nipper on a roof, awning over a net, Sootling between two chimneys
     x 213-284  T  the tall house: four awnings and balconies up its side (each bounce works without holding), postbox 5 on top; then roofs by glide, updraft and brambles.
                   The street below always leads back to the updraft or the first awning. The clockmaker's attic (buttons) shows while you glide past. Postbox 6
     x 285-334  W  market canal: three awnings in a row over a net, then awning > updraft. Letter 3 up on the crane (held bounce + glide)
     x 335-368  B  the long glide down to the pier and the mail boat. Exit
   Routes: street (easy) and roofs (buttons, tea, letters) run above each other from x 61 to x 334.`;
const g = new Grid(372, 50); g.oy = 14;

// --- A: post office square -------------------------------------------------------------------------------------------------
g.land(0, 33, 28).rect(0, 12, 6, 16, "%").rect(6, 12, 3, 1, "="); // post office with a little balcony
g.prop("shop_sign", 6, 22).prop("door", 6, 27).prop("mailsack", 8, 27).prop("lamp", 13, 27);
g.ent("npc", 9, 27, { who: "postmaster" }).set(11, 27, "S");
g.sign(15, 27, "{key:move}", "run");
g.land(19, 33, 27).land(24, 33, 25).prop("crates", 17, 27).prop("bench", 21, 26);
g.sign(21, 26, "{key:jump}", "jump").line(20, 24, 22, 24, 3).line(27, 23, 31, 23, 3).prop("flowerpot", 30, 24);
g.land(34, 36, 27); // dry trench: 3 wide, 2 deep
g.arc(33, 23, 37, 23, 2, 5);
// --- B: the crab in its pen ------------------------------------------------------------------------------------------------
g.land(37, 78, 25).sign(39, 24, "{key:swat}", "swat").set(43, 24, "#").set(51, 24, "#").set(47, 24, "n");
g.row(53, 58, 21).prop("laundry", 54, 20).line(53, 20, 58, 20, 4); // stall roof
g.line(45, 21, 49, 21, 3).prop("fence", 42, 24).prop("barrels", 53, 24).set(56, 24, "C").prop("lamp", 59, 24);
// --- C: awnings ------------------------------------------------------------------------------------------------------------
g.sign(62, 24, "{key:jump}", "bounce").row(67, 69, 23, "A").prop("shop_sign", 70, 21);
g.land(72, 86, 20, "%").row(71, 86, 19, "%").set(77, 18, "^").set(78, 18, "^"); // eaves stick out; first brambles, all alone
g.arc(68, 21, 73, 17, 3, 5).prop("flowerpot", 74, 18).prop("laundry", 75, 18);
g.row(80, 82, 17, "A").line(81, 11, 81, 15, 3);
g.land(85, 96, 15, "%").row(84, 97, 14, "%").row(90, 93, 13, "%").set(87, 13, "C").rect(91, 11, 2, 2, "%").prop("weathervane", 85, 13);
g.row(73, 77, 9, "=").line(73, 8, 77, 8, 5).set(75, 7, "+").prop("laundry", 74, 8); // held bounce: tea and buttons, back to the left
g.row(64, 68, 11, "=").line(64, 10, 68, 10, 5); // and a last ledge for the curious
// --- D: first glide --------------------------------------------------------------------------------------------------------
g.sign(95, 13, "{key:jump}{key:jump}", "glide");
g.land(98, 109, 28).line(98, 11, 109, 16, 9);
g.row(100, 102, 26, "=").row(104, 107, 24, "A").prop("barrels", 98, 27).prop("cat", 109, 27).line(105, 19, 105, 22, 3);
// storeroom to the left (tea for whoever looks around), passage to the right: the street route
g.clear(86, 24, 11, 4).row(97, 97, 23, "%").reg("indoor", 86, 24, 11, 4).set(87, 27, "+").line(89, 27, 95, 27, 4).prop("crates", 91, 27).prop("barrels", 94, 27);
g.land(111, 122, 20, "%").row(110, 123, 19, "%").rect(116, 17, 2, 2, "%").set(116, 16, "s").line(112, 18, 114, 18, 3).line(120, 18, 122, 18, 3);
g.clear(110, 25, 14, 3).reg("indoor", 111, 25, 12, 3).line(112, 27, 121, 27, 5).prop("rope", 114, 25).prop("lamp", 117, 27).prop("mailsack", 119, 27);
// --- E: updraft ------------------------------------------------------------------------------------------------------------
g.land(124, 135, 28).rect(128, 26, 3, 2, "%").reg("wind", 127, 6, 5, 20, { ax: 0, ay: -7 });
g.sign(122, 18, "{key:jump}", "wind").line(129, 11, 129, 22, 5).set(129, 8, "L").prop("crates", 133, 27);
g.land(137, 150, 14, "%").row(136, 151, 13, "%").row(143, 147, 12, "%").set(138, 12, "C").prop("weathervane", 145, 11).prop("flowerpot", 149, 12).line(132, 9, 135, 10, 3);
// --- F: courtyard (breather) and the cellar ----------------------------------------------------------------------------------
g.land(152, 174, 28).row(153, 157, 16).row(159, 163, 19).row(165, 169, 22);
g.prop("laundry", 154, 15).prop("laundry", 160, 18).prop("laundry", 166, 21).line(153, 15, 157, 15, 3).line(159, 18, 163, 18, 3).line(165, 21, 169, 21, 3);
g.clear(138, 24, 14, 4).reg("indoor", 138, 24, 14, 4).set(139, 27, "L").line(143, 27, 154, 27, 6).prop("stove", 141, 27).prop("books", 145, 27).prop("rug", 147, 27).prop("lamp", 152, 27).prop("cat", 148, 27);
g.prop("tree", 160, 27).prop("bench", 163, 27).ent("npc", 166, 27, { who: "laundress" }).set(170, 27, "+");
// --- G: roofs again --------------------------------------------------------------------------------------------------------
g.land(171, 174, 26).land(176, 188, 25, "%").row(175, 189, 24, "%").row(183, 186, 20).row(190, 196, 16).line(184, 19, 186, 19, 2).line(190, 15, 196, 15, 4).set(182, 23, "n").prop("barrels", 176, 23);
g.ent("net", 192, 30, { w: 6 }).land(190, 197, 33).rect(190, 28, 2, 6, "%"); // canal with a net, step back up on the left
g.row(192, 194, 23, "A").line(193, 18, 193, 21, 2);
g.land(199, 211, 19, "%").row(198, 212, 18, "%").rect(203, 16, 2, 2, "%").set(203, 15, "s").rect(208, 16, 2, 2, "%").row(205, 207, 17, "^").prop("flowerpot", 199, 17).line(205, 13, 207, 13, 3).set(211, 17, "C");
// --- G2: the tall house: awning, balcony, awning, balcony ... then the longest glide so far ---------------------------------------
g.land(213, 284, 28).prop("barrels", 214, 27).prop("tree", 218, 27).prop("bench", 216, 27).set(225, 27, "n").set(220, 27, "#").prop("shop_sign", 232, 22);
g.reg("camera", 206, 10, 12, 12, { dy: 3 });
g.rect(234, -5, 12, 41, "%").rect(233, -6, 14, 1, "%").rect(238, -8, 4, 2, "%").prop("banner", 239, 21);
g.row(229, 231, 25, "A").row(223, 227, 20).row(230, 232, 18, "A").row(223, 227, 13).row(230, 232, 11, "A").row(223, 227, 6).row(230, 232, 4, "A").row(224, 228, -1).row(230, 232, -3, "A");
g.line(230, 23, 226, 18, 3).line(231, 16, 226, 11, 3).line(231, 9, 226, 4, 3).line(231, 2, 227, -3, 3).set(224, 12, "+").prop("flowerpot", 223, 19).prop("flowerpot", 223, 5).prop("cat", 224, -2);
g.clear(241, 5, 6, 4).reg("indoor", 241, 5, 6, 4).line(244, 8, 247, 8, 4).prop("clock", 243, 8); // the clockmaker's attic: only seen while gliding past
g.set(236, -7, "C").prop("weathervane", 239, -9).sign(244, -7, "{key:jump}{key:jump}", "glide").reg("camera", 240, -12, 9, 8, { dy: 2.5 }).line(248, -6, 254, 2, 6);
g.land(253, 259, 7, "%").row(252, 260, 6, "%").rect(256, 4, 2, 2, "%").set(253, 5, "o");
g.clear(253, 24, 7, 4).reg("indoor", 253, 24, 7, 4).prop("lamp", 254, 27).prop("barrels", 258, 27); // archway: whoever falls into the alley walks through it to the updraft
g.rect(263, 26, 3, 2, "%").reg("wind", 262, 0, 5, 26, { ax: 0, ay: -7 }).line(264, 4, 264, 20, 4);
g.land(270, 277, 4, "%").row(269, 278, 3, "%").row(273, 274, 2, "^").line(271, 0, 276, 0, 3).prop("weathervane", 270, 2).reg("camera", 275, -3, 5, 7, { dy: 4 });
g.land(278, 283, 19, "%").row(278, 284, 18, "%").set(283, 17, "C").line(279, 6, 281, 14, 4).row(285, 287, 24).row(285, 287, 21).ox = 72; // two balconies: the way back up from the canal
// --- H: the market canal (climax) --------------------------------------------------------------------------------------------
g.land(213, 262, 33).ent("net", 215, 30, { w: 22 }).ent("net", 243, 30, { w: 10 });
g.row(216, 219, 21, "A").row(223, 226, 21, "A").row(230, 233, 21, "A").arc(217, 19, 224, 19, 3, 5).arc(224, 19, 231, 19, 3, 5);
g.rect(212, 27, 3, 7, "%").rect(237, 20, 6, 14, "%").set(240, 19, "n").arc(231, 19, 238, 18, 3, 4).prop("shop_sign", 236, 22);
g.rect(247, 28, 3, 6, "%").reg("wind", 246, 8, 5, 20, { ax: 0, ay: -7 }).line(248, 11, 248, 20, 4);
g.row(220, 222, 16).row(226, 231, 13).prop("crane", 228, 12).set(230, 12, "L").line(226, 12, 228, 12, 3).line(221, 15, 221, 15, 1); // crane arm: held bounce, plank, held jump/glide
g.land(254, 265, 15, "%").row(253, 266, 14, "%").row(257, 262, 13, "%").prop("weathervane", 255, 13).prop("laundry", 259, 12).line(257, 12, 262, 12, 4);
g.reg("camera", 260, 4, 14, 12, { dy: 4 });
// --- I: down to the pier -----------------------------------------------------------------------------------------------------
g.land(267, 299, 26).land(273, 299, 25).line(268, 13, 280, 18, 7).prop("barrels", 270, 25).prop("lamp", 276, 24).prop("crates", 283, 24).sign(286, 24, "", "boat").prop("boat", 296, 24).set(292, 24, "E").land(297, 299, 14, "%");
g.ox = 0; g.reg("safe", 0, 20, 36, 10).reg("camera", 148, 6, 23, 14, { dy: 3 }).reg("camera", 94, 6, 6, 9, { dy: 2.5 });
g.cracks();
g.write(1, { id: "roofs", name: "Tin Roof Morning", theme: "harbour", par: 150, story: { intro: ["intro1", "intro2", "intro3"], outro: ["l2"] } }, comment);
