#!/bin/sh
# Builds dist/flwrs-kiosk.apk with the Android SDK's command-line tools (no
# Gradle): aapt2, javac, d8, zipalign, apksigner. Needs ANDROID_HOME (or the
# SDK at ~/Library/Android/sdk), a build-tools release and an android-*
# platform (any recent one: the app needs nothing past API 23), and a JDK.
# Signed with a key made on first use in .keystore/ (gitignored): keep it,
# an update must be signed with the same key.
set -eu
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
JAR=$(ls -d "$SDK"/platforms/android-*/android.jar | sort -V | tail -1)
VERSION_CODE=3
VERSION_NAME=0.2.0

rm -rf build && mkdir -p build/classes build/dex dist
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest AndroidManifest.xml \
  --min-sdk-version 23 --target-sdk-version 30 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"
javac -Xlint:-options --release 11 -classpath "$JAR" -d build/classes $(find src -name '*.java')
"$BT/d8" --release --min-api 23 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
cp build/base.apk build/unsigned.apk
(cd build/dex && zip -q -j ../unsigned.apk classes.dex)
"$BT/zipalign" -f -p 4 build/unsigned.apk build/aligned.apk

if [ ! -f .keystore/kiosk.jks ]; then
  mkdir -p .keystore
  keytool -genkeypair -keystore .keystore/kiosk.jks -storepass kiosk-local -keypass kiosk-local \
    -alias kiosk -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=flwrs kiosk" >/dev/null
fi
"$BT/apksigner" sign --ks .keystore/kiosk.jks --ks-pass pass:kiosk-local --ks-key-alias kiosk \
  --out dist/flwrs-kiosk.apk build/aligned.apk
"$BT/apksigner" verify dist/flwrs-kiosk.apk
echo "dist/flwrs-kiosk.apk"
