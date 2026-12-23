# Solstice Residences

A real-time 3D website for two residential towers on a golf course. Turn the building, open any of its 33 homes, step inside and look round, at any hour from 3:30 to 10 in the evening.

**Solstice, its homes, sizes and availability are invented.** Replace them before using this for a real property (see below). The booking form checks what is typed but sends nothing.

## Run it

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

```bash
npm run preview
```

The last command shows the built version, which loads faster than `npm run dev`. The build lands in `dist/` and is plain static files: any web host will serve it.

## What is in it

| View | What happens |
|---|---|
| Towers | Drag to turn, scroll or pinch to zoom, point at a floor for its card, click to open it. "Choose a floor" lists all 33 |
| Open floor | The storeys above lift away and the furnished plan appears, with a numbered dot in every room |
| Room | A 360° room with the live city outside its windows. Walk on through the markers, the room buttons or the arrows |
| Arrival | Lobby entrance, fountain court and covered drive |

The slider moves one clock that drives the sky, sun, lamps, city windows and room light together.

Keys: arrows look round, `1` to `5` enter a room, `[` and `]` change room, `Esc` goes back.

## Speed

The towers appear first; furniture, cars and rooms follow in the background. The site measures the machine it runs on and picks the sharpness it can keep up with (`src/world/quality.ts`). Add `?q=0`, `?q=1` or `?q=2` to the address to see it as no graphics card, a normal laptop or a strong one would.

If it is still slow, check that hardware acceleration is on in the browser settings.

## Make it yours

- **Homes, names, sizes, status:** `src/data/residences.ts`
- **Rooms and measurements:** `src/data/plans.json`, the one source for both the website and the renders
- **Logo:** `src/ui/logo.ts` (the intro animation uses its parts) and `public/favicon.svg`
- **Colours and type:** the variables at the top of `src/ui/style.css`
- **Real bookings:** `f.onsubmit` in `src/ui/booking.ts` is where a request would be sent

## How the pictures are made

Everything in `public/assets` comes from the scripts in `tools/`. You only need them to change a room, a tree or the sky.

- `floors.py` builds both furnished floors in Blender (`bpy`), renders the 360° rooms with lamps, sky and sun as separate layers, and bakes the light for the open floor
- `pack_rooms.py`, `pack_light.py`, `pack_floor.sh`, `atlas.py` shrink the results for the web
- `sky.py`, `land.py`, `trees.py`, `textures.py` make the skies, golf course, trees and surfaces

Keeping the light layers apart is what lets a room show every hour, not just the ones that were rendered.

## Credits

Structure and ideas follow [resort-3d-website-showcase](https://github.com/alagappan567/resort-3d-website-showcase); the code, models, renders and brand here are new. Third-party models are listed in [CREDITS.md](CREDITS.md).
