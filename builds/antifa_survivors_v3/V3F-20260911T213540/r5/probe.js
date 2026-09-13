
"use strict";
const fs = require("fs"), path = require("path");
const win = { ANTIFA: null, ANTIFA_DEBUG: null, ANTIFA: null };
// minimal
win.performance = { now: () => 0 };
win.AntifaAudio = undefined;
// load data.js
const code = fs.readFileSync(__dirname + "/js/data.js", "utf8");
new Function("window", code)(win);
const W = win.ANTIFA.WEAPONS;
console.log("WEAPONS keys:", Object.keys(W));
console.log("has bloc:", "bloc" in W, "flyer:", "flyer" in W, "flare:", "flare" in W, "sound:", "sound" in W, "megaphone:", "megaphone" in W);
console.log("bloc:", JSON.stringify(W.bloc));
console.log("flyer:", JSON.stringify(W.flyer));
console.log("flare:", JSON.stringify(W.flare));
console.log("sound:", JSON.stringify(W.sound));
