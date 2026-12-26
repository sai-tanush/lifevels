/**
 * Level stair: six rounded blocks ascend from E at the near foot to S at the
 * far top. Each top carries as many pips as its rank, 1 to 6. The pointer's x
 * picks the nearest step by its resting top centre; a small pawn climbs the
 * stair to it on the 700ms lift curve, the chosen block and its pips take the
 * bright stroke, and the read-out names the rank. The slider sets the pawn's
 * hover height above the step.
 */
const {
  Cam, circ, facing, fit, flatDot, hull, mk, open, place, pointer, poly, prism,
  proj, register, rings, run, solid, put, tset, tdone, tval, tween,
  disposer,
} = HL;

const RANKS = ["E", "D", "C", "B", "A", "S"];
const N = 6, W = 30, D = 36, PITCH = 32, H0 = 12, RISE = 16;
const FOOT = 5.2, NECK = 3.2, BODY = 13, HEAD = 3.8;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let lift = value, base = -1;

  const C = Cam(45, 0.5, 1.38);
  const fitPts = [[0, -5 * PITCH, H0 + 5 * RISE + 12 + 24]];
  for (let i = 0; i < N; i++) {
    const yc = -i * PITCH, h = H0 + i * RISE;
    for (const x of [-W / 2, W / 2]) for (const y of [yc - D / 2, yc + D / 2]) fitPts.push([x, y, 0], [x, y, h]);
  }
  for (const x of [-22, 22]) for (const y of [-5 * PITCH - D / 2 - 8, D / 2 + 8]) fitPts.push([x, y, -5], [x, y, 0]);
  fit(C, fitPts, 200, 160);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  // A low plinth grounds the six blocks.
  const [pr, pi] = rings(-22, -5 * PITCH - D / 2 - 8, 22, D / 2 + 8, 8, 1.6);
  put(solid(g), prism(P, front, pr, pi, -5, 0));

  // Paint the far (S) block first and the near (E) block last.
  const blocks = [];
  for (let i = N - 1; i >= 0; i--) {
    const yc = -i * PITCH, h = H0 + i * RISE;
    const el = solid(g);
    const [ring, inner] = rings(-W / 2, yc - D / 2, W / 2, yc + D / 2, 3, 1.1);
    put(el, prism(P, front, ring, inner, 0, h));
    const pips = [];
    for (let k = 0; k < i + 1; k++) {
      const dot = flatDot(el.g, C, 1.25, "dot m");
      place(dot, P((k - i / 2) * 4.2, yc + 7, h));
      pips.push(dot);
    }
    blocks[i] = { el, pips, h };
  }

  // The climber: a tapered pawn with a round head, resting on the selected step.
  const mark = mk("g", {}, g);
  const body = solid(mark);
  body.sil.classList.add("hi");
  const head = mk("ellipse", { rx: HEAD * C.S, ry: HEAD * C.S, class: "dot" }, mark);
  const footRing = circ(FOOT, 16), neckRing = circ(NECK, 16);
  const creaseRing = run(neckRing, front);

  function drawClimber(a) {
    const yc = -a * PITCH, z = H0 + a * RISE + lift;
    const foot = footRing.map((q) => P(q.u, q.v + yc, z));
    const neck = neckRing.map((q) => P(q.u, q.v + yc, z + BODY));
    const crease = creaseRing.map((q) => P(q.u, q.v + yc, z + BODY));
    put(body, { sil: poly(hull(foot.concat(neck))), crease: open(crease) });
    place(head, P(0, yc, z + BODY + HEAD * 0.85));
  }

  // Resting top centres: the hit test reads these fixed screen x values.
  const centres = blocks.map((_, i) => P(0, -i * PITCH, blocks[i].h)[0]);

  function hit([x]) {
    let best = 0, near = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.abs(x - centres[i]);
      if (d < near) { near = d; best = i; }
    }
    return best;
  }

  const tw = tween(0);
  let act = null, shown = 0;

  function paint() {
    blocks.forEach((b, i) => {
      b.el.sil.classList.toggle("hi", i === shown);
      for (const dot of b.pips) dot.classList.toggle("m", i !== shown);
    });
    read.textContent = act < 0 ? "rest" : "rank " + RANKS[act];
  }

  let drawn = NaN, order = 0;
  const B = register(stage, (_dt, now) => {
    const a = tval(tw, now);
    if (a !== drawn) {
      drawn = a;
      drawClimber(a);
      const ord = Math.max(0, Math.min(N - 1, Math.round(a)));
      if (ord !== order) { order = ord; blocks[ord].el.g.after(mark); }
    }
    return !tdone(tw, now);
  });
  bag.add(B.unregister);

  function setActive(a) {
    if (a === act) return;
    act = a;
    const next = a < 0 ? 0 : a;
    shown = next;
    paint();
    tset(tw, next, performance.now(), 0);
    B.wake();
  }

  setActive(-1);
  drawClimber(0);

  function setRank(rank) {
    const n = Math.max(0, Math.min(N - 1, Math.round(Number(rank))));
    base = Number.isFinite(n) ? n : -1;
    setActive(base);
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(base) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { lift = v; drawn = NaN; drawClimber(tval(tw, performance.now())); B.wake(); },
    setRank,
    destroy: bag.dispose,
  };
}

hairline({
  name: "level-stair",
  means: "Six steps rise from E to S, and the pointer sends the climber up to the rank it picks.",
  rules: [1, 4, 5, 8, 9, 10],
  range: [0, 4, 12],
  tour: [[153, 212], [216, 142], [278, 73], null],
  mount,
});
