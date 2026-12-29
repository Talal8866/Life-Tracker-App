export function vMore(ctx) {
  if (ctx.sub === "home" || !ctx.sub) return ctx.moreHub();
  return (
    ctx.subCard() +
    {
      learn: ctx.vLearn,
      money: ctx.vMoney,
      health: ctx.vHealth,
      set: function () {
        return ctx.vSet();
      },
    }[ctx.sub]()
  );
}
