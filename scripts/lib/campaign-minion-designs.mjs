// Each design describes a right-facing pixel puppet on a 32-unit grid, including its joints,
// selected surface highlights, and the pieces left behind when its silhouette breaks apart.
const design = (family, fragments, draw) => ({ family, fragments, draw });

export const MINION_DESIGNS = {
  vine_duelist: design('thorn', [[8, 26, 'a'], [15, 27, 'h'], [22, 25, 'g']], (art, pose) => {
    const { bob, step, strike, load, open } = pose;
    const body = art.part(0, bob);
    const backLeg = art.part(-step, 0, -step * 5, 12, 19);
    backLeg.shape('11 16 16 17 14 21 10 24 11 28 6 27 6 24 9 20', 's');
    backLeg.line('7 25 10 22 12 21', 'a');
    const backBlade = body.part(0, 0, 13 * strike - load * 17 + step * 4, 16, 13);
    backBlade.shape('15 14 10 13 8 10 5 10 1 5 2 11 5 15 10 16 15 17', 'a');
    backBlade.line('3 9 6 13 11 14 14 15', 'g');
    art.part(step, 0, step * 6, 17, 19).shape('15 18 19 17 21 22 24 25 24 28 19 28 19 25 15 22', 'b');
    body.shape('9 11 13 9 17 11 20 15 18 20 14 22 10 18 12 15', 'b');
    body.fill('10 12 13 10 16 12 17 16 14 20 14 16', 'm');
    body.line('11 11 14 11 17 14 16 17', 'h');
    body.shape('16 12 15 8 16 3 19 6 22 3 21 7 24 8 24 11 21 13 18 14', 'b');
    body.fill('16 8 17 5 19 7 21 7 23 9 20 11 18 10', 'a');
    body.line('19 9 22 9', 'f');
    body.line('20 11 23 10', 's');
    const blade = body.part(strike, -open + load, -19 * strike + load * 16 - step * 5, 18, 15);
    blade.shape('17 13 21 14 23 18 26 17 28 12 30 14 29 19 26 22 22 23 18 19 16 16', 'a');
    blade.fill('22 19 26 19 28 15 28 18 25 21 22 21', 'g');
    blade.line('19 14 21 16 22 19 26 20 28 18', 'h');
    blade.dot(19, 16, 'f');
  }),

  spore_chanter: design('thorn', [[6, 25, 'h'], [12, 28, 'g'], [19, 26, 'm'], [25, 25, 'f']], (art, pose) => {
    const { bob, step, strike, load, open } = pose;
    const stem = art.part(0, bob + load);
    const rearFoot = art.part(-step, 0);
    rearFoot.shape('10 19 16 22 13 26 10 27 7 26 9 24', 'a');
    rearFoot.line('9 25 11 25 12 23', 'g');
    const foreFoot = art.part(step, 0);
    foreFoot.shape('16 20 20 19 23 24 24 27 20 28 17 25', 'a');
    foreFoot.line('19 25 21 26 22 26', 'g');
    stem.shape('10 14 19 13 24 16 23 22 21 25 16 26 10 23 8 19', 'b');
    stem.fill('12 15 18 15 20 17 19 23 15 24 11 21', 'm');
    stem.line('13 17 12 20 14 23', 'h');
    stem.line('16 18 17 20 16 22', 'h');
    stem.shape('7 17 5 12 6 9 10 8 13 11 12 16 10 19', 'm');
    stem.fill('6 13 7 10 10 10 11 12 10 15 8 16', 'h');
    stem.dot(8, 11);
    const cap = stem.part(0, -1 - open, 4 * step, 16, 14);
    cap.shape('4 15 5 12 8 10 9 7 14 4 20 4 23 6 27 10 29 14 27 17 23 19 16 18 11 17 7 18', 'm');
    cap.fill('6 14 11 11 11 8 15 5 21 5 24 8 26 11 26 14 24 15 14 15 10 16', 'h');
    cap.fill('10 12 12 8 15 5 20 5 20 7 16 8 15 10 12 11', 'f');
    cap.fill('19 10 21 9 22 11 25 11 25 13 22 14 20 13', 'm');
    cap.fill('8 13 10 12 11 13 10 15 8 14', 'm');
    cap.fill('10 15 14 13 21 13 26 14 24 17 20 17 14 16', 'b');
    cap.line('6 15 10 16 13 15 17 16 22 16 25 15 27 14', 'h');
    cap.line('14 9 15 9 15 10', 'm');
    cap.line('20 8 21 8', 'f');
    cap.dot(23, 10, 'f');
    for (const [x, y] of [[14, 15], [17, 15], [20, 15], [23, 15]]) {
      cap.line(`${x} ${y} ${x + 1} ${y + 2}`, strike ? 'g' : 'm');
    }
    stem.line('18 20 20 21 23 20', 's');
    stem.line('19 20 20 20', 'g');
    stem.dot(22, 20, 'f');
    if (strike) {
      stem.shine(26, 17 - open, 'a');
      stem.dot(28, 19 - open, 'g');
    }
  }),

  bark_colossus: design('verdant', [[5, 27, 'h'], [12, 28, 'a'], [19, 26, 'b'], [24, 28, 'g']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const trunk = art.part(0, bob + load);
    const farRoot = art.part(-step, 0);
    farRoot.shape('7 18 13 19 12 23 9 26 10 28 4 28 3 26 6 23', 's');
    farRoot.line('5 26 7 23 7 22', 'm');
    art.part(step, 0).shape('15 18 21 20 22 25 25 27 22 29 17 28 15 25', 'b');
    trunk.shape('1 24 3 19 2 15 4 11 3 8 2 3 6 5 8 9 10 7 11 3 14 1 14 5 17 7 19 5 21 7 24 5 23 10 28 12 29 17 26 21 23 24 16 24 12 23 7 24 5 26', 'b');
    trunk.fill('3 16 5 12 5 8 4 5 6 7 8 11 11 9 12 5 13 3 13 7 16 9 19 7 22 9 24 12 26 14 26 17 22 20 14 18 10 17 7 19', 'm');
    trunk.fill('6 13 8 10 10 12 12 8 14 11 18 9 21 10 18 12 11 14', 'h');
    trunk.line('5 7 6 10 7 11', 'h');
    trunk.line('11 9 12 7 12 5 13 4', 'h');
    trunk.line('3 21 7 18 9 15 13 14 17 12 21 12', 'a');
    trunk.line('5 22 7 21 9 22 12 21', 'h');
    trunk.line('8 17 10 18 12 17 15 18', 's');
    trunk.line('11 12 13 11 15 11', 'f');
    const fore = trunk.part(strike, strike ? -1 : 0, -6 * strike + step * 3, 23, 17);
    fore.shape('20 10 24 10 28 13 29 18 27 22 23 24 18 22 17 18 18 13', 'a');
    fore.fill('20 12 24 11 27 14 28 17 26 21 22 22 19 20 18 17', 'm');
    fore.line('19 16 22 13 25 14 26 16 25 19 22 20 21 18 22 16 24 16', strike ? 'g' : 'h');
    fore.line('20 21 23 22 26 20', 's');
    trunk.line('22 14 24 13 25 14', strike ? 'f' : 'g');
  }),

  rebirth_pod: design('verdant', [[7, 25, 'a'], [12, 27, 'h'], [18, 28, 'g'], [25, 25, 'm']], (art, pose) => {
    const { bob, step, open, strike } = pose;
    const center = art.part(0, bob);
    art.part(-step, 0).shape('9 17 11 20 8 24 7 28 3 27 5 22 6 18', 'a');
    art.part(step, 0).shape('21 18 25 19 27 22 30 24 27 26 24 23 20 23', 'b');
    art.part(-step, 0).shape('21 21 23 25 26 28 21 28 18 24 17 22', 'a');
    center.shape('5 15 8 12 11 11 14 7 20 7 24 10 26 14 25 18 22 22 18 24 13 23 8 21 5 18', 'b');
    center.fill('10 15 14 10 20 10 23 13 23 17 20 21 15 21 10 18', 'a');
    center.shape('13 15 16 11 21 12 24 15 22 19 16 20 13 18', 's');
    center.fill('14 16 16 13 20 13 22 15 21 18 17 19 15 18', 'n');
    center.line('15 16 17 14 21 14 21 17 18 18', 'g');
    center.line('17 17 18 16 20 16', strike ? 'f' : 'h');
    center.dot(18, 16, 'f');
    const husk = center.part(-open, -open, -9 * open, 9, 15);
    husk.shape('5 16 6 12 5 8 8 10 10 7 12 7 13 3 16 6 20 5 19 8 22 10 17 11 14 15 10 18 7 18', 'm');
    husk.fill('6 15 8 12 11 11 13 8 16 7 18 8 15 10 13 14 10 16', 'h');
    husk.fill('8 13 10 12 11 13 10 15 8 16 7 15', 'm');
    husk.line('9 12 12 11 14 8 16 8', 'f');
    husk.line('7 17 10 15 12 15 14 12', 'b');
    husk.dot(9, 14, 'a');
    const lowerHusk = center.part(open * 0.6, open * 0.7, 4 * open, 13, 20);
    lowerHusk.shape('9 19 13 20 17 21 21 20 23 18 25 17 24 21 21 24 15 25 11 23', 'a');
    lowerHusk.fill('11 21 15 22 18 22 22 20 20 23 16 24 13 23', 'm');
    lowerHusk.line('11 21 14 22 18 22 21 21', 'h');
    lowerHusk.line('14 24 16 24 18 23', 'n');
    if (strike) center.shine(22 + strike, 13, 'n');
  }),

  sap_caretaker: design('verdant', [[7, 28, 'a'], [14, 25, 'g'], [19, 28, 'h'], [24, 24, 'f']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob);
    art.part(-step, 0).shape('10 15 14 17 13 21 10 24 10 28 6 27 7 23 9 20', 'a');
    art.part(step, 0).shape('15 15 18 18 17 22 20 25 19 28 15 28 16 24 13 21', 'b');
    body.shape('8 12 12 9 17 10 20 13 19 17 16 21 12 20 9 18 6 18 5 15', 'b');
    body.fill('7 14 11 11 16 11 18 14 16 18 13 19 11 17 7 18', 'm');
    body.line('7 14 11 12 13 13 14 16 13 18', 'h');
    body.shape('13 10 12 7 15 4 14 2 17 3 18 6 20 5 21 2 23 4 22 7 25 8 24 11 20 13 17 12', 'm');
    body.fill('14 7 17 6 20 7 22 6 24 8 23 10 18 11 15 9', 'h');
    body.line('20 8 22 9 24 8', 's');
    body.dot(22, 9, 'g');
    const arm = body.part(strike, -strike, -12 * strike + load * 12, 19, 14);
    arm.shape('17 12 20 12 21 15 24 13 26 14 24 18 21 20 18 18', 'm');
    arm.line('20 16 21 17 23 16', 'h');
    arm.shape('25 28 23 27 24 13 22 10 23 7 28 6 30 10 28 14 26 16', 'a');
    arm.fill('24 9 27 7 29 10 27 13 25 13', 'n');
    arm.fill('25 10 27 8 28 10 27 12 26 12', 'g');
    arm.line('25 25 26 20 26 15', 'h');
    arm.dot(26, 10, 'f');
    if (strike) arm.shine(28, 6);
  }),

  sunline_acolyte: design('solar', [[7, 26, 'h'], [13, 28, 'a'], [20, 25, 'g'], [25, 26, 'm']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob);
    const rearLeg = art.part(-step, 0);
    rearLeg.shape('9 17 14 17 15 21 13 24 10 25 9 28 4 28 4 25 8 22', 'a');
    rearLeg.line('6 25 9 23 11 23 13 20', 'm');
    const foreLeg = art.part(step, 0);
    foreLeg.shape('14 18 19 18 20 22 23 24 24 28 19 28 17 24 14 23', 'b');
    foreLeg.line('17 22 19 23 21 25 21 27', 'h');
    foreLeg.dot(20, 24, 'f');
    body.shape('5 19 6 13 9 8 13 6 18 7 20 12 19 19 16 23 10 22', 'b');
    body.fill('6 17 8 12 11 10 13 7 17 8 18 12 17 16 14 20 11 20', 'm');
    body.line('8 13 10 10 13 9 15 10', 'h');
    body.shape('8 10 6 6 8 4 10 3 15 3 19 6 19 10 16 13 11 12', 'm');
    body.fill('8 6 10 4 14 4 17 6 18 8 16 10 13 11 9 8', 'h');
    body.fill('9 6 11 4 14 4 16 5 13 6 11 7 9 7', 'f');
    body.fill('10 8 13 7 17 7 19 8 17 10 14 10 12 11', 's');
    body.line('11 8 13 8 14 9 16 9 17 8', 'a');
    body.line('15 8 17 8', load ? 'g' : 'f');
    body.dot(10, 8, 'n');
    body.line('11 11 13 12 15 11', 'm');
    const cannon = body.part(strike * 0.7, 0, load ? -10 + load * 5 : step * 3, 15, 14);
    cannon.shape('13 11 21 10 25 10 26 8 29 8 30 12 30 16 28 19 26 19 24 16 19 16 16 18 13 16', 'm');
    cannon.fill('14 12 22 11 26 11 26 15 22 14 16 16', 'h');
    cannon.fill('16 14 22 13 26 13 25 15 20 15 16 16', 'b');
    cannon.fill('27 9 29 10 29 16 27 18 26 16 26 11', 's');
    cannon.line('27 11 28 11 28 15 27 16', load || strike ? 'f' : 'h');
    cannon.line('16 13 19 12 22 12', 'f');
    cannon.line('21 14 23 13 25 13', 'n');
    cannon.dot(24, 13, 'f');
    cannon.dot(26, 11, load ? 'g' : 'h');
    if (strike) cannon.line('29 12 31 12', 'f');
  }),

  heliostat_wisp: design('solar', [[4, 24, 'a'], [12, 27, 'h'], [19, 25, 'g'], [24, 27, 'f']], (art, pose) => {
    const { bob, step, open, load, strike } = pose;
    const body = art.part(0, bob, step * 5, 16, 15);
    body.shape('7 19 3 15 3 11 8 6 11 5 6 10 6 14 10 17 15 18 18 21 13 24 9 25 11 22', 'a');
    body.fill('6 16 4 12 6 9 6 13 10 17 15 19 14 21 11 21', 'm');
    const mirror = body.part(-open + strike, 0, -10 * open + 10 * load, 20, 16);
    mirror.shape('11 18 11 13 14 9 22 6 25 3 27 7 26 11 23 14 19 15 17 18 19 22 24 24 28 22 25 26 20 27 15 25 12 22', 'm');
    mirror.fill('12 15 16 10 23 7 25 5 25 9 22 12 17 13 15 18 16 22 19 24 24 25 22 26 18 26 14 23 12 20', 'h');
    mirror.line('15 11 19 10 23 8 25 6', 'f');
    mirror.line('14 20 16 23 19 24 23 24', 'f');
    body.shape('19 14 21 10 24 12 27 16 24 20 20 20 18 18', 'n');
    body.fill('21 12 25 15 24 18 20 18 20 15', 'g');
    body.line('21 13 22 16 24 16', 'f');
    body.dot(9, 18, 'g');
    if (strike) body.shine(26 + strike, 15);
  }),

  flare_bloom: design('solar', [[5, 26, 'h'], [11, 28, 'n'], [19, 26, 'g'], [24, 26, 'h']], (art, pose) => {
    const { bob, step, open, load, strike } = pose;
    const body = art.part(0, bob + load);
    art.part(-step, 0).shape('11 18 16 21 12 25 10 28 5 28 7 25 8 21', 'a');
    art.part(step, 0).shape('18 18 22 20 23 24 26 27 22 28 17 25', 'a');
    const petals = [
      [-3, 16, '13 16 8 12 5 7 10 7 14 10 17 14', '7 8 10 9 13 12'],
      [0, 13, '15 15 12 8 15 3 18 1 20 6 19 12 18 16', '16 7 18 4 18 9'],
      [3, 23, '18 15 22 8 28 6 30 7 27 13 23 17 20 18', '22 12 25 9 28 8'],
      [4, 27, '19 17 26 15 30 17 29 21 25 23 19 22', '24 18 28 18 27 20'],
      [-4, 12, '15 17 7 15 2 16 3 20 8 23 14 22', '4 17 8 18 11 18']
    ];
    for (const [hinge, pivot, outline, edge] of petals) {
      const petal = body.part(hinge * open / 4, 0, hinge * (open * 3 - load * 2), pivot, 17);
      petal.shape(outline, 'm');
      petal.line(edge, 'h');
    }
    body.shape('9 18 11 14 15 11 21 12 25 15 25 20 21 24 15 25 11 22', 'b');
    body.fill('12 17 15 13 20 13 23 15 23 19 20 22 15 23 12 21', 'n');
    body.shape('14 17 17 14 20 15 22 17 21 20 18 22 15 20', load || strike ? 'g' : 'h');
    body.line('15 17 17 16 20 16 21 17', 'f');
    body.dot(18, 18, strike ? 'f' : 'a');
    body.line('9 20 11 22 13 22', 'h');
  }),

  cinder_debtor: design('ledger', [[4, 25, 'n'], [11, 28, 'a'], [20, 27, 'g'], [25, 25, 'h']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load);
    art.part(-step, 0, -step * 8, 11, 20).shape('10 15 15 17 14 22 10 24 8 28 4 28 5 25 8 22 8 19', 's');
    const nearLeg = art.part(step + strike, 0, step * 7, 15, 20);
    nearLeg.shape('11 18 17 17 20 21 19 24 23 26 25 26 25 28 19 29 16 26 15 22', 'b');
    nearLeg.line('16 20 17 22 17 25 20 27 23 27', 'h');
    body.shape('2 17 5 12 10 10 11 8 10 4 13 3 16 7 16 10 22 12 24 17 20 21 11 21 7 18 3 20', 'b');
    body.fill('5 15 10 12 12 11 12 6 14 6 15 11 20 13 20 18 15 19 10 18 7 16', 'm');
    body.line('7 15 10 14 14 14 16 16 18 16', 'h');
    body.line('12 15 11 17 10 17', 'n');
    body.line('14 15 13 18', 'g');
    body.line('16 15 15 18', 'n');
    const face = body.part(strike, load, load * 6, 20, 15);
    face.shape('15 13 17 9 21 8 25 9 26 11 29 12 29 17 26 20 21 20 18 18', 'm');
    face.fill('17 12 20 9 24 10 26 13 28 14 27 16 21 17 18 16', 'h');
    face.line('22 11 24 11 24 13', 's');
    face.dot(24, 12, 'f');
    face.line('22 17 26 17 28 15', 'b');
    if (strike) body.line('2 14 5 13 7 12', 'g');
  }),

  furnace_guard: design('ledger', [[5, 27, 'h'], [10, 25, 'a'], [18, 28, 'n'], [24, 27, 'g']], (art, pose) => {
    const { bob, step, load, strike, open } = pose;
    const body = art.part(0, bob);
    art.part(-step, 0).shape('6 21 11 21 13 24 11 28 4 28 4 25', 's');
    art.part(step, 0).shape('14 22 19 21 22 24 22 28 14 28 13 25', 'b');
    body.shape('3 20 3 11 6 9 6 7 8 5 8 2 11 2 11 5 13 5 14 1 17 1 17 5 19 7 20 12 21 19 18 24 9 24 5 22', 'b');
    body.fill('4 14 6 10 7 7 9 6 9 3 10 3 10 6 14 6 15 2 16 2 16 6 17 8 17 17 14 21 8 21 6 18', 'm');
    body.line('8 8 11 7 14 7 16 8', 'h');
    body.line('9 11 14 11 16 12', 's');
    body.line('11 11 15 11', 'g');
    body.dot(10, 3, 'n');
    body.dot(15, 3, load ? 'f' : 'n');
    body.line('5 14 7 15 7 20', 'n');
    const shield = art.part(strike, 0, -step * 4 - strike * 5 + load * 4, 21, 19);
    shield.shape('16 9 18 5 25 5 28 8 29 20 27 24 22 26 17 24 15 20', 'm');
    shield.fill('17 10 19 7 25 7 27 9 27 21 24 24 20 24 17 20', 'a');
    shield.line('17 10 19 6 25 6 27 8', 'h');
    shield.shape('18 17 19 12 22 10 24 10 27 13 27 20 24 23 20 22', 's');
    shield.fill('20 18 20 14 22 12 24 12 26 15 25 20 23 21 21 20', open ? 'g' : 'n');
    shield.line('21 15 25 15', 'k');
    shield.line('21 17 25 17', open ? 'n' : 'k');
    shield.line('21 19 25 19', 'k');
    shield.dot(19, 21, 'h');
    shield.line('18 11 18 13 17 14', 'h');
    shield.line('27 19 27 21 25 23', 'h');
    if (strike) shield.line('27 17 29 16 30 16', 'f');
  }),

  heat_auditor: design('ledger', [[7, 28, 'a'], [12, 24, 'h'], [20, 27, 'g'], [25, 28, 'n']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob);
    art.part(-step, 0).shape('8 21 13 22 12 26 10 28 5 28 6 25', 'a');
    art.part(step, 0).shape('15 21 20 21 23 27 20 29 15 28 16 25', 'b');
    body.shape('7 12 13 8 14 6 19 6 21 10 23 16 20 23 15 26 10 24 6 21 7 17 4 17 3 14', 'b');
    body.fill('6 14 10 13 14 9 17 9 19 11 19 16 16 21 12 23 9 21 9 16', 'm');
    body.line('9 14 13 13 15 10', 'h');
    body.line('10 19 12 21 14 20', 'n');
    body.shape('12 7 10 5 10 4 12 5 15 3 20 3 24 6 22 8 20 11 15 11', 'm');
    body.fill('14 6 16 4 19 4 22 6 22 7 19 9 16 9', 'h');
    body.line('16 8 18 7 21 7', 's');
    body.dot(20, 7, 'f');
    const seal = body.part(strike - load, -open, 6 * strike - 7 * step, 22, 16);
    seal.shape('16 14 19 10 23 9 28 11 30 15 30 19 27 23 22 25 17 22 15 18', 'a');
    seal.fill('17 16 20 12 24 11 27 13 28 17 26 22 22 23 19 21 17 18', 'n');
    seal.shape('19 16 22 13 26 14 27 17 25 21 21 21 19 19', 's');
    seal.line('17 14 20 11 23 10 26 11', 'h');
    seal.line('22 15 24 15 25 17 24 19 22 19 21 18 22 17 24 17', strike || load ? 'f' : 'g');
    seal.dot(27, 20, 'h');
  }),

  anchor_skater: design('anchor', [[5, 26, 'a'], [11, 28, 'g'], [20, 27, 'h'], [26, 25, 'm']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load, step * 3, 16, 16);
    body.shape('8 17 5 17 2 12 3 7 6 13 10 11 10 7 12 10 12 14', 'a');
    body.line('3 10 5 14 7 15', 'g');
    const ski = body.part(step, 0, -step * 8 - 3 * strike, 15, 20);
    ski.shape('6 18 16 16 18 19 14 24 11 27 5 27 7 25 9 21', 'b');
    ski.line('6 26 10 25 15 20', 'g');
    body.shape('5 17 10 13 14 10 15 5 18 7 18 11 22 11 27 14 30 17 28 21 23 23 16 22 11 20 7 20', 'm');
    body.fill('7 17 11 14 15 12 20 12 26 15 28 17 25 18 20 18 17 16 11 18', 'h');
    body.line('11 14 15 13 18 14', 'f');
    body.line('18 15 21 14 24 15 25 16 23 18 20 18', 's');
    body.line('21 15 23 16', 'f');
    const hook = body.part(strike, 0, -8 * strike, 20, 22);
    hook.shape('16 21 23 18 26 18 29 21 29 24 26 27 23 26 25 24 25 22 20 24 17 25', 'a');
    hook.line('18 23 24 21 27 21 28 23 27 25', 'g');
    hook.dot(24, 21, 'f');
  }),

  echo_lancer: design('anchor', [[6, 26, 'h'], [12, 27, 'a'], [20, 25, 'g'], [27, 24, 'f']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob);
    art.part(-step, 0).shape('9 16 15 19 11 23 10 28 4 28 5 26 7 22', 's');
    art.part(step, 0).shape('13 19 17 17 20 21 20 24 23 26 24 28 17 28 15 24', 'b');
    body.shape('5 21 7 15 9 11 14 11 18 13 20 18 17 22 13 23 9 20', 'b');
    body.fill('7 21 8 16 10 13 13 12 16 13 18 17 15 19 11 21', 'm');
    body.line('9 17 11 14 14 14 16 16', 'h');
    body.shape('7 11 7 8 4 5 7 4 10 5 12 4 16 4 19 7 19 10 16 13 12 13', 'm');
    body.fill('8 8 12 5 15 5 18 7 17 10 14 12 11 11', 'h');
    body.line('12 8 17 8 18 9', 's');
    body.line('15 8 17 8', 'g');
    const spear = body.part(strike, 0, load * -8 + step * 3 + 8 * strike, 16, 15);
    spear.shape('5 23 6 21 22 13 25 9 28 8 27 11 30 11 31 12 28 15 24 15 7 24', 'a');
    spear.fill('23 13 25 10 27 9 26 12 29 12 27 14 24 14', 'g');
    spear.line('8 22 24 14 27 13', 'h');
    spear.dot(25, 12, 'f');
    body.shape('12 16 15 15 17 17 15 20 12 19', 'm');
    body.line('13 16 15 16 16 17', 'h');
  }),

  mooring_warden: design('anchor', [[6, 26, 'a'], [12, 28, 'h'], [19, 26, 'g'], [25, 24, 'n']], (art, pose) => {
    const { bob, step, strike, load, open } = pose;
    const body = art.part(0, bob);
    art.part(-step, 0).shape('6 20 12 20 14 24 10 28 5 28 3 26', 's');
    art.part(step, 0).shape('16 21 22 21 25 24 24 27 21 28 16 27 18 25', 'a');
    body.shape('2 19 3 13 6 11 8 7 12 6 13 2 17 1 19 4 18 6 21 5 23 8 24 13 28 16 28 21 24 24 17 25 12 24 6 24', 'b');
    body.fill('4 16 6 12 10 9 13 8 14 4 17 2 18 4 16 6 17 8 20 7 23 10 23 14 26 16 25 20 20 22 14 23 10 21 6 19', 'm');
    body.line('14 5 15 3 17 3 17 4 15 5', 'h');
    body.line('5 15 8 12 12 10 16 9 19 10', 'h');
    body.line('6 18 9 15 13 13 17 14 19 16', 's');
    body.line('9 20 12 17 16 16 19 18', 'h');
    body.dot(19, 13, 'f');
    body.dot(21, 12, 'g');
    const spool = body.part(strike, -open, 12 * strike - load * 7, 22, 20);
    spool.shape('22 13 26 12 29 15 30 18 29 22 25 26 21 26 17 22 18 18', 'a');
    spool.fill('23 14 26 14 28 16 29 19 27 22 24 24 21 24 19 21 20 18', 'm');
    spool.line('22 15 25 15 26 17 24 18 22 21 23 22 26 21 28 19', 'g');
    spool.line('21 20 20 22 22 24 25 24 27 22', 'h');
    if (strike) spool.line('25 17 27 15 30 14', 'f');
  }),

  memory_fry: design('memory', [[3, 24, 'a'], [11, 26, 'm'], [18, 28, 'g'], [25, 25, 'h']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob - strike, -load * 8, 18, 16);
    const tail = body.part(0, step - strike, -step * 5, 12, 19);
    tail.shape('14 17 18 18 12 22 9 22 7 26 3 28 5 24 3 22 1 22 1 20 7 20 10 18', 'a');
    tail.line('3 21 7 21 10 20 13 18', 'h');
    const fin = body.part(0, -step - strike, step * 14 + load * 6, 17, 18);
    fin.shape('7 17 10 12 12 10 14 6 16 3 17 7 21 10 23 14 21 19 14 21 10 20', 'm');
    fin.fill('9 17 12 13 15 8 16 6 16 10 19 12 20 16 16 19 12 19', 'h');
    fin.line('13 17 14 13 16 10', 'f');
    body.shape('7 18 11 16 14 16 19 13 24 12 27 14 30 15 30 17 26 20 23 20 18 22 15 27 12 29 11 25 10 22', 'b');
    body.fill('9 18 15 17 20 14 24 13 27 15 27 17 22 18 16 20 12 19', 'm');
    body.line('11 18 16 18 20 15 24 14 27 15', 'h');
    body.line('14 22 15 23 14 26', 'n');
    body.dot(24, 15, 'g');
    body.dot(26, 16, 'f');
    body.dot(17, 19, 'f');
    if (strike) body.line('2 17 5 17 7 16', 'g');
  }),

  recall_scribe: design('memory', [[6, 26, 'a'], [13, 28, 'n'], [20, 25, 'g'], [26, 27, 'h']], (art, pose) => {
    const { bob, step, open, strike, load } = pose;
    const body = art.part(0, bob - 1);
    body.part(0, 0, step * 8, 14, 21).shape('8 16 16 18 16 22 13 25 11 29 8 29 10 25 8 22 4 23 3 21 6 19', 'a');
    body.part(step, 0, -step * 6, 17, 22).shape('15 18 20 17 18 23 19 26 17 29 14 28 16 25 13 21', 'b');
    body.shape('6 15 6 11 8 7 11 4 16 3 21 5 23 8 23 12 21 15 18 15 17 19 12 21 8 19 8 16', 'b');
    body.fill('7 14 7 10 11 6 15 4 20 6 22 8 21 11 17 12 15 15 10 17', 'm');
    body.line('9 10 10 7 14 5 17 5 20 7 20 9', 'h');
    body.line('9 13 12 10 15 9 17 10 16 12 13 13', 'h');
    body.line('16 13 19 12 21 11', 'g');
    body.dot(19, 12);
    const page = body.part(strike, -open, -open * 10 + load * 10, 20, 19);
    page.shape('13 19 17 16 21 17 25 14 29 14 29 21 25 22 21 24 16 24 14 22', 'a');
    page.fill('17 19 21 18 25 16 28 16 28 20 25 21 21 23 16 23', 'h');
    page.line('20 19 20 22 23 21', 's');
    page.line('23 18 25 17 27 17', 'f');
    page.dot(25, 19, load || strike ? 'g' : 'b');
    if (strike) page.line('28 16 30 15', 'g');
  }),

  archive_maw: design('memory', [[5, 26, 'a'], [12, 28, 'h'], [19, 27, 'n'], [25, 23, 'g']], (art, pose) => {
    const { bob, step, open, strike } = pose;
    const body = art.part(0, bob);
    body.part(0, step, 6 * step, 10, 20).shape('10 16 13 20 9 23 7 27 4 28 5 24 3 21 2 17 6 18', 'a');
    body.shape('3 16 4 12 8 9 12 8 12 5 16 3 17 7 21 7 24 10 28 12 30 16 28 19 26 21 23 25 17 26 13 24 8 23 6 20', 'b');
    body.fill('4 16 6 12 11 10 14 9 14 6 16 5 16 8 21 8 24 11 26 13 23 15 18 17 12 19 8 18', 'm');
    body.fill('5 15 8 12 13 10 17 9 21 9 23 11 17 11 13 13 9 14 7 16', 'h');
    body.line('8 18 10 16 11 20', 'a');
    body.line('12 17 14 14 15 19', 'a');
    body.line('17 15 19 12 22 13', 'f');
    body.dot(21, 13, 'g');
    const jaw = body.part(0, open, 5 * open, 16, 19);
    jaw.shape('15 19 19 17 24 16 29 15 30 18 28 23 23 26 19 25 15 22', 'a');
    jaw.fill('17 20 20 19 26 17 29 16 28 20 24 23 19 23', 's');
    jaw.line('17 21 20 23 24 23 27 21', 'h');
    body.line('18 18 22 17 26 15 29 15', 'g');
    body.line('22 16 22 18 24 17 25 16 25 17 27 15', 'f');
    if (strike) body.shine(28, 18, 'n');
  }),

  northstar_raider: design('poles', [[5, 25, 'm'], [11, 28, 'g'], [19, 26, 'h'], [25, 26, 'f']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load, strike * 5 - load * 6, 15, 16);
    const tail = body.part(0, step, -step * 8, 10, 18);
    tail.shape('9 13 9 8 3 4 4 11 2 9 3 16 8 19 13 16', 'b');
    tail.line('4 6 6 11 9 13 12 14', 'h');
    body.part(step, 0).shape('12 18 16 19 16 23 20 24 21 27 18 28 13 26 11 23 9 22', 'b');
    body.shape('5 19 7 15 11 14 13 9 17 7 22 8 25 11 24 15 27 17 30 23 25 22 22 23 17 21 14 23 9 24', 'm');
    body.fill('6 18 10 16 13 15 15 10 18 8 22 9 24 11 21 14 18 13 15 17 10 21 8 21', 'h');
    body.line('15 10 18 9 21 10 22 11', 'f');
    body.line('15 18 18 15 21 14 24 16', 'b');
    body.line('21 13 23 12', 'g');
    const beak = body.part(strike, strike, strike * 2, 23, 16);
    beak.shape('20 15 23 14 26 17 30 21 30 24 27 23 24 20 20 19', 'h');
    beak.fill('23 15 27 19 29 22 26 20 23 18 21 18', 'f');
    beak.line('21 18 24 18 27 21', 'b');
  }),

  southstar_dancer: design('poles', [[6, 26, 'a'], [12, 27, 'h'], [20, 25, 'n'], [25, 26, 'f']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob);
    body.part(0, step, -step * 8, 12, 18).shape('6 16 11 16 12 21 11 25 5 29 5 25 7 22 4 21 2 18', 'a');
    body.part(step, 0, step * 8, 16, 20).shape('13 19 18 19 19 22 17 26 19 28 15 29 13 26 14 22', 'b');
    body.shape('6 18 8 13 12 9 11 5 15 3 19 5 21 9 20 13 17 15 17 20 12 22 9 21', 'b');
    body.fill('8 17 10 13 14 10 13 6 16 4 19 6 20 9 17 12 15 12 14 17 11 20', 'm');
    body.fill('13 7 16 4 19 6 19 8 16 10 14 9', 'n');
    body.line('15 7 18 7 19 8', 'f');
    body.line('8 18 11 17 13 14', 'h');
    const blade = body.part(strike, -open, -18 * strike + load * 17 + step * 5, 18, 17);
    blade.shape('13 19 16 17 20 17 24 14 26 10 25 7 29 10 30 14 29 18 25 22 20 23 15 22', 'a');
    blade.fill('15 20 20 19 25 16 27 12 26 9 28 11 29 14 28 17 24 21 20 22 16 21', 'n');
    blade.line('18 21 22 20 26 17 28 14 28 11', 'f');
    blade.line('16 18 21 18 24 16', 'h');
  }),

  binary_shard: design('poles', [[5, 24, 'a'], [12, 28, 'g'], [18, 27, 'm'], [26, 25, 'n']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const left = art.part(-open, bob - step, -load * 9, 12, 15);
    left.shape('3 15 6 9 6 4 10 5 13 3 17 7 17 11 14 14 15 18 11 22 7 20 6 17', 'm');
    left.fill('4 14 7 9 7 6 10 7 13 5 14 8 13 12 10 13 8 17 6 16', 'h');
    left.fill('12 9 15 8 16 11 13 13 13 17 11 20 8 19 10 14', 'b');
    left.line('7 9 10 8 13 6 14 8', 'f');
    left.line('9 16 11 14 12 11', 'g');
    left.dot(7, 14, 'f');
    const right = art.part(open + strike, bob + step, 6 * strike + load * 8, 21, 20);
    right.shape('14 22 16 18 18 15 22 16 25 13 28 14 29 18 27 19 28 22 25 27 21 28 18 25 15 25', 'a');
    right.fill('16 22 19 17 22 18 25 15 27 15 28 18 25 19 25 23 22 26 19 24 17 24', 'n');
    right.fill('22 21 26 20 27 22 24 26 21 27 19 24', 'm');
    right.line('19 19 22 19 25 17 27 17', 'f');
    right.line('18 23 21 23 23 21', 'g');
    art.part(0, bob).line('14 17 16 16 18 14', load || strike ? 'f' : 'a');
    if (strike) art.shine(16, 16);
  }),

  fault_ram: design('atlas', [[5, 27, 'h'], [11, 28, 'a'], [19, 27, 'g'], [25, 27, 'n']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load);
    const track = art.part(step, 0);
    track.shape('3 20 7 18 21 18 25 21 26 24 23 28 6 28 2 25 2 22', 's');
    track.line('4 23 7 21 21 21 24 23 22 26 7 26 4 24', 'm');
    for (const x of [7, 11, 15, 19, 23]) {
      track.line(`${x} 22 ${x - 1} 24 ${x + 1} 25`, 'a');
    }
    body.shape('2 19 2 13 5 9 8 9 10 5 16 4 21 7 24 7 27 10 26 17 23 21 15 22 11 20 6 22', 'b');
    body.fill('3 14 6 10 10 10 11 6 16 5 20 8 23 8 25 11 23 16 18 18 12 17 8 19 4 18', 'm');
    body.fill('6 12 10 11 13 7 16 6 19 8 17 10 13 10 11 14 7 15', 'h');
    body.line('5 14 8 13 10 14 12 12 16 11 20 12', 's');
    body.line('6 17 9 16 12 17 15 15 18 15', 'a');
    body.dot(9, 12, 'f');
    const ram = body.part(strike, 0, load * 5 - strike * 4, 22, 16);
    ram.shape('18 14 21 10 25 9 28 11 28 14 31 13 30 18 27 21 23 23 19 21', 'a');
    ram.fill('20 14 23 11 26 11 28 13 26 15 29 15 28 18 24 21 21 20', 'h');
    ram.fill('21 17 23 15 26 15 25 18 23 20 22 19', 'b');
    ram.line('22 13 24 12 26 12', 'f');
    ram.line('23 16 25 16', strike || load ? 'g' : 'n');
  }),

  gate_bastion: design('atlas', [[5, 27, 'a'], [13, 25, 'h'], [19, 28, 'g'], [25, 27, 'b']], (art, pose) => {
    const { bob, step, strike, load, open } = pose;
    const body = art.part(0, bob);
    const rearRam = art.part(-step, 0);
    rearRam.shape('8 15 12 17 13 22 10 27 3 28 4 23 7 21', 's');
    rearRam.line('5 26 8 25 9 22 11 21', 'm');
    rearRam.line('4 26 6 26', 'a');
    const foreRam = art.part(step, 0);
    foreRam.shape('13 15 17 17 18 22 16 27 11 28 10 25 12 22', 'b');
    foreRam.fill('13 18 16 19 17 22 15 24 13 23', 'm');
    foreRam.line('13 23 15 24 14 26 12 26', 'h');
    body.shape('2 11 3 8 8 6 9 3 14 3 17 5 17 8 21 9 22 16 17 19 7 18 4 15 2 15', 'b');
    body.fill('4 10 9 8 10 4 13 4 16 6 16 9 20 10 20 14 15 16 8 16 6 13 4 13', 'm');
    body.line('4 11 8 9 11 9 12 7 15 7 16 8', 'f');
    body.fill('7 12 12 10 16 10 19 12 19 14 14 15 10 14', 's');
    body.line('9 13 12 12 14 12 15 13', 'g');
    body.dot(13, 12, 'f');
    body.line('9 15 12 16 15 15', 'a');
    const jamb = art.part(strike, -load, -strike * 6 + step * 4, 24, 18);
    jamb.shape('15 25 16 8 17 5 22 3 28 4 30 7 30 24 27 28 21 28 18 27', 'm');
    jamb.fill('16 24 17 8 19 6 24 5 28 6 29 8 29 24 26 26 20 26 18 25', 'h');
    jamb.fill('18 25 18 9 20 8 26 8 27 10 27 23 25 25', 'b');
    jamb.fill('17 10 18 8 20 7 23 6 25 6 24 8 20 9 19 13 18 19 17 19', 'f');
    jamb.line('17 21 18 22 18 24 20 25', 'n');
    jamb.line('27 8 28 11 28 20 27 23', 'm');
    const shutter = jamb.part(0, -open * 0.8);
    shutter.fill('19 12 20 10 25 9 26 10 26 22 24 24 20 23 19 22', 's');
    shutter.fill('21 11 23 10 25 10 25 21 23 22 21 22', 'm');
    shutter.line('21 13 21 20 22 21', open ? 'g' : 'h');
    shutter.line('24 11 24 15 25 16 25 19', 'k');
    shutter.line('19 17 21 16 23 16 25 15 26 15', 'a');
    shutter.line('20 17 22 17 23 16', 'n');
    jamb.dot(18, 13, 'a');
    jamb.dot(28, 10, 'f');
    jamb.dot(27, 24, 'f');
    if (strike) jamb.dot(25, 22, 'f');
  }),

  lattice_marksman: design('atlas', [[6, 25, 'a'], [12, 27, 'g'], [18, 28, 'm'], [25, 24, 'h']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const gun = art.part(strike, bob + load, load * -6 + step * 3, 16, 12);
    art.part(-step, 0).shape('11 14 15 16 11 21 9 22 7 27 3 27 4 24 8 19', 'b');
    art.part(step, 0).shape('13 15 17 14 20 18 20 22 25 26 24 28 20 27 17 23 16 20 13 19', 'm');
    art.part(step / 2, 0).shape('13 19 16 20 15 24 14 28 11 27 11 24', 'a');
    gun.shape('4 13 6 9 10 8 12 5 18 6 20 8 28 8 29 6 31 6 31 13 29 15 20 14 15 18 9 17 6 15', 'b');
    gun.fill('6 12 8 10 12 9 14 6 18 7 20 9 27 9 29 8 29 12 24 12 20 11 16 14 11 15 7 14', 'm');
    gun.fill('8 11 12 10 15 7 18 8 21 10 27 10 26 11 20 11 17 10 13 13 9 13', 'h');
    gun.line('16 8 19 9 21 9 27 9', 'f');
    gun.line('20 12 23 11 27 11', load || strike ? 'g' : 's');
    gun.line('28 9 29 9 29 12', 'g');
    gun.line('8 14 11 15 13 14', 'a');
    gun.dot(15, 10, 'f');
    art.line('18 18 18 21 21 24', 'h');
  }),

  slag_runner: design('entropy', [[6, 25, 'n'], [12, 27, 'a'], [19, 28, 'g'], [26, 25, 'h']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load);
    const backLeg = art.part(-step, 0, -step * 10, 12, 19);
    backLeg.shape('7 18 12 17 15 20 10 22 9 24 9 27 4 28 5 24 3 21', 'b');
    backLeg.line('5 22 8 20 11 20', 'n');
    const frontLeg = art.part(step, 0, step * 8 + strike * 9, 19, 19);
    frontLeg.shape('17 16 22 16 24 20 21 23 25 26 27 27 25 29 20 28 17 25 17 21', 'm');
    frontLeg.line('20 19 21 20 19 24 21 26 24 27', 'g');
    body.shape('4 18 7 12 12 10 14 7 19 9 20 6 23 8 26 7 28 9 26 12 29 13 30 15 27 18 23 18 18 21 13 20 10 22 6 21', 'b');
    body.fill('6 17 9 13 13 11 15 9 18 11 21 8 24 10 27 9 25 12 28 14 26 16 22 16 18 18 13 18 10 20 7 20', 'm');
    body.fill('8 16 13 13 15 11 19 13 23 10 25 11 24 14 20 15 17 17 13 16 9 18', 'h');
    body.line('9 17 12 16 13 17 15 15 17 15 20 13 23 13', 'n');
    body.line('14 16 16 15 17 15', 'g');
    body.line('22 13 25 12 26 13', 's');
    body.dot(25, 13, 'f');
    const vent = body.part(-strike, -strike, -6 * step, 9, 13);
    vent.shape('2 15 2 9 5 11 8 8 12 9 11 13 7 16', 'a');
    vent.line('3 13 5 13 8 10 10 10', load || strike ? 'g' : 'n');
    if (strike) vent.line('1 12 4 11 6 10', 'n');
  }),

  entropy_bladder: design('entropy', [[5, 25, 'n'], [10, 28, 'h'], [19, 27, 'g'], [26, 26, 'n']], (art, pose) => {
    const { bob, step, open, strike, load } = pose;
    const sac = art.part(0, bob + load, step * 3, 16, 23);
    art.part(-step, 0).shape('10 18 14 21 10 25 8 28 3 28 5 25 5 22', 'a');
    art.part(step, 0).shape('17 22 20 18 25 20 29 24 29 27 25 27 22 25 20 26 16 27', 'b');
    sac.shape('3 20 4 15 6 14 6 9 9 6 12 7 15 4 19 4 23 7 24 11 28 13 29 18 27 22 23 25 11 26 7 24', 'm');
    sac.fill('5 18 8 14 8 10 10 8 14 8 16 5 19 5 22 7 23 12 26 14 27 18 24 20 18 22 12 24 8 22', 'h');
    sac.fill('6 20 10 18 14 20 18 19 23 20 27 18 25 22 22 24 11 25 8 23', 'b');
    sac.line('9 10 11 9 13 9 15 7 19 6', 'f');
    sac.line('9 11 10 14 8 16 11 19 10 22', 'n');
    sac.line('16 8 15 11 18 13 16 16 14 16 13 20 15 23', 'n');
    sac.line('17 13 16 16 14 17', 'g');
    sac.dot(14, 18, 'f');
    const vent = sac.part(strike, -open, -7 * open + load * 4, 22, 16);
    vent.shape('18 15 18 11 21 8 23 7 25 8 25 11 28 10 30 13 28 17 24 21 20 20', 'a');
    vent.fill('20 14 21 10 24 8 24 12 28 11 29 13 26 18 23 19 21 17', open ? 'n' : 'b');
    vent.line('20 13 21 11 23 10 24 13 26 13 27 12', 'g');
    vent.line('22 16 24 16 26 15', load || strike ? 'f' : 's');
    if (strike) vent.shine(28, 13, 'n');
  }),

  furnace_mender: design('entropy', [[5, 25, 'a'], [12, 27, 'n'], [17, 25, 'g'], [25, 27, 'h']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob - 1);
    body.part(-step, 0, -step * 12, 12, 16).shape('8 16 6 19 5 23 3 25 3 27 7 25 9 22 11 20 12 17', 'a');
    body.part(step, 0, step * 10, 17, 18).shape('13 17 13 22 11 24 11 28 14 28 15 25 18 24 18 19', 'b');
    body.shape('6 16 5 11 7 7 12 7 13 3 17 2 19 5 19 8 23 10 22 15 18 18 14 22 10 20', 'b');
    body.fill('7 15 7 10 9 8 14 8 15 4 17 3 18 5 17 9 21 11 20 14 16 16 13 19 9 17', 'm');
    body.line('8 10 10 9 13 10 15 8 16 5', 'h');
    body.shape('10 13 13 11 17 11 19 13 17 16 13 18 11 16', 'a');
    body.line('12 14 14 13 17 13 16 15 13 16', 'g');
    body.dot(16, 13, 'f');
    const tongs = body.part(strike, -open, -14 * strike + 12 * load, 19, 17);
    tongs.shape('16 17 19 16 21 19 23 19 24 16 28 16 30 19 28 20 27 18 26 18 25 22 28 23 29 22 30 23 29 25 25 25 22 23 19 23', 'm');
    tongs.line('18 17 20 19 21 20 23 20 25 17 27 17', 'h');
    tongs.line('22 22 25 23 27 24', 'n');
    if (strike) tongs.shine(28, 21);
    body.line('11 23 9 25 9 27', 'g');
  }),

  protocol_warden: design('protocol', [[5, 27, 'a'], [12, 26, 'n'], [19, 27, 'g'], [25, 26, 'h']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob - 2);
    const rearLeg = art.part(-step, 0);
    rearLeg.shape('8 17 13 17 13 20 9 23 8 26 8 28 3 29 2 27 5 23 5 21', 's');
    rearLeg.line('4 26 6 25 7 22 10 20 11 18', 'm');
    rearLeg.dot(6, 25, 'g');
    const foreLeg = art.part(step, 0);
    foreLeg.shape('14 17 19 17 20 20 18 23 21 26 24 27 24 29 19 29 16 28 15 25 14 22 12 20', 'b');
    foreLeg.line('16 20 17 22 17 24 20 27 22 27', 'h');
    foreLeg.line('17 27 19 28 22 28', 'a');
    body.shape('3 17 4 12 6 10 4 6 5 3 8 3 10 5 13 3 16 4 19 7 19 11 22 14 21 18 17 19 14 22 10 22 9 20 5 19', 'b');
    body.fill('4 16 6 12 8 10 6 6 6 4 8 4 10 6 13 5 16 5 18 7 17 11 20 14 17 17 14 20 10 20 7 18', 'm');
    body.line('6 5 7 5 8 6 9 8', 'g');
    body.shape('8 7 11 5 15 5 19 7 18 10 17 12 13 14 10 12 8 11', 'h');
    body.fill('9 7 11 6 14 6 16 7 14 9 11 9 9 8', 'f');
    body.fill('10 10 13 9 17 8 18 9 16 11 13 12 11 12', 's');
    body.line('11 10 13 10 15 9 17 9', 'g');
    body.dot(16, 9, 'f');
    body.line('6 15 8 14 10 15 11 17', 'h');
    body.line('5 18 8 18 9 21 12 22', 'a');
    body.line('6 19 8 20 8 21', 'g');
    const shield = art.part(strike, -2 - load, -11 * strike + step * 3 + load * 8, 23, 16);
    shield.shape('13 16 16 12 16 8 19 6 23 7 26 4 30 3 29 7 27 10 30 12 29 15 31 18 28 20 25 24 22 28 21 24 17 22 17 20 14 20', 'b');
    shield.fill('15 16 18 13 18 9 20 8 23 9 27 5 29 4 28 7 25 11 28 12 28 15 30 17 27 19 24 23 23 25 22 23 19 21 19 19 16 19', 'h');
    shield.fill('17 16 20 13 20 10 23 10 24 12 27 13 26 16 28 17 25 19 23 22 20 20 20 18 18 18', 's');
    shield.fill('18 16 21 13 21 11 23 11 25 13 25 15 23 16 21 19 20 18', 'b');
    shield.line('16 17 19 16 21 18 21 20 23 22 25 19 28 17', open ? 'n' : 'g');
    shield.line('18 12 19 9 23 9 26 6 28 5', 'f');
    shield.line('21 13 24 13 25 14', 'm');
    shield.line('22 19 23 17 25 17 26 15', open ? 'n' : 'a');
    shield.dot(20, 11, 'm');
    shield.dot(27, 12, 'f');
    shield.dot(24, 22, 'f');
    if (strike) shield.line('28 16 30 15 31 15', 'f');
  }),

  protocol_seer: design('protocol', [[5, 25, 'a'], [11, 27, 'g'], [20, 27, 'n'], [26, 26, 'h']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const head = art.part(0, bob + load, step * 3, 16, 16);
    const rearLeg = art.part(-step, 0);
    rearLeg.shape('10 14 14 16 11 20 8 20 6 25 8 28 4 28 3 25 5 20 7 17', 'a');
    rearLeg.line('4 25 6 21 8 20 10 20', 'm');
    rearLeg.dot(6, 22, 'n');
    const foreLeg = art.part(step, 0);
    foreLeg.shape('14 16 18 15 20 20 22 22 23 27 26 28 22 29 20 27 20 24 16 21', 'b');
    foreLeg.line('19 20 21 23 21 25 23 28', 'h');
    foreLeg.dot(21, 24, 'g');
    art.part(-step, 0).shape('11 16 14 17 13 22 15 27 12 28 10 25 11 21', 'm');
    head.shape('4 12 6 8 11 5 13 3 18 3 22 6 23 9 25 11 24 15 20 18 15 20 9 18 6 17', 'b');
    head.fill('6 12 8 8 12 6 14 4 18 4 21 6 22 10 22 13 18 16 14 17 9 16', 'm');
    head.line('8 10 12 7 16 5 19 6', 'h');
    head.line('9 12 10 10 13 9 14 7', 's');
    head.line('7 14 9 16 12 16', 'a');
    const lens = head.part(strike, 0, -7 * load, 20, 12);
    lens.shape('10 13 12 10 16 9 19 7 23 7 27 8 30 11 30 14 27 17 22 18 18 16 14 17 11 16', 'h');
    lens.fill('12 13 15 11 19 10 22 8 26 9 28 11 28 14 25 16 22 16 18 15 14 15', 's');
    lens.line('12 12 16 10 19 10 21 8 24 8', 'f');
    lens.line('15 13 17 12 19 13', 'g');
    lens.dot(17, 13, 'h');
    lens.line('21 11 23 10 25 11 26 13 24 15 22 14 21 13', load || strike ? 'n' : 'a');
    lens.line('23 12 25 13 24 14', load || strike ? 'f' : 'n');
    lens.dot(24, 12, 'f');
    lens.dot(27, 14, 'g');
    if (strike) lens.line('29 11 31 10', 'n');
  }),

  protocol_rewriter: design('protocol', [[6, 25, 'a'], [12, 27, 'g'], [19, 28, 'h'], [24, 26, 'n']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob - 1);
    body.part(0, step, 6 * step, 11, 16).shape('8 16 11 17 10 23 7 24 6 28 3 28 4 24 5 22 4 19', 'a');
    body.part(step, 0, -6 * step, 17, 18).shape('14 19 20 17 21 20 20 24 22 27 19 29 17 27 17 25 13 22', 'b');
    body.shape('2 13 3 8 5 6 12 6 15 4 20 5 22 8 24 12 22 17 19 20 17 25 13 25 10 21 6 20 5 17', 'b');
    body.fill('3 12 5 8 12 8 16 5 20 6 22 10 23 13 20 16 16 18 13 22 11 20 7 18 6 15', 'm');
    body.line('4 10 6 8 12 8 16 6 19 7', 'h');
    body.shape('14 11 15 9 19 8 22 10 22 13 20 17 16 17 13 15', 'h');
    body.fill('15 10 18 9 20 9 21 11 18 11 16 12 15 12', 'f');
    body.fill('15 13 16 12 19 12 21 11 21 13 19 15 17 16 15 15', 's');
    body.line('16 14 18 14 20 13', 'g');
    body.dot(19, 13, 'f');
    body.fill('5 13 8 12 10 12 13 15 12 18 9 18 8 16 6 16', 's');
    body.line('6 13 8 13 9 15 11 15 11 17 13 17', 'a');
    body.line('6 14 7 14 8 15', 'n');
    body.dot(10, 16, 'n');
    body.line('13 20 15 21 17 19 18 18', 'h');
    const array = body.part(strike, -open, -9 * strike + 10 * load + step * 5, 21, 17);
    array.shape('19 20 21 15 25 12 26 9 29 7 31 8 28 11 28 14 25 18 24 23 20 24', 'a');
    array.line('22 17 25 15 27 12 27 10 30 8', 'n');
    array.line('20 21 22 22 24 20', 'h');
    array.line('25 13 24 12 25 10', 'g');
    array.dot(29, 9, 'f');
    if (strike) array.shine(28, 13, 'n');
  }),

  null_knight: design('null', [[5, 27, 'a'], [13, 25, 'h'], [19, 28, 'n'], [26, 27, 'g']], (art, pose) => {
    const { bob, step, strike, load } = pose;
    const body = art.part(0, bob + load);
    const mantle = body.part(-step, 0, -step * 5 - strike * 3, 12, 10);
    mantle.shape('3 22 4 15 7 10 6 7 10 4 13 7 16 12 13 18 11 22 9 26 3 28 1 26', 'a');
    mantle.fill('4 23 5 16 8 11 9 6 12 8 14 12 12 17 10 21 8 25 4 26', 'b');
    mantle.line('5 23 6 17 10 11', 'h');
    art.part(-step, 0).shape('9 18 15 19 14 23 12 25 11 28 6 28 6 25 8 22', 's');
    art.part(step, 0).shape('13 19 18 18 20 21 20 24 24 27 22 29 16 28 15 25 13 23', 'b');
    body.shape('8 11 13 8 19 8 24 10 24 14 21 16 20 21 16 25 11 23 9 20 8 17 5 16 5 13', 'm');
    body.fill('7 13 12 10 17 10 22 10 23 13 20 15 18 20 15 22 11 20 10 16 8 16', 'h');
    body.line('8 12 12 10 14 12 18 12 21 11', 'f');
    body.line('10 15 13 16 15 20 18 18 19 15', 'b');
    body.shape('13 9 12 6 12 3 15 4 18 2 20 3 21 7 22 10 19 13 16 13', 'b');
    body.fill('14 6 16 5 18 3 20 4 20 7 21 9 19 11 16 11', 'h');
    body.line('17 8 20 8 21 9', 's');
    body.dot(20, 8, 'g');
    const blade = body.part(strike, -strike, -19 * strike + 12 * load, 19, 19);
    blade.shape('16 21 17 18 21 16 22 13 24 14 26 8 29 4 30 6 28 14 26 18 27 20 25 22 22 20 19 23', 'm');
    blade.fill('23 16 27 9 29 6 29 9 27 14 25 17 24 19 22 18', 'h');
    blade.line('24 16 26 13 28 8 29 6', 'f');
    blade.dot(24, 19, 'g');
  }),

  zero_cantor: design('null', [[5, 26, 'a'], [11, 28, 'g'], [18, 26, 'n'], [25, 25, 'h']], (art, pose) => {
    const { bob, step, strike, open, load } = pose;
    const body = art.part(0, bob);
    const rear = body.part(-step, 0, -step * 7 - open * 7, 12, 14);
    rear.shape('11 13 8 9 5 10 3 14 2 21 4 26 8 25 9 21 14 18', 'a');
    rear.fill('4 17 5 12 7 11 11 14 12 18 8 21 7 24 5 23', 'm');
    rear.line('4 20 7 17 8 14', 'h');
    const robe = body.part(step, 0);
    robe.shape('8 17 11 12 14 11 17 13 19 18 18 24 21 27 16 28 12 26 10 28 6 27', 'b');
    robe.fill('10 17 12 14 15 14 17 17 16 23 18 26 14 25 12 22 10 26 8 26', 'm');
    robe.line('12 16 13 19 12 22 12 24', 'h');
    body.shape('9 12 7 9 8 5 11 3 16 2 20 3 22 7 21 9 20 12 17 15 13 15', 'h');
    body.fill('9 7 11 5 15 4 19 4 21 7 19 10 16 13 13 12 10 11', 'b');
    body.line('9 7 12 4 16 3 19 4 21 6', 'f');
    body.line('13 9 15 8 18 8 19 9', 'g');
    body.dot(16, 8, 'f');
    const lyre = body.part(strike, -open, -open * 9 + load * 8, 20, 17);
    lyre.shape('15 17 19 14 22 10 26 9 29 11 30 15 28 21 24 25 19 24 15 22', 'h');
    lyre.fill('17 18 21 15 23 11 26 10 28 11 28 15 26 20 23 23 20 23 17 21', 'm');
    lyre.shape('20 18 23 14 26 12 27 13 26 17 23 21 21 21', 's');
    lyre.line('22 19 24 16 24 14', strike || load ? 'f' : 'g');
    lyre.line('24 19 25 17 26 14', 'n');
  }),

  whiteout_mimic: design('null', [[6, 25, 'a'], [11, 27, 'f'], [19, 28, 'g'], [27, 25, 'n']], (art, pose) => {
    const { bob, step, strike, open, load, hit } = pose;
    const body = art.part(0, bob);
    body.part(-step - open, 0, -8 * step, 12, 16).shape('10 15 13 17 11 21 9 21 8 25 9 28 5 28 4 26 4 24 6 22 5 19 2 19 3 16 6 16 8 13', 'a');
    body.part(step, 0).shape('15 19 20 17 22 21 21 24 24 27 21 29 17 27 16 25 13 24', 'b');
    body.shape('4 12 7 11 7 9 11 9 11 5 14 5 15 2 19 2 21 4 24 4 25 7 28 7 28 10 25 12 25 16 21 18 21 21 18 21 15 24 11 22 8 20 8 17 3 17 3 15 5 14', 'h');
    body.fill('7 12 11 10 12 6 15 6 16 3 19 3 21 5 23 5 24 8 27 8 26 10 23 11 24 14 20 16 20 20 17 19 15 22 11 21 9 18 9 15', 'm');
    body.fill('12 10 12 7 16 6 17 4 20 4 21 6 24 7 24 9 22 11 20 11 20 13 16 15 12 13', 'f');
    body.line('12 16 15 16 15 18 18 18 20 17', 'a');
    body.line('16 8 18 7 22 8 22 10 20 10 19 12 17 12 16 11', 's');
    body.dot(20, 9, 'g');
    const echo = body.part(strike + open, -strike, -11 * strike + 9 * load, 21, 18);
    echo.shape('19 15 22 14 23 12 26 12 26 10 29 10 30 13 29 15 26 15 25 19 23 20 23 23 20 23 18 21', 'b');
    echo.fill('20 16 23 14 25 13 27 13 27 11 29 11 29 13 27 14 25 16 25 18 22 19 21 22 20 22', 'h');
    echo.line('22 16 24 16 24 14 26 14 28 12', strike || hit ? 'g' : 'f');
    if (strike) echo.dot(30, 15, 'f');
  }),
};
