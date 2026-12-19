#!/usr/bin/env bash
# Builds the Windows exes from dist/poe2-crafting-lab.html (run `node build.mjs` first).
# Needs: Go (cross-compiles to windows/amd64), llvm-rc, llvm-cvtres. No network.
set -euo pipefail
cd "$(dirname "$0")"
GO=${GO:-$(command -v go || echo /usr/local/go/bin/go)}
VER=$(node -p "require('../package.json').version")
BUILD=$(grep -o '"buildId":"[^"]*"' ../dist/poe2-crafting-lab.html | head -1 | cut -d'"' -f4)
DATE=$(date -u +%Y-%m-%d)
IFS=. read -r MA MI PA <<<"$VER"
rm -rf out obj && mkdir -p out obj setup/payload
sed -i -E "s/(assemblyIdentity type=\"win32\" name=\"PoE2CraftingLab.App\" version=\")[0-9.]+/\1$VER.0/" res/app.manifest

rc() { # $1=dir $2=description $3=original filename $4=internal name
  cat > obj/$4.rc <<RC
LANGUAGE 0x09, 0x01
1 ICON "res/app.ico"
1 24 "res/app.manifest"
1 VERSIONINFO
FILEVERSION $MA,$MI,$PA,0
PRODUCTVERSION $MA,$MI,$PA,0
FILEOS 0x40004
FILETYPE 0x1
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "PoE2 Crafting Lab (unofficial fan tool)"
      VALUE "FileDescription", "$2"
      VALUE "FileVersion", "$VER.0"
      VALUE "ProductName", "PoE2 Crafting Lab"
      VALUE "ProductVersion", "$VER"
      VALUE "InternalName", "$4"
      VALUE "OriginalFilename", "$3"
      VALUE "LegalCopyright", "Unofficial fan tool. Path of Exile is a trademark of Grinding Gear Games."
      VALUE "Comments", "Build $BUILD, $DATE. Not code-signed."
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x409, 1200
  END
END
RC
  llvm-rc -no-preprocess /C 65001 /FO obj/$4.res obj/$4.rc
  llvm-cvtres /machine:x64 /out:$1/rsrc_windows_amd64.syso obj/$4.res >/dev/null
}

rc launcher "PoE2 Crafting Lab - Path of Exile 2 crafting assistant" "PoE2 Crafting Lab.exe" launcher
rc setup "PoE2 Crafting Lab Setup" "PoE2-Crafting-Lab-Setup.exe" setup

cp ../dist/poe2-crafting-lab.html launcher/app.html
FLAGS="-s -w -H windowsgui -X main.version=$VER -X main.build=$BUILD"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 "$GO" build -trimpath -ldflags "$FLAGS" -o out/PoE2-Crafting-Lab-Portable.exe ./launcher
# Optional Authenticode signing (docs/CODE-SIGNING.md): PCL_SIGN_CMD is run with the path of each EXE and must sign it in
# place, e.g. PCL_SIGN_CMD='osslsigncode-wrapper.sh'. The launcher is signed before it goes into the installer.
sign() { if [ -n "${PCL_SIGN_CMD:-}" ]; then echo "signing $1"; $PCL_SIGN_CMD "$1"; fi; }
sign out/PoE2-Crafting-Lab-Portable.exe
cp out/PoE2-Crafting-Lab-Portable.exe setup/payload/launcher.exe
cp res/README-uk.txt res/README-en.txt setup/payload/
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 "$GO" build -trimpath -ldflags "$FLAGS" -o out/PoE2-Crafting-Lab-Setup.exe ./setup
sign out/PoE2-Crafting-Lab-Setup.exe
cp res/README-uk.txt out/README-uk.txt; cp res/README-en.txt out/README-en.txt
(cd out && sha256sum *.exe > SHA256SUMS.txt)
# Signed update manifest for the in-app updater (GitHub release v$VER). The private key is read from outside the
# project (PCL_RELEASE_KEY, default ../../release-keys/...) and is never copied into out/, the EXEs or the source archive.
KEY=${PCL_RELEASE_KEY:-$(cd ../.. && pwd)/release-keys/poe2-crafting-lab-release.key}
rm -f out/latest.json
if [ -f "$KEY" ]; then
  node -e "const r=require('../package.json').releaseNotes[0]; require('fs').writeFileSync('obj/notes.json', JSON.stringify({uk:r.uk,en:r.en}))"
  "$GO" run ./cmd/pcl-release sign -key "$KEY" -version "$VER" -setup out/PoE2-Crafting-Lab-Setup.exe -portable out/PoE2-Crafting-Lab-Portable.exe \
    -repo 2klight/POE2-Crafting-Lab -notes obj/notes.json -out out/latest.json
  "$GO" run ./cmd/pcl-release verify -in out/latest.json   # must verify with the key built into the app
else
  echo "no release key ($KEY): out/latest.json not created — the build cannot be published as an update"
fi
ls -la out
