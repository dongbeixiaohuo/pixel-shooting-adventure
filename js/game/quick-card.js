// Generate only on explicit download. All text is derived from the settled
// local run. Never draw user input, a player name, identifiers or the page URL.
export function saveQuickCard(run, banner) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 880;
  const g = canvas.getContext('2d');
  const ink = '#071322', snow = '#eaf8ff', gold = '#ffcd71', ice = '#74fce8', dim = '#9eb4ce';
  const box = (x, y, w, h, color) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };
  const label = (text, x, y, size, color, max = 900) => {
    g.fillStyle = color;
    g.font = 'bold ' + size + 'px "Microsoft YaHei", sans-serif';
    g.fillText(text, x, y, max);
  };
  box(0, 0, 1080, 880, ink);
  if (banner?.naturalWidth) g.drawImage(banner, 0, 0, 1080, 360);
  label('棱 镜 纪 元', 64, 109, 32, gold);
  label('时骸猎手', 58, 205, 80, snow);
  label('你行动，世界才行动', 64, 273, 29, ice);
  box(0, 360, 1080, 3, '#346176');
  box(0, 360, 350, 3, ice);
  const title = run.victory ? (run.hits ? '短局通关' : '无伤通关') : '止步 ' + run.stage + ' / 4';
  label(title + (run.rush && run.victory ? '  ' + run.rush.grade : ''), 60, 448, 47, gold);
  label(run.score, 53, 574, 116, snow, 445);
  label('本局流派', 552, 444, 30, dim);
  label(run.rush?.art || run.build, 550, 512, 48, ice, 460);
  if (run.guardian) label((run.victory ? '击败  ' : '迎战  ') + run.guardian, 552, 574, 32, snow, 470);
  box(56, 625, 968, 134, '#102638');
  for (const [i, [name, value]] of [['用时', run.seconds + ' 秒'], ['最大连击', run.combo],
    ['裂时斩', run.casts], ['受伤次数', run.hits]].entries()) {
    const x = 90 + i * 242;
    if (i) box(x - 36, 650, 2, 85, '#31506a');
    label(name, x, 674, 28, dim);
    label(value, x, 731, 43, snow, 190);
  }
  label('短局战报   /   ' + (run.path || '回旋双刃'), 58, 832, 29, dim, 590);
  g.textAlign = 'right';
  label(location.hostname === 'ldante.jarvis3000.com' ? location.hostname : '松手停时，再动出斩', 1020, 832, 30, ice);
  const link = document.createElement('a');
  link.download = '时骸猎手-' + run.score + '.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}
