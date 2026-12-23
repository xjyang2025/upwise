# Pet and home artwork

The pets, rooms, furniture, plants, food and toys in `client/public/art/` were cut out of image sheets supplied by the
project owner on 23 December 2026. They were not drawn for this project.

**The rights to these images have not been confirmed.** Before the app is opened to students, check who made each sheet
and that its licence allows use in a public web app. This repository is public, so the check covers the repository too.

- Sheets that carry an artist's name, or that show a known character, were left out.
- 10 pets: ginger tabby, tuxedo, calico, Siamese and grey cats; golden retriever, corgi, dalmatian, collie and French bulldog.
- Rooms: one beige bedroom, a brown (oak) kitchen used by default and a pink (rose) kitchen sold in the shop.
- Blinks and open mouths (`pet/*-eyes.webp`, `pet/*-mouth.webp`) are small patches made from the same pictures. Movement is CSS.
- `client/src/lib/pet-art.ts` holds each picture's size and where a cap, collar, badge or bow sits on each pet.

To replace a picture, save a `.webp` with the same name and proportions. To remove an item from the shop, delete it from
`server/src/services/catalog.json`.
