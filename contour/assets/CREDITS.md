# Where these textures come from

All four materials are from **[Poly Haven](https://polyhaven.com)**, released under
**[CC0](https://creativecommons.org/publicdomain/zero/1.0/)** — public domain. They can be used
for anything, commercial included, and no credit is required. This file is here because crediting
is the decent thing to do, and because the next person to open this folder should know what they
are allowed to do with its contents.

| file | Poly Haven asset | used for |
|------|------------------|----------|
| `oak_*.jpg`    | [Oak Veneer 01](https://polyhaven.com/a/oak_veneer_01)                 | the board, "Wood" |
| `stone_*.jpg`  | [Grey Plaster 03](https://polyhaven.com/a/grey_plaster_03)             | the board, "Stone" |
| `walnut_*.jpg` | [Dark Wood](https://polyhaven.com/a/dark_wood)                         | the table, and the coffee table in "Room" |
| `wool_*.jpg`   | [Poly Wool Herringbone](https://polyhaven.com/a/poly_wool_herringbone) | the rug in "Room" |

Each material is three files:

* `_diff` — the colour.
* `_nor` — the normal map (OpenGL convention, which is the one WebGL wants).
* `_arm` — three maps packed into one image: ambient occlusion in red, roughness in green,
  metalness in blue. Three.js can read a different channel of the same texture for each, so this
  costs one download instead of three.

They were downloaded at 1K and re-encoded to 512x512 JPEG, which took the set from 8.2 MB to
572 KB. At 512 a board square is still sharper than any screen will show it, since one square is
about sixty pixels across.

Nothing else in Contour is a downloaded asset: the pieces, the starfield, the black hole and all
the effects are generated in code.
