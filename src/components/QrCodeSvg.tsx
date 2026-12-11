import React from 'react';

interface QrCodeSvgProps {
  value: string;
  size?: number;
}

// Deterministic high-contrast matrix SVG visual for FARMA livestock QR tags
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 96 }) => {
  const grid = 21;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= grid - 7;
    const inBottomLeft = r >= grid - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const finderFilled = (r: number, c: number) => {
    const lr = r >= grid - 7 ? r - (grid - 7) : r;
    const lc = c >= grid - 7 ? c - (grid - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  const rects: React.ReactElement[] = [];
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      let filled = false;
      if (isFinder(r, c)) {
        filled = finderFilled(r, c);
      } else if (r === 6 || c === 6) {
        filled = (r + c) % 2 === 0;
      } else {
        const seed = (hash ^ (r * 31 + c * 17) ^ value.charCodeAt((r + c) % Math.max(1, value.length))) >>> 0;
        filled = (seed & 1) === 1;
      }
      if (filled) {
        rects.push(<rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0F172A" />);
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${grid} ${grid}`}
      className="bg-white p-1.5 border border-slate-200 rounded-lg shrink-0"
      role="img"
      aria-label={`QR tag for ${value}`}
    >
      <rect width={grid} height={grid} fill="#FFFFFF" />
      {rects}
    </svg>
  );
};
