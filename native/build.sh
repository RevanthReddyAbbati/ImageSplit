#!/usr/bin/env bash
# Rebuild the checked-in decoder only when updating the codecs. Requires Zig 0.14.1.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "${CODEC_BUILD_DIR:-$(mktemp -d)}"
fetch() {
  if [[ ! -f $1 ]]; then curl --fail --location --output "$1" "$2"; fi
  echo "$3  $1" | sha256sum --check
  tar xzf "$1"
}
fetch jpeg.tar.gz https://www.ijg.org/files/jpegsrc.v9f.tar.gz 04705c110cb2469caa79fb71fba3d7bf834914706e9641a4589485c1f832565b
fetch libpng.tar.gz https://codeload.github.com/pnggroup/libpng/tar.gz/refs/tags/v1.6.59 2540302a1844ad2b2b501977abecfa850f265f97b78f065a712ab4074a89f5b5
fetch zlib.tar.gz https://zlib.net/zlib-1.4.tar.gz 02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584
cp jpeg-9f/jconfig.txt jpeg-9f/jconfig.h
sed '/^#define PNG_\(SETJMP\|SIMPLIFIED\|STDIO\|CONSOLE_IO\)/d' libpng-1.6.59/scripts/pnglibconf.h.prebuilt > libpng-1.6.59/pnglibconf.h
zig cc -target wasm32-wasi -mexec-model=reactor -O3 -fno-sanitize=all -Wl,--strip-all \
  -Wl,--export=begin -Wl,--export=rows -Wl,--max-memory=67108864 \
  -Ijpeg-9f -Ilibpng-1.6.59 -Izlib-1.4 "$root/native/scanlines.c" \
  jpeg-9f/{jdapimin,jdapistd,jdarith,jdmaster,jdinput,jdmarker,jdhuff,jdmainct,jdcoefct,jdpostct,jddctmgr,jidctfst,jidctflt,jidctint,jdsample,jdcolor,jquant1,jquant2,jdmerge,jaricom,jcomapi,jutils,jerror,jmemmgr,jmemnobs}.c \
  libpng-1.6.59/{png,pngerror,pngget,pngmem,pngpread,pngread,pngrio,pngrtran,pngrutil,pngset,pngtrans}.c \
  zlib-1.4/{adler32,crc32,inffast,inflate,inftrees,zutil}.c -o "$root/src/scanlines.wasm"
