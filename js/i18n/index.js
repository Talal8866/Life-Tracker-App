import { tr } from "./ar.js";

/* Translates rendered text in place and remembers the English, so switching needs no reload. */
var ATTR = ["placeholder", "aria-label", "title"];
var seen = new WeakMap();
var lang = "";

function read() {
  try {
    var s = JSON.parse(localStorage.getItem("tracker-v1") || "{}");
    return s.ui && s.ui.lang === "en" ? "en" : "ar";
  } catch (e) { return "ar"; }
}
function skip(el) {
  return !el || el.closest("script,style,textarea,[data-noi18n]") ||
    (location.hash === "#learn" && el.closest("#view"));
}
/* Returns the string to show for `cur`, or `cur` when nothing changes. */
function pick(node, key, cur) {
  var all = seen.get(node), r;
  if (!all) seen.set(node, (all = {}));
  r = all[key];
  if (!r || cur !== r.out) r = all[key] = { en: cur, out: cur };
  r.out = lang === "ar" ? tr(r.en) : r.en;
  return r.out;
}
function text(n) {
  var p = n.parentElement;
  if (skip(p)) return;
  if (p.tagName === "OPTION" && !p.hasAttribute("value")) p.setAttribute("value", p.value);
  var v = pick(n, "t", n.data);
  if (v !== n.data) n.data = v;
}
function attrs(el) {
  if (el.tagName !== "TEXTAREA" && skip(el)) return;
  ATTR.forEach(function (a) {
    var cur = el.getAttribute(a);
    if (cur === null) return;
    var v = pick(el, a, cur);
    if (v !== cur) el.setAttribute(a, v);
  });
}
function walk(root) {
  if (root.nodeType === 3) return text(root);
  if (root.nodeType !== 1) return;
  attrs(root);
  var w = document.createTreeWalker(root, 5), n;
  while ((n = w.nextNode())) (n.nodeType === 3 ? text : attrs)(n);
}
function sync() {
  var next = read();
  if (next === lang) return false;
  lang = next;
  var h = document.documentElement;
  h.lang = lang;
  h.dir = lang === "ar" ? "rtl" : "ltr";
  document.title = lang === "ar" ? "متتبّع الحياة" : "Life tracker";
  walk(document.body);
  return true;
}
export function startI18n() {
  sync();
  new MutationObserver(function (list) {
    if (sync()) return;
    list.forEach(function (m) {
      if (m.type === "childList") m.addedNodes.forEach(walk);
      else if (m.type === "characterData") text(m.target);
      else attrs(m.target);
    });
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
