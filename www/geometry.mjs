// Static, seeded particle buffer. The renderer animates it in object space.
// XYZ, RGB, diameter at a 300 CSS pixel viewport, with Y as the orbit axis.
export function vortex() {
  const points = new Float32Array(6500 * 7);
  let seed = 0x6ec713, i = 0;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const { sin, cos, PI } = Math;
  function emit(arm, strand, t, dust) {
    const phase = arm * 2 * PI / 3;
    const a = phase + 6.05*t - 1.22*t*t + .14*sin(phase+5*t);
    const width = sin(PI*t);
    const twist = 13*t+phase+strand*1.57;
    const spread = dust ? .16*rand() : .003 + .006*strand;
    const r = Math.max(.424, Math.min(.985, .431 + .527*t +
      width*(.043*sin(2*a+.6) + .024*cos(twist)) + spread*(rand()-.5)));
    const y = .047*sin(2*a+phase) + .021*cos(4*a-t) +
      width*.032*sin(twist) + spread*(rand()+rand()-1);
    const violet = .5 + .5*sin(a+phase*.4+strand*.3);
    const gold = dust && rand() < .14;
    const gain = (.63+.37*sin(PI*t))*(.58+.42*rand())*(dust ? .98 : 1-.095*strand);
    points[i++] = r*cos(a);
    points[i++] = y;
    points[i++] = r*sin(a);
    points[i++] = gain*(gold ? 1 : .19+.55*violet);
    points[i++] = gain*(gold ? .77 : .93-.39*violet);
    points[i++] = gain*(gold ? .39 : 1);
    points[i++] = dust ? .85 + 3.5*rand()**5 : 1.25+rand()*.85+.52*width;
  }
  for (let arm=0; arm<3; arm++)
    for (let strand=0; strand<4; strand++)
      for (let j=0; j<460; j++) emit(arm, strand, (j+rand())/460, false);
  for (let j=0; j<980; j++) emit(j%3, j%4, rand(), true);
  return points;
}
