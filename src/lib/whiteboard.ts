import type { CanvasArrow, CanvasBoardData, CanvasPoint, CanvasStickyNote } from '../types/types';

export const WIDTH = 900;
export const HEIGHT = 600;
export const STICKY_WIDTH = 174;
export const STICKY_HEIGHT = 122;
export const PALETTE = [
  { color: '#dc2626', label: 'Piros – Fájdalom / Gyulladás', paper: '#fee2e2' },
  { color: '#2563eb', label: 'Kék – Mobilizáció / Nyújtás', paper: '#dbeafe' },
  { color: '#16a34a', label: 'Zöld – Fejlődés / Erősítés', paper: '#dcfce7' },
  { color: '#d97706', label: 'Borostyán – Figyelmeztetés', paper: '#fef3c7' },
  { color: '#1e293b', label: 'Palaszürke – Általános', paper: '#e2e8f0' },
] as const;
export const stickyPaper = (color: string) => PALETTE.find(item => item.color === color)?.paper ?? '#f1f5f9';

const bodyOutline = 'M425 123 Q403 126 391 141 L373 204 361 255 347 290 Q343 308 352 315 L363 308 371 291 374 301 382 292 382 270 402 215 410 190 Q414 220 408 246 Q392 289 410 333 L416 401 412 475 408 516 Q394 529 404 537 L432 537 Q441 535 438 520 L442 476 449 407 450 338 451 407 458 476 462 520 Q459 535 468 537 L496 537 Q506 529 492 516 L488 475 484 401 490 333 Q508 289 492 246 Q486 220 490 190 L498 215 518 270 518 292 526 301 529 291 537 308 548 315 Q557 308 553 290 L539 255 527 204 509 141 Q497 126 475 123 L468 104 Q481 90 481 67 C481 21 419 21 419 67 Q419 90 432 104 Z';
const frontDetails = 'M430 70 h7 m26 0 h7 M450 73 l-3 10 h5 M443 91 q7 4 14 0 M432 111 q18 14 36 0 M411 145 q18 -9 39 5 q21 -14 39 -5 M450 151 v66 m-26 -34 q12 9 23 3 m6 0 q11 6 23 -3 M447 235 h6 M413 263 q19 8 37 39 q18 -31 37 -39 M423 389 q10 7 19 0 M458 389 q10 7 19 0 M422 402 v66 M478 402 v66';
const backDetails = 'M430 89 q20 10 40 0 M432 110 q18 14 36 0 M450 124 v158 M412 146 q0 30 28 44 l-8 -31 m56 -13 q0 30 -28 44 l8 -31 M420 251 q13 15 30 23 q17 -8 30 -23 M408 292 q15 21 42 13 q27 8 42 -13 M450 280 v26 M421 390 q10 -8 21 0 M458 390 q11 -8 21 0 M426 410 q-8 22 2 47 M474 410 q8 22 -2 47';

function arrowPoints(arrow: CanvasArrow): [CanvasPoint, CanvasPoint, CanvasPoint, CanvasPoint] {
  const start = { x: arrow.x1, y: arrow.y1 };
  const end = { x: arrow.x2, y: arrow.y2 };
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const length = Math.min(20, Math.hypot(end.x - start.x, end.y - start.y) * 0.6);
  const wing = (offset: number) => ({ x: end.x - length * Math.cos(angle + offset), y: end.y - length * Math.sin(angle + offset) });
  return [start, end, wing(-Math.PI / 6), wing(Math.PI / 6)];
}

function distance(point: CanvasPoint, a: CanvasPoint, b: CanvasPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0;
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

export function eraseAt(board: CanvasBoardData, point: CanvasPoint, tolerance: number): CanvasBoardData {
  const arrow = [...board.arrows].reverse().find(item => {
    const [start, end, left, right] = arrowPoints(item);
    return Math.min(distance(point, start, end), distance(point, end, left), distance(point, end, right)) <= tolerance;
  });
  if (arrow) return { ...board, arrows: board.arrows.filter(item => item.id !== arrow.id) };
  const stroke = [...board.strokes].reverse().find(item => item.points.some((b, i) =>
    distance(point, item.points[i - 1] ?? b, b) <= tolerance + item.size / 2));
  return stroke ? { ...board, strokes: board.strokes.filter(item => item.id !== stroke.id) } : board;
}

export function moveSticky(sticky: CanvasStickyNote, x: number, y: number): CanvasStickyNote {
  return { ...sticky, x: Math.max(0, Math.min(WIDTH - STICKY_WIDTH, x)), y: Math.max(0, Math.min(HEIGHT - STICKY_HEIGHT, y)) };
}

export function drawBoard(ctx: CanvasRenderingContext2D, board: CanvasBoardData, includeStickies = false) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (board.preset === 'grid') {
    ctx.fillStyle = '#b6c8d3';
    ctx.beginPath();
    for (let x = 14; x < WIDTH; x += 22) for (let y = 14; y < HEIGHT; y += 22) {
      ctx.moveTo(x + 1.25, y);
      ctx.arc(x, y, 1.25, 0, 2 * Math.PI);
    }
    ctx.fill();
  }
  if (board.preset === 'body-front' || board.preset === 'body-back') {
    const front = board.preset === 'body-front';
    const outline = new Path2D(bodyOutline);
    ctx.fillStyle = '#edf4f6';
    ctx.strokeStyle = '#829da9';
    ctx.lineWidth = 2.5;
    ctx.fill(outline);
    ctx.stroke(outline);
    ctx.strokeStyle = '#a4b9c3';
    ctx.lineWidth = 1.7;
    ctx.stroke(new Path2D(front ? frontDetails : backDetails));
    ctx.font = '600 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#617e8b';
    ctx.fillText(front ? 'ELÖLNÉZET' : 'HÁTULNÉZET', 450, 574);
    ctx.textAlign = 'start';
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of board.strokes) {
    const [first, ...rest] = stroke.points;
    if (!first) continue;
    ctx.globalAlpha = stroke.tool === 'highlighter' ? 0.28 : 1;
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    if (!rest.length) {
      ctx.arc(first.x, first.y, stroke.size / 2, 0, 2 * Math.PI);
      ctx.fill();
    } else {
      ctx.moveTo(first.x, first.y);
      for (const point of rest) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = 4;
  for (const arrow of board.arrows) {
    const [start, end, left, right] = arrowPoints(arrow);
    ctx.strokeStyle = arrow.color;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.moveTo(left.x, left.y);
    ctx.lineTo(end.x, end.y);
    ctx.lineTo(right.x, right.y);
    ctx.stroke();
  }
  if (includeStickies) for (const sticky of board.stickies) drawSticky(ctx, sticky);
}

function drawSticky(ctx: CanvasRenderingContext2D, sticky: CanvasStickyNote) {
  const { x, y } = sticky;
  ctx.fillStyle = stickyPaper(sticky.color);
  ctx.fillRect(x, y, STICKY_WIDTH, STICKY_HEIGHT);
  ctx.fillStyle = sticky.color;
  ctx.fillRect(x, y, STICKY_WIDTH, 4);
  ctx.fillStyle = '#1e293b';
  ctx.font = '14px sans-serif';
  const lines: string[] = [];
  for (const paragraph of sticky.text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/ +/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= STICKY_WIDTH - 18) { line = next; continue; }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (ctx.measureText(line + char).width > STICKY_WIDTH - 18) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  const visible = lines.slice(0, 5);
  if (lines.length > visible.length) {
    let last = visible[4];
    while (ctx.measureText(`${last}…`).width > STICKY_WIDTH - 18) last = last.slice(0, -1);
    visible[4] = `${last}…`;
  }
  visible.forEach((line, i) => ctx.fillText(line, x + 9, y + 32 + 17 * i));
}

export async function exportBoard(board: CanvasBoardData) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * 2;
  canvas.height = HEIGHT * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('A böngésző nem tudja előállítani a képet.');
  ctx.scale(2, 2);
  drawBoard(ctx, board, true);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result =>
    result ? resolve(result) : reject(new Error('Nem sikerült elkészíteni a PNG-képet.')), 'image/png'));
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'physioplan-tabla.png';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
