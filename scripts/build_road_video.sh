#!/usr/bin/env bash
# Concatena los clips de Kling (public/landing/raw/video/clip-N-vK.mp4) en el video del camino de la landing.
# Uso: scripts/build_road_video.sh clip-1-v1 clip-2-v1 clip-3-v1 clip-4-v1
# Salida: public/landing/road.mp4 (1920x1080), road-960.mp4, road-poster.webp
# GOP corto (-g 4) para que el scrub con el scroll busque rápido.
set -euo pipefail
cd "$(dirname "$0")/.."
RAW=public/landing/raw/${ROAD_DIR:-video2}
OUT=public/landing
inputs=(); filt=""
n=0
for c in "$@"; do
  inputs+=(-i "$RAW/$c.mp4")
  trim=""; [ $n -gt 0 ] && trim="trim=start_frame=1,setpts=PTS-STARTPTS,"  # el primer frame repite el último del clip anterior
  filt+="[$n:v]${trim}scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=24,setsar=1,format=yuv420p[v$n];"
  n=$((n+1))
done
cat=""; for ((k=0;k<n;k++)); do cat+="[v$k]"; done
filt+="${cat}concat=n=$n:v=1:a=0[out]"
ffmpeg -loglevel error -y "${inputs[@]}" -filter_complex "$filt" -map "[out]" -an -c:v libx264 -preset slow -crf 16 "$RAW/road-master.mp4"

ffmpeg -loglevel error -y -i "$RAW/road-master.mp4" -an -c:v libx264 -preset slow -crf 27 -profile:v high -pix_fmt yuv420p \
  -g 4 -keyint_min 4 -sc_threshold 0 -movflags +faststart "$OUT/road.mp4"
ffmpeg -loglevel error -y -i "$RAW/road-master.mp4" -an -vf scale=960:540 -c:v libx264 -preset slow -crf 27 -profile:v high -pix_fmt yuv420p \
  -g 4 -keyint_min 4 -sc_threshold 0 -movflags +faststart "$OUT/road-960.mp4"
ffmpeg -loglevel error -y -i "$RAW/road-master.mp4" -frames:v 1 -c:v libwebp -quality 80 "$OUT/road-poster.webp"
ls -la "$OUT"/road*
