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
/** The three animals a student can adopt (permanent identity): cats, dogs and rabbits only. */
const BREEDS = ["cat", "dog", "rabbit"];
/** Every look a pet can wear is one of the three animals. */
const SKINS = [...BREEDS];
const OUTFITS = ["outfit_bowtie", "outfit_scarf", "outfit_hoodie", "outfit_sweater", "outfit_raincoat", "outfit_overalls", "outfit_kimono", "outfit_cape", "outfit_astronaut", "seasonal_sweater_snow"];
const HATS = ["hat_cap", "hat_beanie", "hat_flowers", "hat_beret", "hat_party", "hat_straw", "hat_grad", "hat_wizard", "hat_crown", "seasonal_pumpkin", "seasonal_santa"];
const ACCESSORIES = ["acc_bell", "acc_glasses", "acc_flower", "acc_star", "acc_sunglasses", "acc_headphones", "acc_backpack", "acc_wings"];
const animalOf = (skin) => {
    const a = String(skin ?? "").split("_")[0];
    return BREEDS.includes(a) ? a : "cat";
};
const PAL = {
    cat: { fur: "#f2b36b", shade: "#e0974e", light: "#fff3df", inner: "#f6b9a6", mark: "#cf8240", line: "#5e4237", nose: "#f19c96" },
    dog: { fur: "#f4e4c9", shade: "#e6cfab", light: "#fffaf0", inner: "#e8a990", mark: "#b98657", line: "#56463b", nose: "#3d3a5c" },
    rabbit: { fur: "#f5f3fa", shade: "#dcd7ea", light: "#ffffff", inner: "#f2bccb", mark: "#c7c0dc", line: "#57506f", nose: "#f2a7b4" },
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
};
const INK = "#3b2c40";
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
    ell(g, 20, 17.5, s === "rabbit" ? 9.5 : 10.5, 8, p.fur);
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
    }
}
function ears(g, s, p) {
    const t = grid();
    if (s === "cat")
        rows(t, 10, 7, ["f....", "ff...", "fif..", "fiff.", "fiiff", "fiiif"], { f: p.fur, i: p.inner });
    else if (s === "rabbit")
        rows(t, 13, 0, [".ff.", "ffff", "fiif", "fiif", "fiif", "fiif", "fiif", "ffff", "ffff", ".ff."], { f: p.fur, i: p.inner });
    else if (s === "dog")
        rows(t, 7, 11, ["..mmm", ".mmmm", "mmmmm", "mmmm.", "mmmm.", "mmm..", ".mm.."], { m: p.mark });
    mirror(t);
    for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++)
            if (t[y][x])
                g[y][x] = t[y][x];
}
function body(g, s, p) {
    ell(g, 20, 29.5, 7.5, 6.5, p.fur);
    onFilled(g, (t) => ell(t, 20, 30.5, 4, 4.5, "x"), p.light);
    const foot = p.fur;
    rect(g, 14, 34, 4, 3, foot);
    rect(g, 22, 34, 4, 3, foot);
    if (s === "cat") {
        rect(g, 14, 36, 4, 1, p.light);
        rect(g, 22, 36, 4, 1, p.light);
    }
}
function tail(g, s, p) {
    if (s === "cat")
        rows(g, 26, 22, ["....mm", "...ffm", "...ff.", "..ff..", ".ff...", "ff....", "ff....", "fff...", ".fff..", "..ff.."], { f: p.fur, m: p.mark });
    else if (s === "dog")
        rows(g, 26, 24, ["..ff", ".fff", "ffff", "fff.", "ff.."], { f: p.fur });
    else if (s === "rabbit")
        ell(g, 28, 33, 2.6, 2.4, p.light);
}
function wavingPaw(g, s, p) {
    const c = p.fur;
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
    if (e !== "sleepy") {
        rect(t, 12, 20, 2, 1, BLUSH);
        rect(t, 26, 20, 2, 1, BLUSH);
    }
    {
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
        if (s === "cat") {
            px(t, 10, 21, p.line);
            px(t, 9, 22, p.line);
            px(t, 29, 21, p.line);
            px(t, 30, 22, p.line);
        }
        if (s === "rabbit") {
            px(t, 19, 23, WHITE);
            px(t, 20, 23, WHITE);
        }
    }
    const dy = 0;
    for (let y = 0; y < H - 1; y++)
        for (let x = 0; x < W; x++)
            if (t[y][x])
                px(g, x, y + dy, t[y][x]);
}
// ================================================================== wearables
function topOf(s) { return s === "rabbit" ? 10 : 9; }
function outfit(g, back, code, s) {
    const big = false;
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
    const dy = 0;
    const neckY = 25;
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
        const dy = 0, under = p.fur;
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

export { renderPet };
