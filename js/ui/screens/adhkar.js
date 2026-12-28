/** Counter cards for one adhkar list ("m" or "e") on day k, shown inside Log > Faith. */
export function adhkarPanel(ctx, l, k) {
  var L = ctx.ADK[l],
    c = (ctx.D(k).ak || {})[l] || [];
  var h =
    '<div class="akp" style="--akfs:' +
    ctx.AKF +
    'px">' +
    '<div class="akp-t"><button class="btn alt" data-a="akfs" data-i="-2" aria-label="Smaller text">A−</button><button class="btn alt" data-a="akfs" data-i="2" aria-label="Larger text">A+</button></div>' +
    L.map(function (x, j) {
      var v = c[j] || 0,
        done = v >= x[2];
      return (
        '<div class="akc' +
        (done ? " done" : "") +
        '"><button class="akm" data-a="akc" data-i="' +
        j +
        '" data-k="' +
        l +
        '" aria-label="Count"><div class="ar" lang="ar" dir="rtl">' +
        x[0] +
        "</div><small>" +
        ctx.esc(x[1]) +
        '</small></button><div class="akf"><b class="' +
        (done ? "ok" : "") +
        '">' +
        (done ? "\u2713 " : "") +
        v +
        " / " +
        x[2] +
        '</b><span class="acts">' +
        (x[2] >= 10 && !done
          ? '<button class="btn alt" data-a="akc" data-s="10" data-i="' +
            j +
            '" data-k="' +
            l +
            '">+10</button>'
          : "") +
        '<button class="del" data-a="akr" data-i="' +
        j +
        '" data-k="' +
        l +
        '" aria-label="Reset this card">\u21BA</button></span></div></div>'
      );
    }).join("") +
    "</div>";
  return h.replace(/<\/div>$/, '<p class="note">Arabic typed from memory. Verify before relying on it.</p><button class="btn alt akp-x" data-a="akopen" data-i="' + l + '">Close</button></div>');
}
