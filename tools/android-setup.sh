#!/usr/bin/env bash
# Run after `npx cap add android`. Adds the one permission the plugin does not declare.
set -euo pipefail
python3 - <<'PY'
p = "android/app/src/main/AndroidManifest.xml"
s = open(p, encoding="utf-8").read()
perm = '<uses-permission android:name="android.permission.health.READ_HEALTH_DATA_HISTORY" />'
anchor = "</manifest>"
assert s.count(anchor) == 1, "manifest anchor count: %d" % s.count(anchor)
assert perm not in s, "permission already present"
s = s.replace(anchor, "    " + perm + "\n" + anchor)
open(p, "w", encoding="utf-8").write(s)
print("patched", p)
PY
