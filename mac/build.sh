#!/bin/zsh
# สร้าง Kopikabu.app แล้วติดตั้งลง /Applications   ใช้: zsh mac/build.sh
# ทดสอบโดยไม่ติดตั้ง: zsh mac/build.sh --check <โฟลเดอร์>
set -e
cd "${0:A:h}"
T=$(mktemp -d); A="$T/Kopikabu.app"; ID=app.kopikabu.mac; FLAGS=()
[[ $1 == --check ]] && { ID=app.kopikabu.check; FLAGS=(-D CHECK) }
mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources" "$T/i.iconset"
swiftc -O -swift-version 5 -target arm64-apple-macos14 $FLAGS Kopikabu.swift -o "$A/Contents/MacOS/Kopikabu"
for s in 16 32 128 256 512; do
  sips -z $s $s icon.png --out "$T/i.iconset/icon_${s}x$s.png" >/dev/null
  sips -z $((s*2)) $((s*2)) icon.png --out "$T/i.iconset/icon_${s}x$s@2x.png" >/dev/null
done
iconutil -c icns "$T/i.iconset" -o "$A/Contents/Resources/icon.icns"
cat > "$A/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$ID</string>
<key>CFBundleName</key><string>Kopikabu</string>
<key>CFBundleExecutable</key><string>Kopikabu</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleDevelopmentRegion</key><string>th</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSApplicationCategoryType</key><string>public.app-category.finance</string>
<key>NSHighResolutionCapable</key><true/>
<key>WKAppBoundDomains</key><array><string>stock-cost-book.vercel.app</string></array>
</dict></plist>
P
codesign --force --sign - "$A"
if [[ $1 == --check ]]; then rm -rf "$2/Kopikabu.app"; mv "$A" "$2/"; echo "$2/Kopikabu.app"
else rm -rf /Applications/Kopikabu.app; mv "$A" /Applications/; echo "ติดตั้งที่ /Applications/Kopikabu.app"; fi
rm -rf "$T"
