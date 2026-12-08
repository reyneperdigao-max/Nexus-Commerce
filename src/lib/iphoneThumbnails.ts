// Generates crisp, lightweight (~1.2KB) executive studio SVG thumbnails for iPhone models & finishes
// Designed for instant dark-mode rendering and safe Firestore persistence (< 750KB limit).

interface FinishPalette {
  bodyStart: string;
  bodyEnd: string;
  rim: string;
  island: string;
  highlight: string;
}

function detectFinishPalette(text: string): FinishPalette {
  const lower = (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/(titanio\s*deserto|desert|dourado|gold|bronze)/.test(lower)) {
    return {
      bodyStart: '#A68D6F',
      bodyEnd: '#6E5A42',
      rim: '#D6BF9E',
      island: '#7A644B',
      highlight: '#F3E5CE',
    };
  }
  if (/(titanio\s*natural|natural\s*titanium|\bnatural\b|cinza\s*claro)/.test(lower)) {
    return {
      bodyStart: '#8C8881',
      bodyEnd: '#5D5A54',
      rim: '#C2BEB6',
      island: '#6A6760',
      highlight: '#EAE7E0',
    };
  }
  if (/(branco|white|estelar|starlight|prata|silver)/.test(lower)) {
    return {
      bodyStart: '#E2E5E9',
      bodyEnd: '#B9C0C9',
      rim: '#FFFFFF',
      island: '#CBD2DB',
      highlight: '#FFFFFF',
    };
  }
  if (/(azul|blue|ultramarino|ultramarine|sierra|pacific)/.test(lower)) {
    return {
      bodyStart: '#304766',
      bodyEnd: '#1B2A3E',
      rim: '#5979A3',
      island: '#22344D',
      highlight: '#8EB2E0',
    };
  }
  if (/(roxo|purple|deep\s*purple|lavanda|lilac)/.test(lower)) {
    return {
      bodyStart: '#524268',
      bodyEnd: '#312640',
      rim: '#7F6A9C',
      island: '#3D3050',
      highlight: '#B49ED1',
    };
  }
  if (/(rosa|pink)/.test(lower)) {
    return {
      bodyStart: '#CE98A6',
      bodyEnd: '#9E6B78',
      rim: '#F0C5D0',
      island: '#AF7C89',
      highlight: '#FCE3E9',
    };
  }
  if (/(verde|green|alpine)/.test(lower)) {
    return {
      bodyStart: '#3D5747',
      bodyEnd: '#25362C',
      rim: '#628570',
      island: '#2D4235',
      highlight: '#8BB39B',
    };
  }
  if (/(vermelho|red)/.test(lower)) {
    return {
      bodyStart: '#962E35',
      bodyEnd: '#5E1A1E',
      rim: '#C74A53',
      island: '#732126',
      highlight: '#EC8289',
    };
  }
  if (/(amarelo|yellow)/.test(lower)) {
    return {
      bodyStart: '#C9AE57',
      bodyEnd: '#8E772E',
      rim: '#EBCE73',
      island: '#9E8538',
      highlight: '#FFF0B3',
    };
  }
  // Default: Black Titanium / Space Black / Midnight / Graphite
  return {
    bodyStart: '#23262E',
    bodyEnd: '#0E1014',
    rim: '#4A505E',
    island: '#161920',
    highlight: '#737B8C',
  };
}

function detectCameraLayout(modelText: string): 'triple' | 'dual-vertical' | 'dual-diagonal' | 'single' {
  const lower = (modelText || '').toLowerCase();
  if (/\bpro(\s*max)?\b/.test(lower)) {
    return 'triple';
  }
  if (/\biphone\s*(16|17)\b/.test(lower) && !/\bpro\b/.test(lower)) {
    return 'dual-vertical';
  }
  if (/\biphone\s*(13|14|15)\b/.test(lower)) {
    return 'dual-diagonal';
  }
  if (/\biphone\s*(11|12|x|xs|xr)\b/.test(lower)) {
    if (/\bxr\b|\bse\b/.test(lower)) return 'single';
    return 'dual-vertical';
  }
  if (/\bse\b|\b8\b|\b7\b/.test(lower)) {
    return 'single';
  }
  return 'triple';
}

export function getIphoneThumbnail(modelName: string, colorHint?: string): string {
  const combined = `${modelName || ''} ${colorHint || ''}`.trim();
  const palette = detectFinishPalette(combined);
  const camLayout = detectCameraLayout(combined);

  let cameraSvg = '';
  if (camLayout === 'triple') {
    cameraSvg = `
      <rect x="40" y="25" width="28" height="28" rx="7" fill="${palette.island}" stroke="${palette.rim}" stroke-opacity="0.45" stroke-width="0.9"/>
      <circle cx="48.5" cy="33.5" r="4.6" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="48.5" cy="33.5" r="2" fill="#1C2436"/>
      <circle cx="48.5" cy="44.5" r="4.6" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="48.5" cy="44.5" r="2" fill="#1C2436"/>
      <circle cx="59.5" cy="39" r="4.6" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="59.5" cy="39" r="2" fill="#1C2436"/>
      <circle cx="59.5" cy="31" r="1.7" fill="#E5DFC5" opacity="0.85"/>
      <circle cx="59.5" cy="46.5" r="1.4" fill="#090B0E"/>
    `;
  } else if (camLayout === 'dual-diagonal') {
    cameraSvg = `
      <rect x="40" y="25" width="26" height="26" rx="7" fill="${palette.island}" stroke="${palette.rim}" stroke-opacity="0.45" stroke-width="0.9"/>
      <circle cx="47.8" cy="32.8" r="4.5" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="47.8" cy="32.8" r="1.9" fill="#1C2436"/>
      <circle cx="58.2" cy="43.2" r="4.5" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="58.2" cy="43.2" r="1.9" fill="#1C2436"/>
      <circle cx="58.2" cy="32.2" r="1.6" fill="#E5DFC5" opacity="0.85"/>
    `;
  } else if (camLayout === 'dual-vertical') {
    cameraSvg = `
      <rect x="40.5" y="25.5" width="17" height="29" rx="8.5" fill="${palette.island}" stroke="${palette.rim}" stroke-opacity="0.45" stroke-width="0.9"/>
      <circle cx="49" cy="33.5" r="4.4" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="49" cy="33.5" r="1.8" fill="#1C2436"/>
      <circle cx="49" cy="46.2" r="4.4" fill="#07080A" stroke="${palette.highlight}" stroke-opacity="0.5" stroke-width="0.8"/>
      <circle cx="49" cy="46.2" r="1.8" fill="#1C2436"/>
      <circle cx="62" cy="35" r="1.7" fill="#E5DFC5" opacity="0.85"/>
    `;
  } else {
    cameraSvg = `
      <circle cx="48" cy="34" r="5.5" fill="#07080A" stroke="${palette.rim}" stroke-opacity="0.55" stroke-width="1"/>
      <circle cx="48" cy="34" r="2.2" fill="#1C2436"/>
      <circle cx="58" cy="34" r="1.7" fill="#E5DFC5" opacity="0.85"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="#1B1E26"/>
      <stop offset="100%" stop-color="#050608"/>
    </radialGradient>
    <linearGradient id="chassis" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${palette.bodyStart}"/>
      <stop offset="100%" stop-color="${palette.bodyEnd}"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.22"/>
      <stop offset="45%" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" fill="url(#bg)"/>
  <ellipse cx="60" cy="108" rx="28" ry="4" fill="#000000" opacity="0.7"/>
  <rect x="34" y="16" width="52" height="90" rx="12" fill="url(#chassis)" stroke="${palette.rim}" stroke-width="1.4" stroke-opacity="0.75"/>
  <rect x="35.2" y="17.2" width="49.6" height="87.6" rx="11" fill="url(#sheen)"/>
  ${cameraSvg}
  <circle cx="60" cy="64" r="5.2" fill="${palette.highlight}" opacity="0.16"/>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
