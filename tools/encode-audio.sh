#!/bin/bash
# Rebuilds public/assets/audio from the original downloads: trims, levels and encodes
# every sound to .ogg + .mp3. Needs ffmpeg (with libvorbis and libmp3lame) and python3.
#
#   bash tools/encode-audio.sh            # run from the repo root
#
# The originals are not in git. They live in audio-candidates/sources/: the files named
# below, plus Kenney's Interface Sounds and Impact Sounds packs (Audio/*.ogg) in
# kenney-interface/ and kenney-impact/. Where each one came from is in CREDITS.md.
#
# Levelling: every one-shot sound is set to the same loudness (its loudest 100 ms,
# K-weighted, at -16); footsteps sit at -21 because they play constantly. Loops and
# music are levelled by long-term loudness (LUFS). A limiter keeps peaks under -2 dBFS.
# The few deliberate differences in volume live in code, in MIX in src/audio.ts.
set -e
SRC=${1:-audio-candidates/sources}; KIF=${2:-$SRC/kenney-interface}; KIM=${3:-$SRC/kenney-impact}; OUT=${4:-public/assets/audio}
mkdir -p "$OUT"
TRIM_HEAD="silenceremove=start_periods=1:start_threshold=-50dB"
TRIM_TAIL="areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
lufs() { ffmpeg -hide_banner -i "$1" -af "$2,ebur128" -f null - 2>&1 | grep -E '^\s+I:' | tail -1 | awk '{print $2}'; }
# Loudness of a one-shot: the loudest 100 ms, K-weighted (roughly how loud it sounds).
# LUFS averages over 400 ms, which reads short clicks and steps as far too quiet.
l100() { ffmpeg -hide_banner -nostats -i "$1" -af "$2,aresample=44100,highpass=f=60,treble=g=4:f=1500,asetnsamples=n=4410:p=0,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-" -f null - 2>/dev/null | grep -o 'RMS_level=-\?[0-9.]*' | cut -d= -f2 | sort -g | tail -1; }
SFX_TARGET=-16
# sfx NAME INPUT FILTERS CHANNELS: level every one-shot to the same loudness, then keep peaks under -2 dBFS
sfx() {
  local n=$1 in=$2 f=$3 ch=${4:-1} target=${5:-$SFX_TARGET}
  # pass 1: trim and downmix to the final channel count (stereo folded to mono gets ~3 dB louder), then measure
  local tmp=$(mktemp --suffix=.wav)
  ffmpeg -hide_banner -loglevel error -y -i "$in" -af "$f" -ac $ch -ar 44100 -c:a pcm_f32le "$tmp"
  local g=$(python3 -I -c "print($target - ($(l100 "$tmp" "anull")))")
  for ext in ogg mp3; do
    local codec; [ $ext = ogg ] && codec="-c:a libvorbis -q:a 5" || codec="-c:a libmp3lame -q:a 3"
    ffmpeg -hide_banner -loglevel error -y -i "$tmp" -af "volume=${g}dB,alimiter=limit=0.79:attack=1:release=40:level=disabled" $codec "$OUT/$n.$ext"
  done
  rm -f "$tmp"
}
# bed NAME INPUT TARGET_LUFS CHANNELS: a file that already loops (no crossfade), levelled by long-term loudness
bed() {
  local n=$1 in=$2 t=$3 ch=$4
  local i=$(lufs "$in" "anull"); local g=$(python3 -I -c "print($t - ($i))")
  for ext in ogg mp3; do
    local codec; [ $ext = ogg ] && codec="-c:a libvorbis -q:a 4" || codec="-c:a libmp3lame -q:a 4"
    ffmpeg -hide_banner -loglevel error -y -i "$in" -af "volume=${g}dB,alimiter=limit=0.79:level=disabled" -ac $ch -ar 44100 $codec "$OUT/$n.$ext"
  done
}
# loop NAME INPUT XFADE_SECONDS TARGET_LUFS: crossfade the tail into the head so it loops without a seam
loopbed() {
  local n=$1 in=$2 x=$3 t=$4
  local i=$(lufs "$in" "anull"); local g=$(python3 -I -c "print($t - ($i))")
  for ext in ogg mp3; do
    local codec; [ $ext = ogg ] && codec="-c:a libvorbis -q:a 4" || codec="-c:a libmp3lame -q:a 4"
    ffmpeg -hide_banner -loglevel error -y -i "$in" -filter_complex "[0]asplit[a][b];[a]atrim=start=$x,asetpts=N/SR/TB[body];[b]atrim=0:$x,asetpts=N/SR/TB[head];[body][head]acrossfade=d=$x:c1=tri:c2=tri,volume=${g}dB,alimiter=limit=0.79:level=disabled" -ar 44100 $codec "$OUT/$n.$ext"
  done
}
music() {
  local n=$1 in=$2
  local i=$(lufs "$in" "anull"); local g=$(python3 -I -c "print(-18 - ($i))")
  ffmpeg -hide_banner -loglevel error -y -i "$in" -af "volume=${g}dB,alimiter=limit=0.79:level=disabled" -ar 44100 -ac 2 -c:a libvorbis -q:a 3 "$OUT/music_$n.ogg"
  ffmpeg -hide_banner -loglevel error -y -i "$in" -af "volume=${g}dB,alimiter=limit=0.79:level=disabled" -ar 44100 -ac 2 -c:a libmp3lame -q:a 5 "$OUT/music_$n.mp3"
}
CUT() { echo "atrim=$1:$2,asetpts=N/SR/TB,afade=t=out:st=$(python3 -I -c "print(max(0,$2-$1-$3))"):d=$3"; }
# Every one-shot is levelled to -16 (loudest 100 ms). Footsteps sit lower, at -21: they play all the time.
# --- sound effects (approved picks)
sfx step         "$SRC/step.mp3"         "$TRIM_HEAD,$(CUT 0 0.075 0.03)" 1 -21  # first hit only: the file has a second, toe hit at 80 ms
sfx slide_drawer "$SRC/slide_drawer.mp3" "$TRIM_HEAD,$(CUT 0 0.45 0.2)"
sfx slide_chest  "$SRC/slide_chest.mp3"  "$TRIM_HEAD,$(CUT 0 0.5 0.25)"
sfx slide_stone  "$SRC/slide_stone.mp3"  "$TRIM_HEAD,$(CUT 0 0.5 0.25)"
# undo: the drawer slide played backwards (derived from the approved CC0 sound)
sfx undo         "$SRC/slide_drawer.mp3" "$TRIM_HEAD,$(CUT 0 0.45 0.05),areverse,afade=t=in:d=0.08"
sfx thud         "$SRC/thud.mp3"         "$TRIM_HEAD,$TRIM_TAIL"
sfx heartbeat    "$SRC/heartbeat.mp3"    "anull"
sfx shard        "$SRC/shard.mp3"        "$TRIM_HEAD,$TRIM_TAIL"
sfx chime        "$SRC/chime.mp3"        "$TRIM_HEAD,$TRIM_TAIL" 2
sfx door_creak   "$SRC/door_creak.mp3"   "$TRIM_HEAD,$TRIM_TAIL"
sfx phone        "$SRC/phone.mp3"        "$TRIM_HEAD,$(CUT 0 4.4 0.15)"
sfx unlock       "$SRC/unlock.mp3"       "$TRIM_HEAD,$TRIM_TAIL"
sfx keys         "$SRC/keys.mp3"         "$TRIM_HEAD,$TRIM_TAIL"
sfx thunder      "$SRC/thunder.mp3"      "$TRIM_HEAD,afade=t=out:st=8:d=2" 2
sfx match        "$SRC/match.mp3"        "$TRIM_HEAD,$TRIM_TAIL"
sfx windup       "$SRC/windup.mp3"       "$TRIM_HEAD,$TRIM_TAIL"
sfx whoosh       "$SRC/whoosh.mp3"       "$TRIM_HEAD,$(CUT 0 0.32 0.12)"
sfx click        "$SRC/click.mp3"        "$TRIM_HEAD,$TRIM_TAIL"
bed clock "$SRC/clock.wav" -30 2
# --- Kenney packs (approved packs; individual sounds picked for UI and top-down steps)
for i in 0 1 2 3 4; do sfx step_carpet_$i "$KIM/footstep_carpet_00$i.ogg" "anull" 1 -21; done
sfx bump         "$KIM/impactWood_light_002.ogg" "anull"
sfx land         "$KIM/impactSoft_medium_001.ogg" "anull"
sfx confirm      "$KIF/confirmation_002.ogg" "anull"
sfx back         "$KIF/back_002.ogg" "anull"
sfx toggle       "$KIF/toggle_002.ogg" "anull"
# --- ambience beds, seamless loops
loopbed amb_rain     "$SRC/rain.mp3"     2 -26
loopbed amb_crickets "$SRC/crickets.mp3" 2 -30
# --- music
music happy_lullaby        "$SRC/happy_lullaby.mp3"
music lullaby              "$SRC/lullaby.mp3"
music endless_moons        "$SRC/endless_moons.ogg"
music strange_reality_warp "$SRC/strange_reality_warp.ogg"
music spooky_waltz         "$SRC/spooky_waltz.ogg"
music insistent            "$SRC/insistent.ogg"
music sad_tune             "$SRC/sad_tune.ogg"
