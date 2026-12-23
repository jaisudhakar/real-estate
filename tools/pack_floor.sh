#!/bin/bash
# <dir with plan.glb + npy lightmaps> : shrink the open-floor models for the web
cd "$(dirname "$0")/.."; mkdir -p public/assets/floors
for p in residence penthouse; do [ -f "$1/$p.glb" ] || continue
  G="npx gltf-transform"; $G resize "$1/$p.glb" "$1/$p.1.glb" --width 512 --height 512 >/dev/null && $G webp "$1/$p.1.glb" "$1/$p.2.glb" --quality 80 >/dev/null && $G meshopt "$1/$p.2.glb" "public/assets/floors/$p.glb" --level medium >/dev/null; ls -la public/assets/floors/$p.glb; done
