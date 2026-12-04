// @ts-nocheck
// Pixel pets & room v1 — ported from the Upwise prototype (cat, dog and rabbit only are offered).
/**
 * LearnQuest pets — original pixel-art companions, drawn as SVG.
 * Pure functions (no React/DOM): the server, the client and the preview share them.
 *
 * A pet is drawn on a 40×40 pixel grid. Each layer (back items, tail, body,
 * clothes, head, face, hat, accessory) is rasterised from simple shapes,
 * outlined automatically and emitted as merged <rect> runs with crisp edges.
 * Animation is plain CSS on named groups (see globals.css): .pet-body bobs,
 * .pet-tail wags, .pet-eyes blink, and an action class (pet-eat, pet-play…)
 * plays a short reaction.
 */
// ================================================================== catalogue
/** The five starter breeds a student can adopt (permanent identity). */
const BREEDS = ["cat", "dog", "rabbit", "hamster", "fox"];
/** Every look a pet can wear: the starter breeds plus shop-only races. */
const SKINS = [...BREEDS, "panda", "penguin", "frog"];
const OUTFITS = ["outfit_bowtie", "outfit_scarf", "outfit_hoodie", "outfit_sweater", "outfit_raincoat", "outfit_overalls", "outfit_kimono", "outfit_cape", "outfit_astronaut", "seasonal_sweater_snow"];
const HATS = ["hat_cap", "hat_beanie", "hat_flowers", "hat_beret", "hat_party", "hat_straw", "hat_grad", "hat_wizard", "hat_crown", "seasonal_pumpkin", "seasonal_santa"];
const ACCESSORIES = ["acc_bell", "acc_glasses", "acc_flower", "acc_star", "acc_sunglasses", "acc_headphones", "acc_backpack", "acc_wings"];
/** Breeds (skins) within each animal. A student's pet keeps its animal; only the breed can change. */
const ANIMAL_BREEDS = {
    cat: ["cat_tabby", "cat_tuxedo", "cat_calico", "cat_siamese", "cat_grey"],
    dog: ["dog_beagle", "dog_shiba", "dog_golden", "dog_dalmatian", "dog_husky"],
    rabbit: ["rabbit_snow", "rabbit_chocolate", "rabbit_dutch", "rabbit_cinnamon", "rabbit_lilac"],
    hamster: ["hamster_golden", "hamster_winter", "hamster_panda", "hamster_cinnamon", "hamster_cream"],
    fox: ["fox_red", "fox_arctic", "fox_fennec", "fox_silver", "fox_marble"],
};
const animalOf = (skin) => {
    const a = String(skin ?? "").split("_")[0];
    return BREEDS.includes(a) ? a : "cat";
};
/** Personality shown when choosing (each breed also has its own idle style). */
const BREED_TRAITS = {
    cat: { stat: "curious" }, dog: { stat: "loyal" }, rabbit: { stat: "gentle" }, hamster: { stat: "busy" }, fox: { stat: "clever" },
};
/** Tricks unlock as the bond grows (shown on the pet page). */
const TRICKS = [
    { action: "wave", level: 2 },
    { action: "spin", level: 4 },
    { action: "dance", level: 6 },
];
// ================================================================== needs & bond (mirror the SQL)
const NEED_FLOORS = { hunger: 15, happiness: 25 }; // never lower: pets don't get ill or leave
/** Mirrors public.pet_needs_at: gentle drift with floors; energy recovers by resting. */
function needsAt(base, since, at = new Date()) {
    const h = Math.max(0, (at.getTime() - new Date(since).getTime()) / 36e5);
    return {
        hunger: Math.max(Math.min(base.hunger, NEED_FLOORS.hunger), Math.round(base.hunger - 2.5 * h)),
        happiness: Math.max(Math.min(base.happiness, NEED_FLOORS.happiness), Math.round(base.happiness - 1.5 * h)),
        energy: Math.min(100, Math.round(base.energy + 12 * h)),
    };
}
function moodFor(n) {
    if (n.energy < 25)
        return "sleepy";
    if (n.hunger < 30)
        return "hungry";
    if (n.happiness < 40)
        return "lonely";
    if (n.hunger >= 60 && n.happiness >= 75)
        return "cheerful";
    return "content";
}
function expressionForMood(m) {
    return { cheerful: "happy", content: "content", hungry: "hungry", sleepy: "sleepy", lonely: "sad" }[m];
}
/** 100 bond XP per level (mirrors public.pet_bond_level). */
const bondLevelFor = (xp) => 1 + Math.floor(Math.max(0, xp) / 100);
function bondTitle(level) {
    return level >= 12 ? "soulmate" : level >= 8 ? "best" : level >= 5 ? "close" : level >= 3 ? "buddy" : "new";
}
const PAL = {
    cat: { fur: "#f2b36b", shade: "#e0974e", light: "#fff3df", inner: "#f6b9a6", mark: "#cf8240", line: "#5e4237", nose: "#f19c96" },
    dog: { fur: "#f4e4c9", shade: "#e6cfab", light: "#fffaf0", inner: "#e8a990", mark: "#b98657", line: "#56463b", nose: "#3d3a5c" },
    rabbit: { fur: "#f5f3fa", shade: "#dcd7ea", light: "#ffffff", inner: "#f2bccb", mark: "#c7c0dc", line: "#57506f", nose: "#f2a7b4" },
    hamster: { fur: "#f1c47e", shade: "#dfa95f", light: "#fff8ea", inner: "#f3b2a6", mark: "#c98e45", line: "#64492f", nose: "#f2a7b4" },
    fox: { fur: "#ec9152", shade: "#d97a3c", light: "#fff4e8", inner: "#f5c09a", mark: "#6e4031", line: "#55301f", nose: "#3d3a5c" },
    panda: { fur: "#fbfaf6", shade: "#e7e4dc", light: "#ffffff", inner: "#4a4666", mark: "#4a4666", line: "#3d3a5c", nose: "#3d3a5c" },
    penguin: { fur: "#55608a", shade: "#46507a", light: "#fbfaf6", inner: "#55608a", mark: "#f2b36b", line: "#2f3452", nose: "#f2b36b" },
    frog: { fur: "#9fd08f", shade: "#86bd76", light: "#e9f5dc", inner: "#86bd76", mark: "#6aa35e", line: "#3f5f3a", nose: "#3f5f3a" },
};
const BREED_STYLE = {
    cat_tabby: { pal: {} },
    cat_tuxedo: { pal: { fur: "#4a4762", shade: "#3c3953", light: "#fbfaf6", inner: "#e8a9a6", mark: "#34314a", line: "#24223a" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => { ell(t, 20, 20, 7.5, 4.6, "x"); }, "#fbfaf6"); } },
    cat_calico: { pal: { fur: "#fbf6ee", shade: "#efe6d8", light: "#ffffff", mark: "#e39a4e", line: "#5e4237" },
        marks: (g, part, p) => { if (part === "head") {
            onFilled(g, (t) => { ell(t, 14, 13, 4, 3.4, "x"); }, "#e39a4e");
            onFilled(g, (t) => ell(t, 26, 13.5, 3.6, 3, "x"), "#4a4762");
        }
        else {
            onFilled(g, (t) => ell(t, 15, 31, 3, 2.6, "x"), "#e39a4e");
            onFilled(g, (t) => ell(t, 25, 29, 2.6, 2.4, "x"), "#4a4762");
        } void p; } },
    cat_siamese: { pal: { fur: "#f5ead8", shade: "#e8d8bd", light: "#fffaf1", inner: "#8a6a58", mark: "#6e5446", line: "#5a4436" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => ell(t, 20, 21.5, 3.6, 2.2, "x"), "#b8957e");
        else {
            rect(g, 14, 34, 4, 3, "#6e5446");
            rect(g, 22, 34, 4, 3, "#6e5446");
        } } },
    cat_grey: { pal: { fur: "#a9aec4", shade: "#9399b2", light: "#dfe2ee", inner: "#e2b0b4", mark: "#8a90aa", line: "#454a63" } },
    dog_beagle: { pal: {} },
    dog_shiba: { pal: { fur: "#e9a25c", shade: "#d98d45", light: "#fff4e4", mark: "#c97b38", line: "#5a3a22" } },
    dog_golden: { pal: { fur: "#efc77e", shade: "#e2b263", light: "#fff6e2", mark: "#d9a454", line: "#634a26" } },
    dog_dalmatian: { pal: { fur: "#fbfaf6", shade: "#ecebe4", light: "#ffffff", mark: "#3d3a5c", line: "#3d3a5c" },
        marks: (g, part) => { const spots = part === "head" ? [[13, 14], [27, 12], [24, 21], [12, 20]] : [[16, 28], [24, 31], [19, 33], [26, 27]]; for (const [x, y] of spots)
            onFilled(g, (t) => rect(t, x, y, 2, 2, "x"), "#3d3a5c"); } },
    dog_husky: { pal: { fur: "#8e93a8", shade: "#7c8197", light: "#fbfaf6", mark: "#6d7288", line: "#3c4052" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => { ell(t, 15.5, 18.5, 3.6, 3, "x"); ell(t, 24.5, 18.5, 3.6, 3, "x"); ell(t, 20, 21.5, 5, 3, "x"); rect(t, 19, 11, 2, 6, "x"); }, "#fbfaf6"); } },
    rabbit_snow: { pal: {} },
    rabbit_chocolate: { pal: { fur: "#a0765e", shade: "#8c654f", light: "#e9d6c8", inner: "#e8b0a8", mark: "#7d5a46", line: "#4a3226" } },
    rabbit_dutch: { pal: { fur: "#4a4762", shade: "#3c3953", light: "#ffffff", inner: "#e8a9b4", line: "#24223a" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => { ell(t, 20, 20, 7.8, 4.8, "x"); rect(t, 19, 10, 2, 8, "x"); }, "#ffffff");
        else
            onFilled(g, (t) => ell(t, 20, 27, 8, 3, "x"), "#ffffff"); } },
    rabbit_cinnamon: { pal: { fur: "#d39a6a", shade: "#c2875a", light: "#f6e3d1", inner: "#f0b8a4", line: "#5e3c26" } },
    rabbit_lilac: { pal: { fur: "#cfc6de", shade: "#bcb2cf", light: "#f1edf7", inner: "#efb8c8", line: "#544a6c" } },
    hamster_golden: { pal: {} },
    hamster_winter: { pal: { fur: "#d6d8e2", shade: "#c2c5d3", light: "#ffffff", line: "#4f5366" },
        marks: (g, part) => { if (part === "head")
            rect(g, 19, 10, 2, 5, "#7c8197"); } },
    hamster_panda: { pal: { fur: "#fbfaf6", shade: "#ecebe4", light: "#ffffff", inner: "#e8a9b4", line: "#3d3a5c" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => { ell(t, 13, 14, 4.2, 4, "x"); ell(t, 27, 14, 4.2, 4, "x"); }, "#4a4762");
        else
            onFilled(g, (t) => ell(t, 20, 28, 9, 1.8, "x"), "#4a4762"); } },
    hamster_cinnamon: { pal: { fur: "#d9915c", shade: "#c67e4a", light: "#fff2e4", line: "#5e3a20" } },
    hamster_cream: { pal: { fur: "#f3e2c4", shade: "#e6d1ad", light: "#fffaf0", line: "#6b5a3e" } },
    fox_red: { pal: {} },
    fox_arctic: { pal: { fur: "#f4f6fb", shade: "#e2e6f0", light: "#ffffff", inner: "#d9dcea", mark: "#aab0c8", line: "#4f5670" } },
    fox_fennec: { pal: { fur: "#efcf9a", shade: "#e2bd83", light: "#fff8ea", inner: "#f3c0a8", mark: "#c99a5c", line: "#6b4e28" } },
    fox_silver: { pal: { fur: "#9c98b2", shade: "#8a86a0", light: "#e9e7f1", inner: "#b7b2c8", mark: "#3f3c52", line: "#2b2940" } },
    fox_marble: { pal: { fur: "#f6f2ec", shade: "#e8e0d4", light: "#ffffff", mark: "#8a6a58", line: "#5a4436" },
        marks: (g, part) => { if (part === "head")
            onFilled(g, (t) => { ell(t, 13, 14, 3, 2.6, "x"); ell(t, 27, 14, 3, 2.6, "x"); }, "#c9a58a"); } },
};
const INK = "#3d3a5c";
const WHITE = "#ffffff";
const BLUSH = "#f4a3a0";
const C = { peri: "#7c83db", periD: "#5b62bd", periL: "#b9bdf0", sage: "#8fbf9a", sageD: "#6a9c76", butter: "#f6d77b", butterD: "#d9b24a", sky: "#8ec5e8", skyD: "#5fa2cc", peach: "#f4a98a", peachD: "#d9846a", lilac: "#b79ad9", lilacD: "#9577bd", coral: "#e58a7d", coralD: "#c46a5e", cream: "#fffdf8", denim: "#6f8fc4", denimD: "#536fa3" };
// ================================================================== grid engine
const W = 40, H = 40;
const grid = () => Array.from({ length: H }, () => Array(W).fill(null));
function px(g, x, y, c) { if (x >= 0 && y >= 0 && x < W && y < H)
    g[y][x] = c; }
function rect(g, x, y, w, h, c) { for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++)
        px(g, i, j, c); }
function ell(g, cx, cy, rx, ry, c, only) {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
        for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
            const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
            if (dx * dx + dy * dy <= 1 && (!only || only(x, y)))
                px(g, x, y, c);
        }
}
/** Paint a shape only where the grid already has colour (markings, clothes on the body). */
function onFilled(g, fn, c) {
    const t = grid();
    fn(t);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
            if (t[y][x] && g[y][x])
                g[y][x] = c;
}
function rows(g, ox, oy, art, pal) {
    art.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".")
        px(g, ox + i, oy + j, pal[ch] ?? null); }));
}
/** Copies the left half onto the right half (symmetrical ears). */
function mirror(g) { for (let y = 0; y < H; y++)
    for (let x = 0; x < W / 2; x++)
        if (g[y][x])
            g[y][W - 1 - x] = g[y][x]; }
function outlined(g, line) {
    const o = grid();
    const has = (a, b) => a >= 0 && b >= 0 && a < W && b < H && !!g[b][a];
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
            if (g[y][x])
                o[y][x] = g[y][x];
            else if (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1))
                o[y][x] = line;
        }
    return o;
}
function svgRects(g) {
    let s = "";
    for (let y = 0; y < H; y++) {
        let x = 0;
        while (x < W) {
            const c = g[y][x];
            if (!c) {
                x++;
                continue;
            }
            let e = x + 1;
            while (e < W && g[y][e] === c)
                e++;
            s += `<rect x="${x}" y="${y}" width="${e - x}" height="1" fill="${c}"/>`;
            x = e;
        }
    }
    return s;
}
const layer = (cls, g, line) => `<g class="${cls}">${svgRects(line ? outlined(g, line) : g)}</g>`;
// ================================================================== anatomy
// Head centre (20,17.5); body centre (20,29.5); feet at y 34–36; eyes at x 15–16 / 23–24, y 17–18.
function headShape(g, s, p) {
    if (s === "hamster") {
        ell(g, 20, 19, 12, 9.5, p.fur);
        return;
    }
    if (s === "penguin") {
        ell(g, 20, 18, 10, 8.5, p.fur);
        return;
    }
    if (s === "frog") {
        ell(g, 20, 18.5, 11.5, 7.5, p.fur);
        ell(g, 14.5, 12.5, 3.6, 3.4, p.fur);
        ell(g, 25.5, 12.5, 3.6, 3.4, p.fur);
        return;
    }
    ell(g, 20, 17.5, s === "rabbit" ? 9.5 : 10.5, 8, p.fur);
    if (s === "fox") {
        rect(g, 9, 19, 3, 2, p.fur);
        rect(g, 28, 19, 3, 2, p.fur);
    }
    if (s === "cat") {
        px(g, 9, 20, p.fur);
        px(g, 30, 20, p.fur);
    }
}
function headMarks(g, s, p) {
    switch (s) {
        case "cat":
            onFilled(g, (t) => ell(t, 20, 21.5, 5, 3, "x"), p.light);
            rect(g, 17, 10, 1, 2, p.mark);
            rect(g, 19, 10, 2, 3, p.mark);
            rect(g, 22, 10, 1, 2, p.mark);
            rect(g, 10, 15, 2, 1, p.mark);
            rect(g, 28, 15, 2, 1, p.mark);
            break;
        case "dog":
            onFilled(g, (t) => ell(t, 20, 21.5, 5.5, 3.2, "x"), p.light);
            onFilled(g, (t) => ell(t, 24.5, 16.5, 3.5, 3, "x"), p.shade);
            break;
        case "rabbit":
            onFilled(g, (t) => ell(t, 20, 21.5, 4.5, 2.8, "x"), p.light);
            break;
        case "hamster":
            onFilled(g, (t) => ell(t, 20, 25, 10, 5.5, "x"), p.light);
            onFilled(g, (t) => ell(t, 20, 11.5, 4, 2.5, "x"), p.shade);
            break;
        case "fox":
            onFilled(g, (t) => { ell(t, 13, 21, 5, 3.6, "x"); ell(t, 27, 21, 5, 3.6, "x"); ell(t, 20, 22.5, 3, 2, "x"); }, p.light);
            break;
        case "panda":
            onFilled(g, (t) => { ell(t, 15.5, 17.5, 2.8, 3.2, "x"); ell(t, 24.5, 17.5, 2.8, 3.2, "x"); }, p.mark);
            break;
        case "penguin":
            onFilled(g, (t) => { ell(t, 16, 19, 4.6, 5, "x"); ell(t, 24, 19, 4.6, 5, "x"); ell(t, 20, 22, 6, 3.5, "x"); }, p.light);
            break;
        case "frog":
            onFilled(g, (t) => ell(t, 20, 23, 8, 3, "x"), p.light);
            break;
    }
}
function ears(g, s, p) {
    const t = grid();
    if (s === "cat")
        rows(t, 10, 7, ["f....", "ff...", "fif..", "fiff.", "fiiff", "fiiif"], { f: p.fur, i: p.inner });
    else if (s === "fox")
        rows(t, 10, 4, ["k....", "kk...", "kfk..", "kfff.", "ffiff", "ffiif", "fiiif"], { f: p.fur, i: p.inner, k: p.mark });
    else if (s === "rabbit")
        rows(t, 13, 0, [".ff.", "ffff", "fiif", "fiif", "fiif", "fiif", "fiif", "ffff", "ffff", ".ff."], { f: p.fur, i: p.inner });
    else if (s === "hamster")
        rows(t, 10, 9, [".ff.", "fiif", "fiif"], { f: p.fur, i: p.inner });
    else if (s === "dog")
        rows(t, 7, 11, ["..mmm", ".mmmm", "mmmmm", "mmmm.", "mmmm.", "mmm..", ".mm.."], { m: p.mark });
    else if (s === "panda")
        rows(t, 11, 9, [".mm.", "mmmm", "mmmm"], { m: p.mark });
    mirror(t);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
            if (t[y][x])
                g[y][x] = t[y][x];
}
function body(g, s, p) {
    if (s === "hamster") {
        ell(g, 20, 30, 10, 6.5, p.fur);
        onFilled(g, (t) => ell(t, 20, 31, 7, 5, "x"), p.light);
        rect(g, 15, 35, 3, 2, p.fur);
        rect(g, 22, 35, 3, 2, p.fur);
        rect(g, 16, 28, 2, 1, p.shade);
        rect(g, 22, 28, 2, 1, p.shade);
        return;
    }
    if (s === "penguin") {
        ell(g, 20, 29.5, 8, 7, p.fur);
        onFilled(g, (t) => ell(t, 20, 30.5, 5, 5.5, "x"), p.light);
        rect(g, 10, 26, 2, 6, p.shade);
        rect(g, 28, 26, 2, 6, p.shade);
        rect(g, 14, 35, 4, 2, p.mark);
        rect(g, 22, 35, 4, 2, p.mark);
        return;
    }
    ell(g, 20, 29.5, 7.5, 6.5, p.fur);
    onFilled(g, (t) => ell(t, 20, 30.5, 4, 4.5, "x"), p.light);
    const foot = s === "fox" || s === "panda" ? p.mark : p.fur;
    rect(g, 14, 34, 4, 3, foot);
    rect(g, 22, 34, 4, 3, foot);
    if (s === "panda") {
        rect(g, 12, 25, 3, 6, p.mark);
        rect(g, 25, 25, 3, 6, p.mark);
    }
    if (s === "cat") {
        rect(g, 14, 36, 4, 1, p.light);
        rect(g, 22, 36, 4, 1, p.light);
    }
    if (s === "frog") {
        rect(g, 12, 35, 6, 2, p.fur);
        rect(g, 22, 35, 6, 2, p.fur);
    }
}
function tail(g, s, p) {
    if (s === "cat")
        rows(g, 26, 22, ["....mm", "...ffm", "...ff.", "..ff..", ".ff...", "ff....", "ff....", "fff...", ".fff..", "..ff.."], { f: p.fur, m: p.mark });
    else if (s === "dog")
        rows(g, 26, 24, ["..ff", ".fff", "ffff", "fff.", "ff.."], { f: p.fur });
    else if (s === "rabbit")
        ell(g, 28, 33, 2.6, 2.4, p.light);
    else if (s === "fox") {
        ell(g, 30, 28, 4.2, 6.5, p.fur);
        onFilled(g, (t) => ell(t, 31, 23, 3.6, 2.8, "x"), p.light);
    }
    else if (s === "panda")
        ell(g, 27.5, 33.5, 2, 1.8, p.fur);
}
function wavingPaw(g, s, p) {
    const c = s === "panda" ? p.mark : s === "penguin" ? p.shade : p.fur;
    rows(g, 7, 20, [".cc.", "cccc", "cccc", ".ccc", "..cc", "...c"], { c });
}
// ================================================================== faces
const OPEN_EYES = ["content", "hungry", "sad", "focus", "excited", "surprised"];
function eye(g, x, kind, left) {
    const y = 17;
    switch (kind) {
        case "content":
        case "hungry":
        case "sad":
            rect(g, x, y, 2, 2, INK);
            px(g, x, y, WHITE);
            if (kind === "sad")
                px(g, left ? x + 2 : x - 1, y - 1, INK);
            if (kind === "hungry")
                px(g, left ? x - 1 : x + 2, y - 1, INK);
            break;
        case "focus":
            rect(g, x, y, 2, 2, INK);
            rect(g, x - 1, y - 1, 4, 1, INK);
            break;
        case "excited":
            rect(g, x, y - 1, 2, 3, INK);
            px(g, x, y - 1, WHITE);
            px(g, x + 1, y + 1, WHITE);
            break;
        case "surprised":
            rect(g, x, y - 1, 2, 3, INK);
            px(g, x, y - 1, WHITE);
            break;
        case "happy":
        case "eating":
            px(g, x - 1, y + 1, INK);
            px(g, x, y, INK);
            px(g, x + 1, y, INK);
            px(g, x + 2, y + 1, INK);
            break;
        case "sleepy":
            rect(g, x - 1, y + 1, 4, 1, INK);
            break;
        case "love":
            rows(g, x - 1, y - 1, ["h..h", "hhhh", ".hh."], { h: "#e8738a" });
            break;
        case "wink":
            if (left) {
                rect(g, x, y, 2, 2, INK);
                px(g, x, y, WHITE);
            }
            else {
                px(g, x - 1, y + 1, INK);
                px(g, x, y, INK);
                px(g, x + 1, y, INK);
                px(g, x + 2, y + 1, INK);
            }
            break;
    }
}
function face(g, s, p, e) {
    const t = grid();
    eye(t, 15, e, true);
    eye(t, 23, e, false);
    if (s === "panda") {
        // light pupils so the eyes read on the dark patches
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                if (t[y][x] === INK && y >= 15 && y <= 20)
                    t[y][x] = "#1f1d33";
        if (OPEN_EYES.includes(e))
            for (const x of [15, 23])
                px(t, x, 17, WHITE);
    }
    if (e !== "sleepy" && s !== "penguin") {
        rect(t, 12, 20, 2, 1, BLUSH);
        rect(t, 26, 20, 2, 1, BLUSH);
    }
    if (s === "penguin") {
        rows(t, 18, 20, ["bbbb", ".bb."], { b: p.nose });
        if (e === "eating" || e === "excited" || e === "surprised")
            rect(t, 19, 22, 2, 1, C.coralD);
    }
    else if (s === "frog") {
        const open = e === "excited" || e === "surprised" || e === "eating";
        if (open) {
            rect(t, 16, 21, 8, 1, INK);
            rect(t, 17, 22, 6, 1, "#e58a8a");
            rect(t, 17, 23, 6, 1, INK);
        }
        else if (e === "sad" || e === "hungry") {
            rect(t, 17, 22, 6, 1, INK);
            px(t, 16, 23, INK);
            px(t, 23, 23, INK);
        }
        else {
            px(t, 15, 21, INK);
            rect(t, 16, 22, 8, 1, INK);
            px(t, 24, 21, INK);
        }
    }
    else {
        rect(t, 19, 20, 2, 1, p.nose);
        const mouth = e === "excited" || e === "surprised" ? "open" : e === "eating" ? "chew" : e === "sad" || e === "hungry" ? "frown" : e === "sleepy" || e === "focus" ? "small" : "smile";
        if (mouth === "smile") {
            px(t, 18, 21, INK);
            px(t, 21, 21, INK);
            rect(t, 19, 22, 2, 1, INK);
        }
        else if (mouth === "small")
            rect(t, 19, 22, 2, 1, INK);
        else if (mouth === "frown") {
            rect(t, 19, 21, 2, 1, INK);
            px(t, 18, 22, INK);
            px(t, 21, 22, INK);
        }
        else if (mouth === "open") {
            rect(t, 18, 21, 4, 1, INK);
            px(t, 18, 22, INK);
            rect(t, 19, 22, 2, 1, "#f08f8f");
            px(t, 21, 22, INK);
            rect(t, 19, 23, 2, 1, INK);
        }
        else {
            rect(t, 18, 21, 4, 2, INK);
            rect(t, 19, 22, 2, 1, "#f08f8f");
        }
        if (s === "cat" || s === "fox") {
            px(t, 10, 21, p.line);
            px(t, 9, 22, p.line);
            px(t, 29, 21, p.line);
            px(t, 30, 22, p.line);
        }
        if (s === "rabbit" || s === "hamster") {
            px(t, 19, 23, WHITE);
            px(t, 20, 23, WHITE);
        }
    }
    const dy = s === "hamster" ? 1 : 0;
    for (let y = 0; y < H - 1; y++)
        for (let x = 0; x < W; x++)
            if (t[y][x])
                px(g, x, y + dy, t[y][x]);
}
// ================================================================== wearables
function topOf(s) { return s === "hamster" || s === "rabbit" ? 10 : s === "frog" ? 8 : 9; }
function outfit(g, back, code, s) {
    const big = s === "hamster";
    const top = big ? 26 : 25, cy = big ? 30 : 29.5, rx = big ? 10.2 : 7.7;
    const torso = (c) => ell(g, 20, cy, rx, 6.7, c, (_x, y) => y >= top && y <= 34);
    const neck = (c, w = 12) => rect(g, 20 - w / 2, top - 1, w, 2, c);
    switch (code) {
        case "outfit_bowtie":
            rows(g, 17, top - 1, ["bb...bb", "bbbkbbb", "bb...bb"], { b: C.coral, k: C.coralD });
            break;
        case "outfit_scarf":
            for (let x = 12; x <= 27; x++)
                rect(g, x, top - 1, 1, 2, Math.floor(x / 2) % 2 ? C.peri : C.butter);
            rect(g, 23, top + 1, 3, 5, C.peri);
            rect(g, 23, top + 3, 3, 1, C.butter);
            px(g, 23, top + 6, C.peri);
            px(g, 25, top + 6, C.peri);
            break;
        case "outfit_hoodie":
            torso(C.sky);
            rect(g, 17, 30, 6, 3, "#79b3da");
            neck("#79b3da", 8);
            px(g, 18, top + 1, WHITE);
            px(g, 21, top + 2, WHITE);
            break;
        case "outfit_sweater":
            torso(C.lilac);
            for (let y = top + 1; y <= 33; y += 3)
                for (let x = 8; x <= 32; x++)
                    if (g[y][x] === C.lilac)
                        px(g, x, y, (x + y) % 2 ? C.butter : C.cream);
            neck(C.lilacD, 10);
            break;
        case "seasonal_sweater_snow":
            torso(C.sageD);
            [[16, 28], [23, 27], [19, 31], [25, 32], [14, 32]].forEach(([x, y]) => { if (g[y]?.[x]) {
                px(g, x, y, WHITE);
                px(g, x - 1, y, "#e9f5dc");
                px(g, x + 1, y, "#e9f5dc");
                px(g, x, y - 1, "#e9f5dc");
                px(g, x, y + 1, "#e9f5dc");
            } });
            neck(C.coral, 12);
            break;
        case "outfit_raincoat":
            torso(C.butter);
            for (let y = top + 2; y <= 33; y += 2)
                px(g, 20, y, C.butterD);
            neck(C.butter, 12);
            rect(g, 16, 31, 2, 2, C.butterD);
            rect(g, 22, 31, 2, 2, C.butterD);
            break;
        case "outfit_overalls":
            ell(g, 20, cy, rx, 6.7, C.denim, (_x, y) => y >= top + 4 && y <= 34);
            rect(g, 15, top, 2, 5, C.denim);
            rect(g, 23, top, 2, 5, C.denim);
            px(g, 15, top + 4, C.butter);
            px(g, 24, top + 4, C.butter);
            rect(g, 18, top + 5, 4, 3, C.denimD);
            break;
        case "outfit_kimono":
            torso(C.sage);
            for (let i = 0; i < 6; i++) {
                px(g, 15 + i, top + i, C.cream);
                px(g, 25 - i, top + i, C.cream);
            }
            rect(g, 12, top + 6, 16, 2, C.peach);
            rect(g, 19, top + 6, 2, 2, C.peachD);
            break;
        case "outfit_cape":
            ell(back, 20, 31, 11, 7, C.periD, (_x, y) => y >= top);
            rect(back, 10, top, 20, 2, C.periD);
            for (let i = 0; i < 4; i++)
                px(back, 12 + i * 5, 34, C.butter);
            neck(C.peri, 10);
            rect(g, 19, top - 1, 2, 2, C.butter);
            break;
        case "outfit_astronaut":
            torso("#f1f0f6");
            neck("#d7d4e6", 12);
            rect(g, 17, top + 3, 6, 4, "#a9b7d6");
            px(g, 18, top + 4, C.coral);
            px(g, 20, top + 4, C.butter);
            px(g, 22, top + 4, C.sage);
            rect(g, 12, 31, 2, 2, "#d7d4e6");
            rect(g, 26, 31, 2, 2, "#d7d4e6");
            break;
    }
}
function hat(g, code, s) {
    const t = topOf(s);
    switch (code) {
        case "hat_cap":
            ell(g, 20, t + 1, 7.5, 4.5, C.sky, (_x, y) => y <= t + 1);
            rect(g, 12, t + 1, 16, 1, C.skyD);
            rect(g, 22, t + 1, 8, 2, C.skyD);
            px(g, 20, t - 3, C.butter);
            break;
        case "hat_beanie":
            ell(g, 20, t + 1, 7.5, 5, C.sage, (_x, y) => y <= t + 1);
            rect(g, 12, t + 1, 16, 2, C.sageD);
            for (let x = 13; x < 28; x += 2)
                px(g, x, t + 1, "#7bae86");
            ell(g, 20, t - 4.5, 2, 1.6, C.cream);
            break;
        case "hat_flowers":
            rect(g, 11, t + 1, 18, 1, C.sageD);
            [[12, C.butter], [16, C.peach], [20, C.cream], [24, C.lilac], [28, C.sky]].forEach(([x, c]) => { px(g, x, t, c); px(g, x - 1, t + 1, c); px(g, x + 1, t + 1, c); px(g, x, t + 2, c); px(g, x, t + 1, "#f2b36b"); });
            break;
        case "hat_beret":
            ell(g, 19, t, 8, 2.6, C.coral);
            px(g, 20, t - 3, C.coralD);
            px(g, 20, t - 2, C.coralD);
            rect(g, 13, t + 1, 14, 1, C.coralD);
            break;
        case "hat_party":
            for (let j = 0; j < 9; j++) {
                const w = 1 + j;
                rect(g, 20 - Math.floor(w / 2), t - 8 + j, w, 1, j % 3 === 2 ? C.butter : C.sky);
            }
            ell(g, 20.5, t - 9.5, 1.8, 1.6, C.peach);
            break;
        case "hat_straw":
            ell(g, 20, t + 1, 12, 2.2, "#ecd08f");
            ell(g, 20, t - 1, 6.5, 3.5, "#ecd08f", (_x, y) => y <= t);
            rect(g, 14, t - 1, 12, 1, C.coral);
            break;
        case "hat_grad":
            rect(g, 15, t - 1, 10, 3, INK);
            rows(g, 12, t - 4, ["....kkkkkkkk....", "..kkkkkkkkkkkk..", "kkkkkkkkkkkkkkkk", "..kkkkkkkkkkkk.."], { k: "#4a4666" });
            rect(g, 27, t - 2, 1, 5, C.butter);
            rect(g, 26, t + 3, 3, 2, C.butter);
            break;
        case "hat_wizard":
            for (let j = 0; j < 10; j++) {
                const w = 2 + j;
                rect(g, 20 - Math.floor(w / 2) + Math.max(0, 3 - j), t - 9 + j, w, 1, C.periD);
            }
            rect(g, 11, t + 1, 18, 2, "#4a509f");
            px(g, 19, t - 3, C.butter);
            px(g, 18, t - 2, C.butter);
            px(g, 20, t - 2, C.butter);
            px(g, 19, t - 1, C.butter);
            px(g, 23, t - 5, C.butter);
            break;
        case "hat_crown":
            rows(g, 14, t - 4, ["y....yy....y", "yy..yyyy..yy", "yyyyyyyyyyyy", "yryyyybyyyry", "yyyyyyyyyyyy"], { y: C.butter, r: C.coral, b: C.sky });
            break;
        case "seasonal_pumpkin":
            ell(g, 20, t, 8, 4.5, C.peach, (_x, y) => y <= t + 2);
            rect(g, 15, t - 4, 1, 6, C.peachD);
            rect(g, 24, t - 4, 1, 6, C.peachD);
            rect(g, 19, t - 6, 2, 3, C.sageD);
            rect(g, 21, t - 6, 2, 1, C.sage);
            break;
        case "seasonal_santa":
            for (let j = 0; j < 7; j++)
                rect(g, 14 + Math.floor(j / 2), t - 6 + j, 12 - j, 1, C.coral);
            rect(g, 25, t - 7, 3, 2, C.coral);
            ell(g, 28.5, t - 7, 1.8, 1.6, C.cream);
            rect(g, 12, t + 1, 16, 2, C.cream);
            break;
    }
}
function accessory(g, back, code, s) {
    const dy = s === "hamster" ? 1 : 0;
    const neckY = s === "hamster" ? 26 : 25;
    switch (code) {
        case "acc_glasses":
            for (const x of [13, 22]) {
                rect(g, x, 15 + dy, 5, 1, INK);
                rect(g, x, 19 + dy, 5, 1, INK);
                rect(g, x, 16 + dy, 1, 3, INK);
                rect(g, x + 4, 16 + dy, 1, 3, INK);
            }
            rect(g, 18, 16 + dy, 4, 1, INK);
            break;
        case "acc_sunglasses":
            for (const x of [13, 22]) {
                rect(g, x, 16 + dy, 5, 3, "#2f2c48");
                px(g, x + 1, 16 + dy, "#6f6a8f");
            }
            rect(g, 18, 16 + dy, 4, 1, "#2f2c48");
            break;
        case "acc_star":
            rows(g, 25, 9 + dy, ["..y..", ".yyy.", "yyyyy", ".yyy.", ".y.y."], { y: C.butter });
            break;
        case "acc_flower":
            rows(g, 9, 11 + dy, [".p.", "pyp", ".p."], { p: C.peach, y: C.butter });
            break;
        case "acc_headphones":
            ell(g, 20, 17 + dy, 11.5, 9.5, C.peri, (_x, y) => y <= 9 + dy && y >= 7 + dy);
            rect(g, 9, 9 + dy, 1, 6, C.peri);
            rect(g, 30, 9 + dy, 1, 6, C.peri);
            rect(g, 8, 15 + dy, 3, 6, C.peri);
            rect(g, 29, 15 + dy, 3, 6, C.peri);
            rect(g, 8, 16 + dy, 1, 4, C.periD);
            rect(g, 31, 16 + dy, 1, 4, C.periD);
            break;
        case "acc_bell":
            rect(g, 13, neckY, 14, 1, C.coral);
            rect(g, 19, neckY + 1, 2, 2, C.butter);
            px(g, 19, neckY + 2, C.butterD);
            break;
        case "acc_backpack":
            rect(back, 9, 24, 5, 9, C.peach);
            rect(back, 26, 24, 5, 9, C.peach);
            rect(back, 9, 27, 5, 1, C.peachD);
            rect(back, 26, 27, 5, 1, C.peachD);
            rect(g, 15, neckY, 1, 6, C.peachD);
            rect(g, 24, neckY, 1, 6, C.peachD);
            break;
        case "acc_wings":
            for (const [cx, cy, rx, ry] of [[9, 24, 4, 3], [7, 28, 3.5, 2.5], [31, 24, 4, 3], [33, 28, 3.5, 2.5]])
                ell(back, cx, cy, rx, ry, WHITE);
            rect(back, 6, 26, 2, 1, "#e3e6f8");
            rect(back, 32, 26, 2, 1, "#e3e6f8");
            break;
    }
}
const pick = (list, v) => (typeof v === "string" && list.includes(v) ? v : null);
function normaliseLook(l) {
    return {
        skin: (typeof l?.skin === "string" && BREED_STYLE[l.skin] ? l.skin : (pick(SKINS, l?.skin) ?? "cat")),
        outfit: pick(OUTFITS, l?.outfit), hat: pick(HATS, l?.hat), accessory: pick(ACCESSORIES, l?.accessory),
    };
}
const ACTION_FACE = { idle: "content", eat: "eating", play: "excited", pat: "love", cheer: "excited", wave: "happy", sleep: "sleepy", spin: "happy", dance: "happy" };
/** Returns an SVG string. Safe to inject as HTML: every value is whitelisted above. */
function renderPet(look, opts = {}) {
    const L = normaliseLook(look);
    const isBreed = !!BREED_STYLE[L.skin];
    const s = isBreed ? animalOf(L.skin) : L.skin;
    const style = isBreed ? BREED_STYLE[L.skin] : undefined;
    const p = { ...PAL[s], ...(style?.pal ?? {}) };
    const action = opts.action ?? "idle";
    const expr = opts.expression ?? ACTION_FACE[action] ?? "content";
    const size = Math.max(16, Math.min(640, Math.round(opts.size ?? 120)));
    const animate = opts.animate !== false;
    const back = grid(), tl = grid(), bod = grid(), cloth = grid(), head = grid(), hatG = grid(), acc = grid(), paw = grid();
    tail(tl, s, p);
    body(bod, s, p);
    if (style?.marks)
        style.marks(bod, "body", p);
    if (L.outfit)
        outfit(cloth, back, L.outfit, s);
    ears(head, s, p);
    headShape(head, s, p);
    headMarks(head, s, p);
    if (style?.marks)
        style.marks(head, "head", p);
    face(head, s, p, expr);
    if (L.hat)
        hat(hatG, L.hat, s);
    if (L.accessory)
        accessory(acc, back, L.accessory, s);
    if (action === "wave")
        wavingPaw(paw, s, p);
    // Open eyes go in their own group so they can blink.
    const headO = outlined(head, p.line), eyes = grid();
    if (OPEN_EYES.includes(expr)) {
        const dy = s === "hamster" ? 1 : 0, under = s === "panda" ? p.mark : s === "penguin" ? p.light : p.fur;
        for (const x0 of [15, 23])
            for (let y = 15 + dy; y <= 19 + dy; y++)
                for (let x = x0 - 1; x <= x0 + 2; x++) {
                    const c = headO[y]?.[x];
                    if (c === INK || c === WHITE || c === "#1f1d33") {
                        eyes[y][x] = c;
                        headO[y][x] = under;
                    }
                }
    }
    const fx = action === "sleep" || expr === "sleepy"
        ? `<g class="pet-zzz" fill="${INK}"><rect x="31" y="6" width="3" height="1"/><rect x="33" y="7" width="1" height="1"/><rect x="32" y="8" width="1" height="1"/><rect x="31" y="9" width="3" height="1"/><rect x="35" y="2" width="2" height="1"/><rect x="36" y="3" width="1" height="1"/><rect x="35" y="4" width="2" height="1"/></g>`
        : action === "pat" || expr === "love"
            ? `<g class="pet-hearts" fill="#e8738a"><rect x="31" y="5" width="1" height="1"/><rect x="33" y="5" width="1" height="1"/><rect x="31" y="6" width="3" height="1"/><rect x="32" y="7" width="1" height="1"/><rect x="6" y="8" width="1" height="1"/><rect x="8" y="8" width="1" height="1"/><rect x="6" y="9" width="3" height="1"/><rect x="7" y="10" width="1" height="1"/></g>`
            : action === "cheer" || action === "play" || expr === "excited"
                ? `<g class="pet-sparkle" fill="${C.butter}"><rect x="5" y="6" width="1" height="3"/><rect x="4" y="7" width="3" height="1"/><rect x="34" y="12" width="1" height="3"/><rect x="33" y="13" width="3" height="1"/><rect x="31" y="3" width="1" height="1"/></g>`
                : expr === "hungry"
                    ? `<g class="pet-sparkle"><rect x="30" y="3" width="9" height="6" fill="${C.cream}" stroke="${INK}" stroke-width=".5"/><rect x="32" y="5" width="4" height="2" fill="${C.sky}"/><rect x="36" y="5" width="1" height="2" fill="${C.sky}"/><rect x="31" y="5" width="1" height="2" fill="${C.sky}"/><rect x="28" y="10" width="1" height="1" fill="${INK}"/></g>`
                    : action === "eat"
                        ? `<g class="pet-sparkle" fill="#e0a35c"><rect x="16" y="26" width="1" height="1"/><rect x="23" y="27" width="1" height="1"/><rect x="25" y="25" width="1" height="1"/></g>`
                        : "";
    const shadow = opts.shadow === false ? "" : `<g class="pet-shadow"><rect x="11" y="37" width="18" height="1" fill="${INK}" opacity=".14"/><rect x="13" y="38" width="14" height="1" fill="${INK}" opacity=".08"/></g>`;
    const label = opts.label ? `<title>${escapeXml(opts.label)}</title>` : "";
    const cls = `lq-pet pet-${s}${animate ? ` pet-anim pet-${action}` : ""}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${size}" height="${size}" shape-rendering="crispEdges" class="${cls}" ${opts.label ? 'role="img"' : 'aria-hidden="true"'}>${label}${shadow}<g class="pet-body">`
        + layer("pet-back", back, INK)
        + layer("pet-tail", tl, p.line)
        + layer("pet-torso", bod, p.line)
        + layer("pet-cloth", cloth, INK)
        + `<g class="pet-head">${svgRects(headO)}<g class="pet-eyes">${svgRects(eyes)}</g></g>`
        + layer("pet-paw", paw, p.line)
        + layer("pet-hat", hatG, INK)
        + layer("pet-acc", acc)
        + `</g>${fx}</svg>`;
}
function escapeXml(v) { return v.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c])); }
// ================================================================== item icons (food & toys)
const ICONS = {
    food_carrot: { art: ["......gg.g", ".....gggg.", "....oog...", "...oooo...", "..ooso....", ".oooo.....", "ooo......."], pal: { g: C.sageD, o: C.peach, s: C.peachD } },
    food_fish: { art: ["......b.....", "..bbbbbb..b.", ".bsssssssbbb", "bswssssssbb.", ".bsssssssbbb", "..bbbbbb..b."], pal: { b: "#4a6f8f", s: C.sky, w: INK } },
    food_cookie: { art: ["..cccccc..", ".cccdcccc.", "ccdccccdcc", "cccccdcccc", "ccdcccccdc", ".cccccdcc.", "..cccccc.."], pal: { c: "#e0a35c", d: "#6e4031" } },
    food_onigiri: { art: ["....ww....", "...wwww...", "..wwwwww..", ".wwwwwwww.", ".wwwwwwww.", "wwwnnnnwww", "wwwnnnnwww", ".wwnnnnww."], pal: { w: WHITE, n: "#3f5f3a" } },
    food_berries: { art: ["....g.....", "...gg.....", "..rr.rr...", ".rrrrrrr..", ".rrwrrwr..", "bbbbbbbbb.", ".bbbbbbb..", "..bbbbb..."], pal: { g: C.sageD, r: C.lilac, w: WHITE, b: C.cream } },
    food_cake: { art: ["....r.....", "...cccc...", "..pppppp..", ".pwpwpwpp.", ".cccccccc.", ".cccccccc.", "bbbbbbbbbb"], pal: { r: C.coral, c: "#fff3df", p: C.peach, w: C.cream, b: C.lilac } },
    toy_ball: { art: ["..bbbb..", ".bbyybb.", "byyyyyyb", "bbbbbbbb", "byyyyyyb", ".bbyybb.", "..bbbb.."], pal: { b: C.peri, y: C.butter } },
    toy_yarn: { art: ["...pppp...", "..pplppp..", ".plpppplp.", ".ppplpppp.", ".pplppplp.", "..pppplp..", "...pppp...", "........pp"], pal: { p: C.lilac, l: C.lilacD } },
    toy_feather: { art: [".........f", "........ff", ".......fff", "......fff.", ".....ff...", "....s.....", "...s......", "..s.......", ".s........"], pal: { f: C.sage, s: INK } },
    toy_plush: { art: [".b....b.", "bbb..bbb", "bbbbbbbb", "bkbbbbkb", "bbbppbbb", ".bbbbbb.", "bbbbbbbb", ".bb..bb."], pal: { b: "#e0a35c", k: INK, p: C.coral } },
    toy_kite: { art: ["....k.....", "...kkk....", "..kkykk...", ".kkyyykk..", "..kkykk...", "...kkk....", "....k.....", ".....s....", "......s.r.", ".......s.."], pal: { k: C.sky, y: C.butter, s: INK, r: C.coral } },
};
function renderItemIcon(code, size = 48) {
    const ic = ICONS[code];
    if (!ic)
        return null;
    const h = ic.art.length, w = Math.max(...ic.art.map((r) => r.length)), n = Math.max(w, h) + 2;
    const g = Array.from({ length: n }, () => Array(n).fill(null));
    const ox = Math.floor((n - w) / 2), oy = Math.floor((n - h) / 2);
    ic.art.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== ".")
        g[j + oy][i + ox] = ic.pal[ch] ?? null; }));
    const edge = [];
    const has = (a, b) => a >= 0 && b >= 0 && a < n && b < n && !!g[b][a];
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
            if (!g[y][x] && (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1)))
                edge.push([x, y]);
    for (const [x, y] of edge)
        g[y][x] = INK;
    let s = "";
    for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
            if (g[y][x])
                s += `<rect x="${x}" y="${y}" width="1" height="1" fill="${g[y][x]}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges" aria-hidden="true">${s}</svg>`;
}
// ================================================================== the pet's room (160×120 units)
const ROOM_SLOTS = ["window", "wall", "lamp", "plant", "furniture", "rug", "floor"];
/** Free starter items (price 0 in the shop) used when a slot is empty. */
const DEFAULT_ROOM = {
    window: "decor_window", wall: "decor_frame_heart", lamp: "decor_lamp_mobile", plant: "decor_plant",
    furniture: "decor_cabinet", rug: "decor_rug", floor: "decor_sign_meow",
};
const WALL = "rgb(var(--primary-soft))";
const sun = (night) => night
    ? `<g class="room-twinkle"><rect x="24" y="22" width="2" height="2" fill="${C.butter}"/><rect x="30" y="44" width="1" height="1" fill="#fff"/><rect x="50" y="20" width="1" height="1" fill="#fff"/></g><circle cx="45" cy="26" r="5" fill="#fff3c4"/><circle cx="47.5" cy="24" r="4.2" fill="#38356f"/>`
    : `<g class="room-sun"><rect x="26" y="22" width="10" height="10" fill="${C.butter}"/><rect x="24" y="24" width="14" height="6" fill="${C.butter}"/><rect x="28" y="20" width="6" height="14" fill="${C.butter}"/></g><rect x="42" y="42" width="12" height="3" fill="#fff"/><rect x="45" y="40" width="6" height="2" fill="#fff"/>`;
const sky = (night) => (night ? "#38356f" : "#bfe2f3");
const ROOM = {
    // windows
    decor_window: (n) => `<rect x="14" y="12" width="46" height="50" fill="#5e5878"/><rect x="17" y="15" width="40" height="44" fill="${sky(n)}"/>${sun(n)}<rect x="36" y="15" width="2" height="44" fill="#5e5878"/><rect x="17" y="36" width="40" height="2" fill="#5e5878"/><rect x="12" y="60" width="50" height="4" fill="#8a86a6"/>`,
    decor_window_curtains: (n) => ROOM.decor_window(n) + `<rect x="10" y="8" width="54" height="3" fill="#8a86a6"/><rect x="10" y="10" width="10" height="52" fill="${C.sage}"/><rect x="54" y="10" width="10" height="52" fill="${C.sage}"/>${[12, 16, 56, 60].map((x) => `<rect x="${x}" y="10" width="1" height="52" fill="${C.sageD}"/>`).join("")}`,
    decor_window_round: (n) => `<circle cx="37" cy="36" r="24" fill="#5e5878"/><circle cx="37" cy="36" r="20.5" fill="${sky(n)}"/>${sun(n)}<rect x="36" y="16" width="2" height="40" fill="#5e5878"/><rect x="17" y="35" width="40" height="2" fill="#5e5878"/>`,
    // wall
    decor_frame_heart: () => `<rect x="72" y="20" width="18" height="18" fill="#8a86a6"/><rect x="74" y="22" width="14" height="14" fill="${INK}"/><rect x="77" y="26" width="3" height="2" fill="${C.butter}"/><rect x="82" y="26" width="3" height="2" fill="${C.butter}"/><rect x="77" y="28" width="8" height="2" fill="${C.butter}"/><rect x="78" y="30" width="6" height="2" fill="${C.butter}"/><rect x="80" y="32" width="2" height="1" fill="${C.butter}"/>`,
    decor_poster_planet: () => `<rect x="68" y="16" width="26" height="30" fill="${C.cream}"/><rect x="70" y="18" width="22" height="26" fill="#3f3b78"/><circle cx="81" cy="31" r="6" fill="${C.peach}"/><rect x="72" y="30" width="18" height="2" fill="${C.butter}"/><rect x="73" y="21" width="1" height="1" fill="#fff"/><rect x="88" y="39" width="1" height="1" fill="#fff"/>`,
    decor_clock: () => `<circle cx="81" cy="28" r="10" fill="#8a86a6"/><circle cx="81" cy="28" r="8" fill="${C.cream}"/><rect x="80.5" y="22" width="1" height="7" fill="${INK}"/><rect x="81" y="28" width="5" height="1" fill="${INK}"/>${[[80.5, 21], [87, 27.5], [80.5, 34], [74, 27.5]].map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="#8a86a6"/>`).join("")}`,
    decor_garland: () => `<rect x="64" y="10" width="38" height="1" fill="#8a86a6"/>` + [0, 1, 2, 3, 4].map((i) => `<polygon points="${66 + i * 7},11 ${72 + i * 7},11 ${69 + i * 7},18" fill="${[C.peach, C.sky, C.butter, C.sage, C.lilac][i]}"/>`).join(""),
    seasonal_wreath: () => `<circle cx="81" cy="28" r="10" fill="${C.sageD}"/><circle cx="81" cy="28" r="5.5" style="fill:${WALL}"/>${[[74, 23], [86, 22], [88, 32], [76, 34], [81, 37]].map(([x, y]) => `<rect x="${x}" y="${y}" width="2" height="2" fill="${C.coral}"/>`).join("")}<rect x="78" y="16" width="6" height="3" fill="${C.coral}"/>`,
    // lamps
    decor_lamp_mobile: (n) => `<rect x="100" y="0" width="1" height="18" fill="#8a86a6"/><rect x="92" y="18" width="18" height="2" fill="#8a86a6"/>` + [[94, C.sage], [100, C.peach], [106, C.lilac]].map(([x, c]) => `<rect x="${x}" y="20" width="1" height="${x === 100 ? 4 : 2}" fill="#8a86a6"/><rect x="${x - 1}" y="${x === 100 ? 24 : 22}" width="3" height="8" fill="${c}" class="${n ? "room-twinkle" : ""}"/>`).join(""),
    decor_lamp_pendant: (n) => `${n ? `<circle cx="104" cy="22" r="16" fill="${C.butter}" opacity=".22" class="room-twinkle"/>` : ""}<rect x="103" y="0" width="1" height="14" fill="#5e5878"/><rect x="98" y="14" width="12" height="5" fill="${C.butter}"/><rect x="96" y="19" width="16" height="2" fill="${C.butterD}"/>`,
    decor_fairy_lights: (n) => `<rect x="64" y="6" width="90" height="1" fill="#8a86a6" opacity=".6"/>` + Array.from({ length: 10 }, (_, i) => `<rect x="${66 + i * 9}" y="${6 + (i % 2) * 2}" width="2" height="2" fill="${[C.butter, C.sky, C.peach, C.sage][i % 4]}" class="${n ? "room-twinkle" : ""}"/>`).join(""),
    seasonal_lanterns: (n) => [96, 112].map((x) => `${n ? `<circle cx="${x + 5}" cy="20" r="11" fill="${C.butter}" opacity=".22"/>` : ""}<rect x="${x + 4}" y="0" width="1" height="10" fill="#5e5878"/><rect x="${x}" y="10" width="10" height="14" fill="${C.coral}"/><rect x="${x + 2}" y="12" width="6" height="10" fill="${C.peach}"/><rect x="${x}" y="24" width="10" height="2" fill="${C.butterD}"/>`).join(""),
    // plants (left, on the floor)
    decor_plant: () => `<rect x="10" y="92" width="16" height="16" fill="${C.sage}"/><rect x="12" y="104" width="12" height="2" fill="${C.sageD}"/><rect x="16" y="76" width="2" height="16" fill="${C.sageD}"/><rect x="9" y="78" width="7" height="4" fill="${C.sageD}"/><rect x="18" y="72" width="8" height="4" fill="#7bae86"/><rect x="10" y="84" width="6" height="3" fill="#7bae86"/><rect x="18" y="83" width="7" height="3" fill="${C.sageD}"/>`,
    decor_cactus: () => `<rect x="10" y="96" width="16" height="12" fill="${C.peach}"/><rect x="15" y="76" width="6" height="20" fill="${C.sageD}"/><rect x="10" y="82" width="4" height="8" fill="${C.sageD}"/><rect x="10" y="88" width="5" height="2" fill="${C.sageD}"/><rect x="22" y="84" width="4" height="6" fill="${C.sageD}"/><rect x="17" y="74" width="2" height="2" fill="${C.coral}"/>`,
    decor_sunflower: () => `<rect x="10" y="96" width="16" height="12" fill="${C.sky}"/><rect x="17" y="80" width="2" height="16" fill="${C.sageD}"/><rect x="19" y="88" width="5" height="3" fill="${C.sageD}"/><rect x="12" y="68" width="12" height="12" fill="${C.butter}"/><rect x="15" y="71" width="6" height="6" fill="#a5784e"/>`,
    seasonal_pumpkins: () => `<rect x="6" y="98" width="18" height="12" fill="${C.peach}"/><rect x="10" y="98" width="2" height="12" fill="${C.peachD}"/><rect x="18" y="98" width="2" height="12" fill="${C.peachD}"/><rect x="14" y="94" width="2" height="4" fill="${C.sageD}"/><rect x="22" y="104" width="10" height="7" fill="${C.butter}"/><rect x="26" y="101" width="2" height="3" fill="${C.sageD}"/>`,
    seasonal_tree: (n) => `<rect x="16" y="102" width="4" height="8" fill="#a5784e"/><rect x="8" y="92" width="20" height="10" fill="${C.sageD}"/><rect x="10" y="82" width="16" height="10" fill="#7bae86"/><rect x="13" y="74" width="10" height="8" fill="${C.sageD}"/><rect x="17" y="70" width="2" height="4" fill="${C.butter}"/>${[[11, 96, C.coral], [22, 94, C.sky], [14, 86, C.butter], [21, 80, C.coral]].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="2" height="2" fill="${c}" class="${n ? "room-twinkle" : ""}"/>`).join("")}`,
    // furniture (right)
    decor_cabinet: () => `<rect x="104" y="50" width="52" height="3" fill="#8a86a6"/><rect x="112" y="42" width="3" height="8" fill="${C.sage}"/><rect x="116" y="40" width="3" height="10" fill="${C.coral}"/><rect x="120" y="43" width="3" height="7" fill="${C.lilac}"/><rect x="138" y="44" width="7" height="6" fill="${C.butter}"/><rect x="108" y="60" width="44" height="32" fill="#8a86a6"/><rect x="112" y="64" width="36" height="12" fill="#a6a1c4"/><rect x="112" y="78" width="17" height="12" fill="#a6a1c4"/><rect x="131" y="78" width="17" height="12" fill="#a6a1c4"/><rect x="115" y="66" width="11" height="8" fill="#e3c6c0"/><rect x="132" y="66" width="11" height="8" fill="#b9bdf0"/><rect x="104" y="92" width="52" height="4" fill="${INK}"/>`,
    decor_bed: () => `<rect x="110" y="66" width="44" height="22" fill="${C.peri}"/><rect x="114" y="62" width="14" height="8" fill="${C.cream}"/><rect x="110" y="74" width="44" height="14" fill="${C.periL}"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="${112 + i * 9}" y="76" width="4" height="10" fill="#c9ccf4"/>`).join("")}<rect x="108" y="58" width="4" height="34" fill="#8a86a6"/><rect x="108" y="88" width="48" height="4" fill="${INK}"/>`,
    decor_sofa: () => `<rect x="108" y="58" width="44" height="34" fill="#8a86a6"/><rect x="112" y="62" width="36" height="16" fill="#a6a1c4"/><rect x="104" y="70" width="8" height="22" fill="#6f6a8f"/><rect x="148" y="70" width="8" height="22" fill="#6f6a8f"/><rect x="116" y="76" width="12" height="10" fill="#e3c6c0"/><rect x="132" y="76" width="12" height="10" fill="#b9bdf0"/><rect x="104" y="92" width="52" height="4" fill="${INK}"/>`,
    decor_bookshelf: () => `<rect x="114" y="40" width="36" height="52" fill="#a58b78"/>` + [44, 59, 74].map((y) => `<rect x="117" y="${y}" width="30" height="12" fill="#7d6556"/>` + [0, 4, 8, 13, 17, 22].map((x, i) => `<rect x="${118 + x}" y="${y + 2 + (i % 2)}" width="3" height="${10 - (i % 2)}" fill="${[C.sky, C.butter, C.coral, C.sage, C.lilac, C.peach][i]}"/>`).join("")).join(""),
    // rugs (centre, under the pet)
    decor_rug: () => `<rect x="44" y="96" width="72" height="18" fill="${C.peri}"/>` + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<rect x="${48 + i * 9}" y="98" width="4" height="14" fill="#9aa0e6"/>`).join(""),
    decor_rug_round: () => `<ellipse cx="80" cy="105" rx="38" ry="10" fill="${C.sage}"/><ellipse cx="80" cy="105" rx="28" ry="7" fill="#b5d6bb"/><ellipse cx="80" cy="105" rx="16" ry="4" fill="${C.sage}"/>`,
    decor_rug_star: () => `<rect x="44" y="96" width="72" height="18" fill="${C.butter}"/><rect x="46" y="98" width="68" height="14" fill="#fbe7a6"/><rect x="58" y="101" width="3" height="8" fill="${C.butterD}"/><rect x="55.5" y="103.5" width="8" height="3" fill="${C.butterD}"/><rect x="99" y="101" width="3" height="8" fill="${C.butterD}"/><rect x="96.5" y="103.5" width="8" height="3" fill="${C.butterD}"/>`,
    // floor (front right)
    decor_sign_meow: () => `<rect x="124" y="100" width="28" height="12" fill="#8a86a6"/><rect x="124" y="106" width="28" height="6" fill="#6f6a8f"/><text x="138" y="105" font-family="monospace" font-size="4.2" text-anchor="middle" fill="${C.cream}" letter-spacing=".6">HELLO</text>`,
    decor_cushion: () => `<rect x="124" y="102" width="28" height="10" fill="${C.peach}"/><rect x="126" y="100" width="24" height="4" fill="#f8c2ad"/><rect x="137" y="104" width="2" height="2" fill="${C.peachD}"/>`,
    decor_toybox: () => `<rect x="124" y="96" width="28" height="16" fill="${C.butter}"/><rect x="124" y="96" width="28" height="4" fill="${C.butterD}"/><rect x="128" y="92" width="6" height="4" fill="${C.sky}"/><rect x="138" y="90" width="5" height="6" fill="${C.coral}"/><rect x="134" y="104" width="8" height="3" fill="${C.cream}"/>`,
    seasonal_snowman: () => `<rect x="130" y="100" width="16" height="12" fill="#ffffff"/><rect x="132" y="91" width="12" height="10" fill="#ffffff"/><rect x="135" y="94" width="1" height="1" fill="${INK}"/><rect x="140" y="94" width="1" height="1" fill="${INK}"/><rect x="137" y="96" width="3" height="1" fill="${C.peach}"/><rect x="131" y="100" width="14" height="2" fill="${C.coral}"/><rect x="132" y="87" width="12" height="4" fill="${INK}"/>`,
};
let roomSeq = 0;
/** Returns the room (without the pet) as SVG. The wall follows the colour theme. */
function renderRoom(room, night = false) {
    const r = { ...DEFAULT_ROOM };
    for (const k of ROOM_SLOTS) {
        const v = room?.[k];
        if (typeof v === "string" && ROOM[v])
            r[k] = v;
    }
    const id = `lqw${(roomSeq = (roomSeq + 1) % 1e6)}`;
    let s = `<defs><pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="6" height="12" fill="#ffffff" opacity=".35"/></pattern></defs>`;
    s += `<rect width="160" height="84" style="fill:${WALL}"/><rect width="160" height="84" fill="url(#${id})"/><rect y="80" width="160" height="4" style="fill:rgb(var(--edge))"/>`;
    s += `<rect y="84" width="160" height="36" fill="#eadfd6"/>` + [92, 101, 110].map((y) => `<rect y="${y}" width="160" height="1" fill="#dccdc1"/>`).join("") + [[30, 84], [88, 92], [52, 101], [120, 101], [16, 110], [100, 110]].map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="${y === 84 ? 8 : 9}" fill="#dccdc1"/>`).join("");
    if (!night)
        s += `<polygon points="20,64 60,64 112,120 52,120" fill="#fff6d8" opacity=".35"/>`; // sunbeam
    for (const k of ["window", "wall", "lamp", "furniture", "plant", "rug", "floor"])
        s += ROOM[r[k]](night);
    if (night)
        s += `<rect width="160" height="120" fill="#262250" opacity=".28"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" shape-rendering="crispEdges" class="lq-room${night ? " is-night" : ""}" aria-hidden="true">${s}</svg>`;
}
const THUMB_BOX = { window: "6 4 64 64", wall: "58 6 46 46", lamp: "84 0 44 34", plant: "0 64 40 50", furniture: "100 36 60 64", rug: "40 88 80 30", floor: "118 82 40 34" };
function slotOf(code) {
    if (/window/.test(code))
        return "window";
    if (/frame|poster|clock|garland|wreath/.test(code))
        return "wall";
    if (/lamp|lights|lantern/.test(code))
        return "lamp";
    if (/plant|cactus|sunflower|pumpkins|tree/.test(code))
        return "plant";
    if (/rug/.test(code))
        return "rug";
    if (/sign|cushion|toybox|snowman/.test(code))
        return "floor";
    return "furniture";
}
/** A cropped view of one room item, for shop and wardrobe cards. */
function renderDecorThumb(code) {
    const draw = ROOM[code];
    if (!draw)
        return null;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${THUMB_BOX[slotOf(code)]}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" aria-hidden="true"><rect x="-10" y="-10" width="180" height="140" style="fill:${WALL}"/><rect y="84" width="160" height="36" fill="#eadfd6"/>${draw(false)}</svg>`;
}

export { renderPet, renderRoom as renderRoomV1, renderItemIcon, renderDecorThumb, slotOf, moodFor, expressionForMood, bondLevelFor, bondTitle, OUTFITS, HATS, ACCESSORIES, ANIMAL_BREEDS, animalOf, BREED_TRAITS, TRICKS, DEFAULT_ROOM, ROOM_SLOTS, PAL, BREED_STYLE, ACTION_FACE };
