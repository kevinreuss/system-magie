#!/usr/bin/env bash
# Erzeugt aus den Originalmodellen (animals/meshy-ai/modelle, bleiben unverändert)
# kleine, schnell ladbare Versionen in animals/meshy-ai/optimiert, die die App lädt.
# Aufruf: npm run optimize:animals
#
# 1. Texturen auf höchstens 2048 px verkleinern, als WebP (Qualität 90) speichern.
# 2. Geometrie vereinfachen: höchstens 15 % der Punkte behalten, aber nur solange
#    die Abweichung unter 0,05 % der Modellgröße bleibt (schützt die Form).
# 3. Geometrie mit Meshopt komprimieren (Three.js: MeshoptDecoder).
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=animals/meshy-ai/modelle
OUT=animals/meshy-ai/optimiert
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$OUT"

for input in "$SRC"/*.glb; do
  name=$(basename "$input")
  echo "== $name"
  npx gltf-transform resize "$input" "$TMP/1-$name" --width 2048 --height 2048
  npx gltf-transform webp "$TMP/1-$name" "$TMP/2-$name" --quality 90
  npx gltf-transform optimize "$TMP/2-$name" "$OUT/$name" \
    --compress meshopt --texture-compress false \
    --simplify-ratio 0.15 --simplify-error 0.0005
done
ls -lh "$OUT"
