#!/usr/bin/env bash
# Run after `npx cap add android`. Patches the generated project:
#  1. minSdk 24 -> 26 (the health plugin requires 26)
#  2. adds the history-read permission the plugin does not declare
set -euo pipefail
python3 - <<'PY'
def patch(path, anchor, new):
    s = open(path, encoding="utf-8").read()
    assert s.count(anchor) == 1, "%s: anchor %r matched %d times" % (path, anchor, s.count(anchor))
    print("before:", anchor)
    open(path, "w", encoding="utf-8").write(s.replace(anchor, new))
    print("patched", path)

patch("android/variables.gradle", "minSdkVersion = 24", "minSdkVersion = 26")

perm = '<uses-permission android:name="android.permission.health.READ_HEALTH_DATA_HISTORY" />'
manifest = "android/app/src/main/AndroidManifest.xml"
assert perm not in open(manifest, encoding="utf-8").read(), "permission already present"
patch(manifest, "</manifest>", "    " + perm + "\n</manifest>")
PY
