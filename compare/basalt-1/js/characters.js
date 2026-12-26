// characters.js — roster definitions
window.NF = window.NF || {};
(function(){
  // palette: main (body), accent (trim/glow), skin
  NF.ROSTER = [
    {
      id:'kai', name:'KAI', type:'Balanced',
      main:'#22e6ff', accent:'#ffffff', skin:'#ffd9b0',
      speed:1.0, power:1.0, defense:1.0,
      desc:'All-rounder. Solid normals, reliable special.'
    },
    {
      id:'raven', name:'RAVEN', type:'Grappler',
      main:'#ff2fd6', accent:'#ffd1f4', skin:'#e8b98f',
      speed:0.82, power:1.35, defense:1.15,
      desc:'Slow but crushing. Heavy hits, high damage.'
    },
    {
      id:'volt', name:'VOLT', type:'Rusher',
      main:'#3bff8f', accent:'#d6ffe6', skin:'#c98d5f',
      speed:1.35, power:0.8, defense:0.85,
      desc:'Blinding speed. Fast combos, low damage.'
    },
    {
      id:'ember', name:'EMBER', type:'Zoner',
      main:'#ffb02e', accent:'#ffe9b0', skin:'#f0c9a0',
      speed:1.05, power:1.1, defense:0.9,
      desc:'Long reach normals and a fiery special.'
    }
  ];
})();