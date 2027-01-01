import type { BlockType, LibraryItemType } from '@/types/database';

export interface DemoBlockSeed {
  type: BlockType;
  title: string;
  points: number;
  content_json: Record<string, unknown>;
}

export interface DemoLibrarySeed {
  tab_name: string;
  category_tag: string;
  title: string;
  item_type: LibraryItemType;
  content_json: Record<string, unknown>;
}

export const THREEJS_DIPOLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: radial-gradient(circle at center, #0d1b4c 0%, #050b2e 100%);
    color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif;
    overflow: hidden;
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  #hud {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    pointer-events: none;
    z-index: 2;
  }
  .pill {
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(251, 191, 36, 0.4);
    border-radius: 999px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
    color: #fef3c7;
    pointer-events: auto;
  }
  .controls {
    display: flex;
    gap: 8px;
    pointer-events: auto;
  }
  button {
    background: #f59e0b;
    color: #0f172a;
    border: none;
    border-radius: 999px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  canvas { display: block; width: 100%; height: 100%; cursor: grab; }
  canvas:active { cursor: grabbing; }
</style>
</head>
<body>
<div id="hud">
  <div class="pill">3D Electric Dipole Field · Drag to orbit</div>
  <div class="controls">
    <button id="toggleSpin">Pause Spin</button>
  </div>
</div>
<canvas id="scene"></canvas>
<script>
const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');
let W = 0, H = 0;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.clientWidth;
  H = canvas.clientHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

let yaw = 0.45, pitch = 0.35, autoSpin = true;
let dragging = false, lastX = 0, lastY = 0;
document.getElementById('toggleSpin').addEventListener('click', (e) => {
  autoSpin = !autoSpin;
  e.target.textContent = autoSpin ? 'Pause Spin' : 'Resume Spin';
});
canvas.addEventListener('pointerdown', (e) => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointerup', () => dragging = false);
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw += (e.clientX - lastX) * 0.008;
  pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - lastY) * 0.008));
  lastX = e.clientX; lastY = e.clientY;
});

function project(x, y, z) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  const dist = 5.2;
  const scale = Math.min(W, H) * 0.72 / (dist + z2);
  return { sx: W / 2 + x1 * scale, sy: H / 2 - y2 * scale, z: z2, scale };
}

const d = 0.85;
function fieldAt(x, y, z) {
  const rx1 = x + d, rx2 = x - d;
  const r1 = Math.pow(rx1*rx1 + y*y + z*z + 0.015, 1.5);
  const r2 = Math.pow(rx2*rx2 + y*y + z*z + 0.015, 1.5);
  return [rx1/r1 - rx2/r2, y/r1 - y/r2, z/r1 - z/r2];
}

// Precompute 3D dipole field streamlines
const lines = [];
const rings = [0.22, 0.45];
for (const rad of rings) {
  const count = rad < 0.3 ? 6 : 8;
  for (let i = 0; i < count; i++) {
    const phi = (i / count) * Math.PI * 2;
    let x = -d + Math.cos(phi) * 0.14;
    let y = Math.sin(phi) * rad;
    let z = Math.cos(phi) * rad * (rad < 0.3 ? 0.65 : 1.0);
    const pts = [];
    for (let s = 0; s < 140; s++) {
      pts.push([x, y, z]);
      const [ex, ey, ez] = fieldAt(x, y, z);
      const mag = Math.hypot(ex, ey, ez) || 1;
      const step = 0.055;
      x += (ex / mag) * step;
      y += (ey / mag) * step;
      z += (ez / mag) * step;
      if (Math.hypot(x - d, y, z) < 0.16 || Math.hypot(x, y, z) > 3.2) {
        pts.push([x, y, z]);
        break;
      }
    }
    lines.push(pts);
  }
}

let t = 0;
function draw() {
  if (autoSpin && !dragging) yaw += 0.008;
  t += 0.03;
  ctx.clearRect(0, 0, W, H);

  // Equipotential grid ring in YZ plane (x = 0)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let a = 0; a <= 48; a++) {
    const ang = (a / 48) * Math.PI * 2;
    const p = project(0, Math.sin(ang) * 1.65, Math.cos(ang) * 1.65);
    if (a === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.stroke();

  // Streamlines
  for (const pts of lines) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = project(pts[i][0], pts[i][1], pts[i][2]);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Animated pulse dot along field line
    const idx = Math.floor((t * 14) % Math.max(1, pts.length - 1));
    const dot = project(pts[idx][0], pts[idx][1], pts[idx][2]);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(dot.sx, dot.sy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw +q and -q sorted by depth
  const charges = [
    { x: -d, label: '+q', color: '#ef4444', glow: 'rgba(239,68,68,0.4)' },
    { x: d, label: '-q', color: '#3b82f6', glow: 'rgba(59,130,246,0.4)' }
  ].map(c => ({ ...c, p: project(c.x, 0, 0) }))
   .sort((a, b) => b.p.z - a.p.z);

  for (const c of charges) {
    const r = Math.max(14, c.p.scale * 0.16);
    const grad = ctx.createRadialGradient(c.p.sx - r*0.3, c.p.sy - r*0.3, 2, c.p.sx, c.p.sy, r*1.7);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, c.color);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c.p.sx, c.p.sy, r*1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(c.p.sx, c.p.sy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c.label, c.p.sx, c.p.sy);
  }

  requestAnimationFrame(draw);
}
draw();
</script>
</body>
</html>`;

export const DEMO_EFW_CLASSROOM = {
  title: 'EFW (Electromagnetic Field & Waves)',
  description:
    'Interactive electrostatics, Maxwell equations, boundary conditions, and 3D field visualization.',
  lectureTitle: 'Lecture 1 · Electrostatics & Gauss’s Law',
};

export const DEMO_EFW_BLOCKS: DemoBlockSeed[] = [
  {
    type: 'content',
    title: '1. Electric Field & Gauss’s Law Overview',
    points: 0,
    content_json: {
      markdown: `### Electric Flux & Symmetry

Gauss's Law connects the net electric flux $\\Phi_E$ through any closed surface $S$ to the total enclosed charge $Q_{\\text{enc}}$:

$$\\Phi_E = \\oint_S \\vec{E} \\cdot d\\vec{A} = \\frac{Q_{\\text{enc}}}{\\varepsilon_0}$$

| Charge Distribution | Gaussian Surface | Field Magnitude |
| --- | --- | --- |
| Point charge $q$ | Concentric sphere ($r$) | $E = \\frac{q}{4\\pi\\varepsilon_0 r^2}$ |
| Infinite line ($\\lambda$) | Coaxial cylinder ($\\rho$) | $E = \\frac{\\lambda}{2\\pi\\varepsilon_0 \\rho}$ |
| Infinite sheet ($\\sigma$) | Pillbox normal to sheet | $E = \\frac{\\sigma}{2\\varepsilon_0}$ |`,
      revealBullets: [
        'Field lines originate on positive charges and terminate on negative charges.',
        'Choose a Gaussian surface where $\\vec{E}$ is either constant and parallel to $d\\vec{A}$ or perpendicular ($\\vec{E}\\cdot d\\vec{A}=0$).',
        'In differential form, Gauss’s law becomes $\\nabla \\cdot \\vec{E} = \\frac{\\rho}{\\varepsilon_0}$.',
      ],
      calloutTitle: 'Exam Tip: Symmetry First',
      calloutBody:
        'Gauss’s Law is **always true**, yet it is only useful for computing $\\vec{E}$ directly when spherical, cylindrical, or planar symmetry exists.',
      calloutTone: 'tip',
      transition: 'slide',
      bulletAnimation: 'spotlight',
      speakerNotes:
        'Remind Commerce/Arts NEP attendees that flux works just like total rain passing through a net or light escaping a bulb.',
      intuitionMarkdown:
        'Imagine a bright lightbulb sealed inside either a tiny glass marble or a giant room. Whether the container is small or huge, **100% of the light still passes through the walls** — only the bulb brightness ($Q_{\\text{enc}}$) sets total outflow!',
      jargonTerms: [
        {
          term: 'Electric Flux',
          plain: 'Total invisible force lines piercing outward through a closed surface area.',
        },
        {
          term: 'Gaussian Surface',
          plain: 'An imaginary 3D wrapper drawn around charges to measure total outflow cleanly.',
        },
        {
          term: 'Permittivity (ε₀)',
          plain: 'A vacuum constant measuring how easily empty space lets electric fields stretch across it.',
        },
      ],
    },
  },
  {
    type: 'scq',
    title: '2. Flux Through Closed Surfaces (SCQ)',
    points: 10,
    content_json: {
      prompt:
        'A point charge $+Q$ sits at the center of a spherical shell of radius $R$, and another identical charge $+Q$ sits at the center of a cube of side $2R$. How does the total electric flux through the sphere compare to the cube?',
      options: [
        'Flux through the sphere is greater because its surface area is smaller at corners',
        'Flux through both surfaces is identical ($\\Phi = Q / \\varepsilon_0$)',
        'Flux through the cube is larger by a factor of $6/\\pi$',
        'Flux depends on the permittivity inside the surface material only',
      ],
      correctIndex: 1,
      explanation:
        'By Gauss’s Law, $\\Phi_E = Q_{\\text{enc}}/\\varepsilon_0$ depends **only** on the enclosed charge, regardless of surface shape or size.',
    },
  },
  {
    type: 'mcq',
    title: '3. Electrostatic Field Properties (MCQ)',
    points: 15,
    content_json: {
      prompt:
        'Which of the following statements are **always true** for a static electric field $\\vec{E}$ in free space? *(Select all that apply)*',
      options: [
        'Its curl is zero: $\\nabla \\times \\vec{E} = 0$',
        'The line integral $\\oint \\vec{E} \\cdot d\\vec{l}$ around any closed loop is zero',
        'Electric field lines can form closed loops without charges',
        '$\\vec{E}$ points in the direction of decreasing electric potential ($\\vec{E} = -\\nabla V$)',
      ],
      correctIndices: [0, 1, 3],
      explanation:
        'Static electric fields are conservative: $\\nabla \\times \\vec{E} = 0$, closed-loop work is zero, and $\\vec{E} = -\\nabla V$. Closed field loops only occur with time-varying magnetic fields.',
    },
  },
  {
    type: 'true_false',
    title: '4. Conductors in Equilibrium (T/F)',
    points: 10,
    content_json: {
      prompt:
        'Inside the bulk material of an ideal conductor in electrostatic equilibrium, the net electric field $\\vec{E}$ is strictly zero even when an external electric field is applied.',
      correctBoolean: true,
      explanation:
        'Free electrons redistribute on the conductor’s surface until their induced internal field exactly cancels the external field inside the conductor.',
    },
  },
  {
    type: 'nat',
    title: '5. Fundamental Force Law (Word Cloud)',
    points: 10,
    content_json: {
      prompt:
        'Name the fundamental law that expresses the electrostatic force $F = \\frac{1}{4\\pi\\varepsilon_0}\\frac{|q_1 q_2|}{r^2}$ between two stationary point charges:',
      mode: 'text',
      acceptedAnswers: ["Coulomb's Law", 'Coulombs Law', 'Coulomb Law'],
      placeholder: "e.g. Coulomb's Law",
      explanation:
        "**Coulomb's Law** describes the inverse-square electrostatic force between stationary point charges.",
    },
  },
  {
    type: 'drag_drop',
    title: '6. Match Maxwell’s Equations',
    points: 15,
    content_json: {
      prompt:
        'Match each electromagnetic law on the left with its physical meaning or expression:',
      variant: 'match_pairs',
      pairs: [
        {
          id: 'p1',
          left: "Gauss's Law (Electric)",
          right: 'Divergence of E equals charge density over epsilon_0',
        },
        {
          id: 'p2',
          left: "Gauss's Law (Magnetic)",
          right: 'Net magnetic flux through any closed surface is zero',
        },
        {
          id: 'p3',
          left: "Faraday's Law",
          right: 'Time-varying magnetic flux induces circulating E-field',
        },
        {
          id: 'p4',
          left: 'Ampere-Maxwell Law',
          right: 'Current plus displacement current produces curl of B',
        },
      ],
      explanation:
        'Together these four equations form the complete foundation of classical electromagnetism.',
    },
  },
  {
    type: 'fill_blank',
    title: '7. Gauss’s Law Statement (Fill in Blank)',
    points: 10,
    content_json: {
      prompt: 'Complete the integral principle of Gauss’s Law:',
      template:
        'The net outward electric flux through a closed surface equals the enclosed {{blank}} divided by free-space {{blank}}.',
      acceptedPerBlank: ['charge|q|q_enc', 'permittivity|epsilon_0|epsilon'],
      explanation:
        'Flux equals enclosed **charge** divided by free-space **permittivity** ($\\varepsilon_0$).',
    },
  },
  {
    type: 'embed',
    title: '8. 3D Rotating Electric Dipole Field',
    points: 0,
    content_json: {
      description:
        'Interactive 3D visualization of an electric dipole ($+q$ and $-q$). Drag to orbit around the field lines and watch field pulses travel from positive to negative charge.',
      mode: 'html',
      html: THREEJS_DIPOLE_HTML,
      height: 430,
    },
  },
];

export const DEMO_EFW_LIBRARY: DemoLibrarySeed[] = [
  {
    tab_name: 'Cheat sheet',
    category_tag: 'Maxwell Equations',
    title: "Maxwell's Equations Recap (Differential & Integral)",
    item_type: 'table',
    content_json: {
      headers: ['Law', 'Differential Form'],
      rows: [
        ["Gauss's Law (E)", '$\\nabla \\cdot \\vec{E} = \\frac{\\rho}{\\varepsilon_0}$'],
        ["Gauss's Law (B)", '$\\nabla \\cdot \\vec{B} = 0$'],
        ["Faraday's Law", '$\\nabla \\times \\vec{E} = -\\frac{\\partial \\vec{B}}{\\partial t}$'],
        [
          'Ampère-Maxwell',
          '$\\nabla \\times \\vec{B} = \\mu_0 \\vec{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\vec{E}}{\\partial t}$',
        ],
      ],
    },
  },
  {
    tab_name: 'Notes & Prompts',
    category_tag: 'Problem Solving',
    title: '3-Step Gaussian Surface Selection Guide',
    item_type: 'accordion',
    content_json: {
      markdown: `1. **Identify Symmetry:** Spherical (point/ball), cylindrical (wire/cable), or planar (slab/sheet).\n2. **Pick Surface Passing Through Evaluation Point:** Ensure $\\vec{E}$ is uniform on caps or curved walls.\n3. **Compute $Q_{\\text{enc}}$:** Integrate $\\int \\rho \\, dV$ carefully if charge density $\\rho(r)$ is non-uniform!`,
      copyText:
        '1. Identify Symmetry (Spherical, Cylindrical, Planar)\n2. Pick Surface Passing Through Evaluation Point\n3. Integrate Q_enc carefully if non-uniform',
    },
  },
  {
    tab_name: 'Checklists',
    category_tag: 'Exam Prep',
    title: 'Week 1 Electrostatics Mastery Checklist',
    item_type: 'checklist',
    content_json: {
      description: 'Tick off each skill as you master it:',
      items: [
        'Compute net force using Coulomb’s Law vector superposition',
        'Derive E-field for sphere, cylinder, and infinite sheet via Gauss’s Law',
        'Convert between E-field and electrostatic potential V(r)',
        'Verify boundary conditions for normal D and tangential E',
      ],
    },
  },
  {
    tab_name: 'Important Qs',
    category_tag: 'High-Yield',
    title: 'Why is the electric field zero inside a hollow conducting shell?',
    item_type: 'accordion',
    content_json: {
      markdown:
        'By drawing a spherical Gaussian surface inside the cavity (with no enclosed free charge), $\\oint \\vec{E}\\cdot d\\vec{A} = 0$. Combined with $\\nabla \\times \\vec{E} = 0$ and constant potential on the inner conductor wall, $\\vec{E} = 0$ throughout the empty cavity.',
    },
  },
  {
    tab_name: 'Glossary',
    category_tag: 'Core Terms',
    title: 'Essential Electrostatics Definitions',
    item_type: 'glossary',
    content_json: {
      entries: [
        {
          term: 'Permittivity ($\\varepsilon_0$)',
          definition:
            'Vacuum dielectric constant ($8.854 \\times 10^{-12}\\text{ F/m}$) governing electric field strength.',
        },
        {
          term: 'Electric Flux ($\\Phi_E$)',
          definition:
            'Surface integral $\\int_S \\vec{E}\\cdot d\\vec{A}$ measuring field flow through an area.',
        },
        {
          term: 'Displacement Current',
          definition:
            '$\\varepsilon_0 \\frac{\\partial \\vec{E}}{\\partial t}$ term added by Maxwell ensuring charge conservation.',
        },
      ],
    },
  },
];
