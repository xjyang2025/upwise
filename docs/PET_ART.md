# Pet and room artwork

Some pictures in `client/public/art/` were cut from image sheets supplied by the project owner on 23 December 2026.
Others were drawn for this project to go with them.

**The rights to the supplied images have not been confirmed.** Before the app is opened to students, check who made each
sheet and that its licence allows use in a public web app. This repository is public, so the check covers it too.

| Supplied | Drawn for Upwise |
| --- | --- |
| 10 pets: ginger tabby, tuxedo, calico, Siamese and grey cats; golden retriever, corgi, dalmatian, collie and French bulldog (`pet/`) | Pet moods: blinks, happy, sad and ill faces |
| Bookcase, tea table and sunny window (`room/`) | Walls, floors, other windows, seats, tables, rugs, lamps, pictures, the kennel, jump hoop, ball box, hanging lantern and floor toys |
| Pixel scratching posts, towers, carrier, rose cottage, fountain and tray; wooden pet furniture; potted and hanging plants | Clinic things (`care/`) |
| Food, toys and wearables (`food/`, `toy/`, `wear/`) | The Upwise owl (`client/src/brand/logo.js`) |

Sheets that carry an artist's name or show a known character were left out.

## Stickers

`client/public/art/sticker/` holds pictures cut from the image sheets the project owner supplied: study icons, a ribbon badge, an hourglass and a speech bubble, potted plants, a smiling face and a blank paper label. The waving cats come from `wave/`. The background was removed and a white edge added; nothing was redrawn.
**Who made these sheets, and whether they may be used in a public app, is not known.** Check before opening the app to students.

Left out: anything signed, watermarked or credited to an artist, film, game and brand characters, and photo cut-outs.
Use them with `Sticker` in `client/src/components/Scenery.tsx`. They belong on empty pages, results and the headings of student pages; tutor and administrator work pages stay plain.
`praise()` picks the one shown beside a mark. A low mark gets a plant, never a sad face. Text goes on `PaperLabel` as real text, so it can be translated.

## The room

- One flat, front-on room for every pet: 192 by 112 room pixels, saved at 8 times that size. Nothing is isometric.
- Cats and dogs share the room. Most furniture suits both; the pieces for one animal are marked in the catalogue (see below).
- `client/src/lib/pet-art.ts` holds each picture's size, and where a cap, collar, badge or bow sits on each pet.
- `RoomStage` in `client/src/components/Pet.tsx` holds where each spot is. The spots are `ROOM_SLOTS` in `server/src/services/catalog.ts`.

## The shop

Everything students can own is in `server/src/services/catalog.json`.

- `"for": "cat"` or `"for": "dog"` marks an item for one animal. Owners of the other animal don't see it and can't buy it. The animal is chosen at adoption and never changes; other breeds of it can be bought.
- `"retired": true` takes an item off sale for good. Don't delete it: students who own one keep it and can still use it.
- Items with price 0 are the free starter pieces. They are given to every pet and aren't listed in the shop. Both animals get the same ones.
- Windows and pictures, Furniture, Plants and lanterns, and Pet corner sell at most 15 items each (`server/tests/shop.test.ts` checks this). Leave out dark, blurry or off-style pictures.
- The satin bow and heart button (`wear/`) were cut from sheets supplied on 25 December 2026 and put on a clean pixel grid. The fish, bone biscuit, steak, tennis ball and yarn ball were sharpened the same way. The rights to them are not confirmed either.

To replace a picture, save a `.webp` with the same name and proportions. After changing the logo, run `node scripts/icons.mjs` to make the icons again.
