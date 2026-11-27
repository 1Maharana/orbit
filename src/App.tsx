import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { useRef, useState, type PointerEvent } from "react";import {
  Folder,
  Globe,
  Code2,
  Terminal,
  Image,
  Music2,
  Settings2,
  Mail,
  Orbit,
  Command,
} from "lucide-react";
import "./App.css";

const SIZE = 560;
const CENTER = SIZE / 2;
const INNER_RADIUS = 112;
const OUTER_RADIUS = 260;

const menuItems = [
  { label: "Browser", icon: Globe, angle: -90, description: "Open your browser" },
  { label: "Code", icon: Code2, angle: -45, description: "Open development tools" },
  { label: "Terminal", icon: Terminal, angle: 0, description: "Open terminal" },
  { label: "Files", icon: Folder, angle: 45, description: "Open file explorer" },
  { label: "Design", icon: Image, angle: 90, description: "Open design tools" },
  { label: "Music", icon: Music2, angle: 135, description: "Open music" },
  { label: "Settings", icon: Settings2, angle: 180, description: "Open settings" },
  { label: "Mail", icon: Mail, angle: 225, description: "Open email" },
];

function polarToCartesian(radius: number, angle: number) {
  const radians = (angle * Math.PI) / 180;

  return {
    x: CENTER + radius * Math.cos(radians),
    y: CENTER + radius * Math.sin(radians),
  };
}

function createSectorPath(angle: number) {
  const startAngle = angle - 22.5;
  const endAngle = angle + 22.5;

  const outerStart = polarToCartesian(OUTER_RADIUS, startAngle);
  const outerEnd = polarToCartesian(OUTER_RADIUS, endAngle);
  const innerStart = polarToCartesian(INNER_RADIUS, startAngle);
  const innerEnd = polarToCartesian(INNER_RADIUS, endAngle);

  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${OUTER_RADIUS} ${OUTER_RADIUS} 0 0 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${INNER_RADIUS} ${INNER_RADIUS} 0 0 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ");
}

function App() {
  const radialRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState("Move your mouse in any direction");

  useEffect(() => {
  let unlisten: (() => void) | undefined;
  let cancelled = false;

  listen<number>("orbit-direction", (event) => {
    const index = event.payload;

    if (index === -1) {
      setSelected(null);
      setMessage("Move towards a direction");
      return;
    }

    setSelected(index);
    setMessage(`${menuItems[index].label} selected`);
  }).then((stopListening) => {
    if (cancelled) {
      stopListening();
    } else {
      unlisten = stopListening;
    }
  });

  return () => {
    cancelled = true;
    unlisten?.();
  };
}, []);

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
  const radial = radialRef.current;

  if (!radial) return;

  // Get the actual centre of the radial menu
  const rect = radial.getBoundingClientRect();

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  // Calculate mouse position relative to the centre
  const x = event.clientX - centerX;
  const y = event.clientY - centerY;

  const distance = Math.sqrt(x * x + y * y);

  // Keep the centre as a neutral zone
  if (distance < rect.width * (112 / 560)) {
    setSelected(null);
    setMessage("Move towards a direction");
    return;
  }

  // Calculate direction irrespective of distance
  const angle = Math.atan2(y, x);

  // Divide 360 degrees into 8 equal sections
  const index =
    (Math.round((angle + Math.PI / 2) / (Math.PI / 4)) + 8) % 8;

  setSelected(index);
  setMessage(`${menuItems[index].label} selected`);
}

  function handlePointerUp() {
    if (selected !== null) {
      setMessage(`${menuItems[selected].label} selected — launcher coming soon`);
    }
  }

  return (
    <main className="orbit-app">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <Orbit size={21} />
          </div>
          <div>
            <h1>ORBIT</h1>
            <span>YOUR PERSONAL LAUNCHER</span>
          </div>
        </div>

        <div className="topbar-right">
          <span className="status-dot" />
          <span>Preview mode</span>
        </div>
      </header>

      <section className="main-content" onPointerMove={handlePointerMove}>
        <div className="intro">
          <span className="eyebrow">PRODUCTIVITY, REIMAGINED</span>
          <h2>Your workspace, <span>one gesture away.</span></h2>
          <p>
            Navigate your digital world through a single radial interface.
          </p>
        </div>

        <section className="main-content">
          <div className="radial-glow" />

          <svg
            className="radial-svg"
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <radialGradient id="glassBase">
                <stop offset="0%" stopColor="#252b3c" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#121522" stopOpacity="0.88" />
              </radialGradient>

              <linearGradient id="selectedGlass" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#9a8cff" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#4ba9ff" stopOpacity="0.30" />
              </linearGradient>
            </defs>

            <circle
              cx={CENTER}
              cy={CENTER}
              r={OUTER_RADIUS}
              fill="url(#glassBase)"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.5"
            />

            {menuItems.map((item, index) => (
              <path
                key={item.label}
                d={createSectorPath(item.angle)}
                className={`sector ${
                  selected === index ? "sector-active" : ""
                }`}
                fill={
                  selected === index
                    ? "url(#selectedGlass)"
                    : "rgba(255,255,255,0.035)"
                }
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="1.5"
              />
            ))}

            <circle
              cx={CENTER}
              cy={CENTER}
              r={INNER_RADIUS - 3}
              fill="#171c2b"
              stroke="rgba(255,255,255,0.20)"
              strokeWidth="1.5"
            />

            <circle
              cx={CENTER}
              cy={CENTER}
              r={INNER_RADIUS - 12}
              fill="none"
              stroke="rgba(255,255,255,0.09)"
            />
          </svg>

          {menuItems.map((item, index) => {
            const radians = (item.angle * Math.PI) / 180;
            const Icon = item.icon;

            const x = 50 + (Math.cos(radians) * 183 / SIZE) * 100;
            const y = 50 + (Math.sin(radians) * 183 / SIZE) * 100;

            return (
              <div
                key={item.label}
                className={`menu-icon ${
                  selected === index ? "menu-icon-active" : ""
                }`}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                }}
              >
                <Icon size={25} strokeWidth={1.7} />
                <span>{item.label}</span>
              </div>
            );
          })}

          <div className="center-logo">
            <Orbit size={35} strokeWidth={1.4} />
            <span>ORBIT</span>
          </div>
        </div>

        <div className="selection-status">
          <div className="selection-indicator">
            <span className={selected !== null ? "active-dot" : ""} />
            {message}
          </div>
          <div className="shortcut-hint">
            <Command size={14} />
            <span>ALT + N</span>
          </div>
        </div>

        <div className="bottom-note">
          <span>8 DIRECTIONS</span>
          <span className="note-divider" />
          <span>ONE INTERFACE</span>
          <span className="note-divider" />
          <span>INFINITE POSSIBILITIES</span>
        </div>
      </section>
    </main>
  );
}

export default App;
