import React, { useEffect, useRef, useState, useId } from "react";
import { RotateCcw, Plus, Minus, Check } from "lucide-react";
import { clamp, identityCurve } from "./engine.js";
import { toChroma, vectorPoint, SKIN_ANGLE, skinReading } from "./skinTone.js";
import { HSL_RANGES } from "./hsl.js";

export const WHEEL_LABELS = {
  lift: { area: "Shadows", description: "Black levels" },
  gamma: { area: "Midtones", description: "Faces and objects" },
  gain: { area: "Highlights", description: "Brightness" },
  offset: { area: "Entire image", description: "Overall exposure" },
};
export function IconButton({ children, title, ...props }) {
  return (
    <button className="icon-button" title={title} aria-label={title} {...props}>
      {children}
    </button>
  );
}
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  unit = "",
  neutral = 0,
  color,
  ariaLabel = label,
  gradient,
}) {
  const id = useId();
  const format = (v) =>
    step < 0.1
      ? Number(v).toFixed(2)
      : (v > 0 && neutral === 0 ? "+" : "") +
        Number(v).toFixed(step < 1 ? 1 : 0);
  return (
    <div
      className={`slider-control${gradient ? " gradient-slider" : ""}`}
      style={{
        "--slider-color": color || "var(--accent)",
        "--track-gradient": gradient,
      }}
    >
      <div className="slider-label">
        <label htmlFor={id}>{label}</label>
        <input
          aria-label={`${ariaLabel} value`}
          className="number-input"
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            if (e.target.value !== "")
              onChange(clamp(Number(e.target.value), min, max));
          }}
        />
        <span className="unit">{unit}</span>
      </div>
      <input
        id={id}
        aria-label={ariaLabel}
        title={`${label}: ${format(value)}${unit}. Double-click to reset.`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        onDoubleClick={() => onChange(neutral)}
        style={{
          "--fill": `${((value - min) / (max - min)) * 100}%`,
          "--zero": `${((neutral - min) / (max - min)) * 100}%`,
        }}
      />
    </div>
  );
}
export function HSLMixer({
  value,
  selected,
  onSelect,
  onChange,
  onResetSelected,
}) {
  const band = HSL_RANGES.find((b) => b.id === selected);
  const controls = value[selected];
  const gradients = {
    hue: `linear-gradient(90deg, hsl(${band.hue - 45} 65% 58%), hsl(${band.hue} 65% 58%), hsl(${band.hue + 45} 65% 58%))`,
    saturation: `linear-gradient(90deg, #838a87, hsl(${band.hue} 45% 58%), hsl(${band.hue} 100% 58%))`,
    lightness: `linear-gradient(90deg, #141a17, hsl(${band.hue} 60% 55%), #e9eee9)`,
  };
  return (
    <div className="hsl-mixer" style={{ "--selected-colour": band.color }}>
      <p className="hsl-intro">Pick a colour. Make it yours.</p>
      <div
        className="hsl-swatches"
        role="group"
        aria-label="HSL colour ranges"
        onKeyDown={(e) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
            return;
          e.preventDefault();
          e.stopPropagation();
          const current = HSL_RANGES.findIndex((b) => b.id === selected);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? 7
                : (current + (e.key === "ArrowRight" ? 1 : 7)) % 8;
          onSelect(HSL_RANGES[next].id);
          e.currentTarget.querySelectorAll("button")[next].focus();
        }}
      >
        {HSL_RANGES.map((b) => {
          const modified = Object.values(value[b.id]).some((v) => v !== 0);
          return (
            <button
              key={b.id}
              className={`hsl-swatch${selected === b.id ? " active" : ""}${modified ? " modified" : ""}`}
              style={{ "--swatch": b.color }}
              aria-label={`Select ${b.name} colour range`}
              aria-pressed={selected === b.id}
              title={`${b.name}${modified ? " · adjusted" : ""}`}
              onClick={() => onSelect(b.id)}
            >
              <span className="hsl-swatch-dot">
                {selected === b.id && <Check size={13} />}
              </span>
              <span>{b.name}</span>
              <i aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <div className="hsl-selection">
        <div>
          <span className="hsl-selection-dot" />
          <strong>{band.name}</strong>
          <span>COLOUR RANGE</span>
        </div>
        <button
          className="text-button"
          aria-label={`Reset ${band.name} HSL`}
          disabled={!Object.values(controls).some((v) => v !== 0)}
          onClick={onResetSelected}
        >
          <RotateCcw size={12} />
          Reset
        </button>
      </div>
      <p className="hsl-description">{band.description}</p>
      {[
        ["hue", "Hue"],
        ["saturation", "Saturation"],
        ["lightness", "Lightness"],
      ].map(([key, label]) => (
        <Slider
          key={key}
          label={label}
          ariaLabel={`${band.name} ${label.toLowerCase()}`}
          value={controls[key]}
          min={-100}
          max={100}
          onChange={(v) => onChange(selected, key, v)}
          gradient={gradients[key]}
        />
      ))}
      <div className="hsl-hint">
        <span>−100</span>
        <span>0 is unchanged</span>
        <span>+100</span>
      </div>
      <p className="hsl-note">
        Changes blend into neighbouring colours. Grays stay neutral. Included in
        your LUT.
      </p>
    </div>
  );
}

export function Wheel({ name, value, master, onChange, onMaster, onReset }) {
  const ref = useRef();
  const descriptionId = useId();
  const info = WHEEL_LABELS[name.toLowerCase()];
  const update = (e) => {
    const rect = ref.current.getBoundingClientRect(),
      radius = rect.width / 2;
    let x = (e.clientX - rect.left - radius) / radius,
      y = -(e.clientY - rect.top - radius) / radius;
    const d = Math.hypot(x, y);
    if (d > 1) {
      x /= d;
      y /= d;
    }
    onChange([+x.toFixed(4), +y.toFixed(4)]);
  };
  const ranges = {
    lift: [-0.2, 0.2, 0],
    gamma: [0.5, 1.5, 1],
    gain: [0.5, 1.5, 1],
    offset: [-0.2, 0.2, 0],
  };
  const [min, max, neutral] = ranges[name.toLowerCase()];
  return (
    <div className="wheel-unit">
      <div className="wheel-title">
        <div className="wheel-label" id={descriptionId}>
          <span>
            {name} <span className="wheel-slash">/</span> {info.area}
          </span>
          <small>{info.description}</small>
        </div>
        <IconButton title={`Reset ${name}`} onClick={onReset}>
          <RotateCcw size={12} />
        </IconButton>
      </div>
      <div
        className="wheel-pad"
        ref={ref}
        role="slider"
        aria-label={`${name} colour balance`}
        aria-describedby={descriptionId}
        title={`${name} / ${info.area} / ${info.description}`}
        aria-valuetext={`Red blue ${value[0]}, green magenta ${value[1]}`}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={value[0]}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e);
        }}
        onKeyDown={(e) => {
          const m = {
            ArrowLeft: [-0.025, 0],
            ArrowRight: [0.025, 0],
            ArrowUp: [0, 0.025],
            ArrowDown: [0, -0.025],
          }[e.key];
          if (m) {
            e.preventDefault();
            onChange([
              clamp(value[0] + m[0], -1, 1),
              clamp(value[1] + m[1], -1, 1),
            ]);
          }
          if (e.key === "Home") onChange([0, 0]);
        }}
        onDoubleClick={() => onChange([0, 0])}
      >
        <div className="wheel-cross horizontal" />
        <div className="wheel-cross vertical" />
        <span className="wheel-ring" />
        <span className="wheel-center" />
        <span
          className="wheel-handle"
          style={{
            left: `${50 + value[0] * 47}%`,
            top: `${50 - value[1] * 47}%`,
          }}
        />
      </div>
      <div className="wheel-rgb">
        <span>
          R <b>{(master + value[0] * 0.22 - value[1] * 0.11).toFixed(2)}</b>
        </span>
        <span>
          G <b>{(master + value[1] * 0.16).toFixed(2)}</b>
        </span>
        <span>
          B <b>{(master - value[0] * 0.22 - value[1] * 0.11).toFixed(2)}</b>
        </span>
      </div>
      <input
        type="range"
        aria-label={`${name} master`}
        aria-describedby={descriptionId}
        min={min}
        max={max}
        step="0.001"
        value={master}
        onChange={(e) => onMaster(+e.target.value)}
        onDoubleClick={() => onMaster(neutral)}
        style={{ "--fill": `${((master - min) / (max - min)) * 100}%` }}
      />
      <div className="wheel-master">
        <span>LEVEL</span>
        <button
          onDoubleClick={() => onMaster(neutral)}
          onClick={() => onMaster(neutral)}
          title="Reset master"
        >
          {master.toFixed(3)}
        </button>
      </div>
    </div>
  );
}
export function Curves({ curves, onChange }) {
  const [channel, setChannel] = useState("rgb"),
    [selected, setSelected] = useState(2);
  const ref = useRef(),
    dragging = useRef(null),
    points = curves[channel];
  const colors = {
    rgb: "#d7e0df",
    red: "#e48182",
    green: "#85c99b",
    blue: "#7b9fda",
  };
  const coord = (e) => {
    const r = ref.current.getBoundingClientRect();
    return [
      clamp((e.clientX - r.left) / r.width),
      clamp(1 - (e.clientY - r.top) / r.height),
    ];
  };
  const update = (i, xy) => {
    const next = points.map((p) => [...p]);
    next[i] = [
      i === 0
        ? 0
        : i === points.length - 1
          ? 1
          : clamp(xy[0], next[i - 1][0] + 0.01, next[i + 1][0] - 0.01),
      xy[1],
    ];
    onChange(channel, next);
  };
  return (
    <div className="curves-editor">
      <div className="curve-sidebar">
        <span className="eyebrow">CHANNEL</span>
        <div className="channel-buttons">
          {Object.keys(colors).map((c) => (
            <button
              key={c}
              className={channel === c ? "active" : ""}
              style={{ "--channel": colors[c] }}
              onClick={() => {
                setChannel(c);
                setSelected(2);
              }}
            >
              {c === "rgb" ? "Y" : c[0].toUpperCase()}
            </button>
          ))}
        </div>
        <p>
          Shape the light.
          <br />
          Make it your own.
        </p>
        <small>
          Drag a point to adjust.
          <br />
          Double-click to add.
        </small>
        <div className="curve-point-tools">
          <IconButton
            title="Add curve point"
            onClick={() => {
              if (points.length >= 12) return;
              let idx = 0;
              for (let i = 0; i < points.length - 1; i++)
                if (
                  points[i + 1][0] - points[i][0] >
                  points[idx + 1][0] - points[idx][0]
                )
                  idx = i;
              const p = [
                (points[idx][0] + points[idx + 1][0]) / 2,
                (points[idx][1] + points[idx + 1][1]) / 2,
              ];
              const n = [...points];
              n.splice(idx + 1, 0, p);
              onChange(channel, n);
              setSelected(idx + 1);
            }}
          >
            <Plus size={15} />
          </IconButton>
          <IconButton
            title="Remove selected curve point"
            disabled={selected === 0 || selected >= points.length - 1}
            onClick={() => {
              onChange(
                channel,
                points.filter((_, i) => i !== selected),
              );
              setSelected(0);
            }}
          >
            <Minus size={15} />
          </IconButton>
          <IconButton
            title="Reset curve"
            onClick={() => onChange(channel, identityCurve())}
          >
            <RotateCcw size={14} />
          </IconButton>
        </div>
      </div>
      <div className="curve-graph">
        <svg
          ref={ref}
          viewBox="0 0 400 200"
          preserveAspectRatio="none"
          aria-label={`${channel} curve editor`}
          onPointerDown={(e) => {
            const xy = coord(e),
              rect = ref.current.getBoundingClientRect();
            const distances = points.map((p) =>
              Math.hypot(
                (p[0] - xy[0]) * rect.width,
                (p[1] - xy[1]) * rect.height,
              ),
            );
            const index = distances.indexOf(Math.min(...distances));
            // A generous invisible hit area makes small curve nodes usable with fingers.
            if (distances[index] <= 24) {
              e.currentTarget.setPointerCapture(e.pointerId);
              dragging.current = index;
              setSelected(index);
            }
          }}
          onDoubleClick={(e) => {
            if (points.length >= 12) return;
            const xy = coord(e);
            if (points.some((p) => Math.abs(p[0] - xy[0]) < 0.025)) return;
            const next = [...points, xy].sort((a, b) => a[0] - b[0]);
            onChange(channel, next);
            setSelected(next.indexOf(xy));
          }}
          onPointerMove={(e) => {
            if (dragging.current !== null) update(dragging.current, coord(e));
          }}
          onPointerUp={() => (dragging.current = null)}
          onPointerCancel={() => (dragging.current = null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line
                x1={t * 400}
                x2={t * 400}
                y1="0"
                y2="200"
                className="grid-line"
              />
              <line
                x1="0"
                x2="400"
                y1={t * 200}
                y2={t * 200}
                className="grid-line"
              />
            </g>
          ))}
          <line x1="0" x2="400" y1="200" y2="0" className="diagonal" />
          {Object.entries(curves).map(([c, ps]) => (
            <polyline
              key={c}
              points={ps
                .map((p) => `${p[0] * 400},${(1 - p[1]) * 200}`)
                .join(" ")}
              fill="none"
              stroke={colors[c]}
              strokeWidth={channel === c ? 2 : 0.7}
              opacity={channel === c ? 1 : 0.25}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {points.map((p, i) => (
            <circle
              key={i}
              className="curve-node"
              cx={p[0] * 400}
              cy={(1 - p[1]) * 200}
              r={selected === i ? 4.5 : 3.5}
              fill={selected === i ? colors[channel] : "#181c1e"}
              stroke={colors[channel]}
              strokeWidth="1.5"
              tabIndex="0"
              aria-label={`Curve point ${i + 1}`}
              onFocus={() => setSelected(i)}
              onKeyDown={(e) => {
                const m = {
                  ArrowLeft: [-0.01, 0],
                  ArrowRight: [0.01, 0],
                  ArrowUp: [0, 0.01],
                  ArrowDown: [0, -0.01],
                }[e.key];
                if (m) {
                  e.preventDefault();
                  update(i, [p[0] + m[0], clamp(p[1] + m[1])]);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                ref.current.setPointerCapture(e.pointerId);
                dragging.current = i;
                setSelected(i);
              }}
            />
          ))}
        </svg>
        <div className="curve-gradient" />
        <div className="curve-axis">
          <span>0.0</span>
          <span>INPUT</span>
          <span>1.0</span>
        </div>
      </div>
    </div>
  );
}
// Accumulate scope density in one pixel buffer instead of thousands of GPU draw commands.
function densityPlot(ctx, w, h) {
  const image = ctx.getImageData(0, 0, w, h),
    pixels = image.data;
  return {
    point(x, y, color) {
      x = Math.floor(x);
      y = Math.floor(y);
      if (x < 0 || x >= w - 1 || y < 0 || y >= h - 1) return;
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) {
          const p = ((y + dy) * w + x + dx) * 4;
          for (let k = 0; k < 3; k++)
            pixels[p + k] += Math.round(
              (((255 - pixels[p + k]) * color[k]) / 255) * 0.14,
            );
        }
    },
    flush() {
      ctx.putImageData(image, 0, 0);
    },
  };
}

export function Scopes({
  canvasRef,
  type,
  setType,
  selection,
  selecting,
  onSample,
  onClear,
  sampleSkin,
}) {
  const ref = useRef();
  const [skinLine, setSkinLine] = useState(true),
    [reading, setReading] = useState(null);

  useEffect(() => {
    const scratch = document.createElement("canvas");
    scratch.width = 160;
    scratch.height = 90;
    const src = scratch.getContext("2d", { willReadFrequently: true });
    let lastVersion = -1;
    const draw = () => {
      const canvas = ref.current,
        source = canvasRef.current;
      if (
        !canvas ||
        !source ||
        !source.width ||
        document.hidden ||
        !canvas.offsetParent
      )
        return;
      if (lastVersion === source.frameVersion) return;
      lastVersion = source.frameVersion;
      const ctx = canvas.getContext("2d"),
        w = (canvas.width = type === "Vectorscope" ? 400 : 640),
        h = (canvas.height = type === "Vectorscope" ? 400 : 230);
      ctx.fillStyle = "#111516";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#283032";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i * h) / 4);
        ctx.lineTo(w, (i * h) / 4);
        ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo((i * w) / 6, 0);
        ctx.lineTo((i * w) / 6, h);
        ctx.stroke();
      }
      try {
        src.drawImage(source, 0, 0, 160, 90);
        const d = src.getImageData(0, 0, 160, 90).data;
        const cols = ["#e87e82", "#8ccba5", "#809ff0"];
        if (type === "Histogram") {
          const bins = Array.from({ length: 3 }, () => new Uint32Array(256));
          for (let p = 0; p < d.length; p += 4)
            for (let k = 0; k < 3; k++) bins[k][d[p + k]]++;
          const max = Math.max(1, ...bins.flatMap((b) => Array.from(b)));
          ctx.globalCompositeOperation = "screen";
          bins.forEach((b, k) => {
            ctx.beginPath();
            ctx.moveTo(0, h);
            b.forEach((n, i) =>
              ctx.lineTo((i / 255) * w, h - Math.sqrt(n / max) * (h - 8)),
            );
            ctx.lineTo(w, h);
            ctx.fillStyle = cols[k] + "55";
            ctx.fill();
            ctx.strokeStyle = cols[k] + "bb";
            ctx.stroke();
          });
        } else if (type === "Vectorscope") {
          ctx.strokeStyle = "#3b4445";
          [0.25, 0.5, 0.75, 1].forEach((t) => {
            ctx.beginPath();
            ctx.ellipse(
              w / 2,
              h / 2,
              (t * h) / 2,
              (t * h) / 2,
              0,
              0,
              Math.PI * 2,
            );
            ctx.stroke();
          });
          const targets = [
            ["R", [1, 0, 0]],
            ["Y", [1, 1, 0]],
            ["G", [0, 1, 0]],
            ["C", [0, 1, 1]],
            ["B", [0, 0, 1]],
            ["M", [1, 0, 1]],
          ];
          ctx.font = "13px monospace";
          ctx.textAlign = "center";
          targets.forEach(([label, rgb]) => {
            const [x, y] = vectorPoint(toChroma(rgb));
            ctx.fillStyle = "#a2b5ab";
            ctx.fillText(label, x, y);
          });
          const plot = densityPlot(ctx, w, h);
          for (let p = 0; p < d.length; p += 4) {
            const [x, y] = vectorPoint(
              toChroma([d[p] / 255, d[p + 1] / 255, d[p + 2] / 255]),
            );
            plot.point(x, y, [178, 225, 199]);
          }
          plot.flush();
          if (skinLine) {
            const [x, y] = vectorPoint([
              Math.cos(SKIN_ANGLE) * 0.5,
              Math.sin(SKIN_ANGLE) * 0.5,
            ]);
            ctx.strokeStyle = "#f1bd85";
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(w / 2, h / 2);
            ctx.lineTo(x, y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = "#f1bd85";
            ctx.textAlign = "left";
            ctx.fillText("SKIN REF", Math.max(8, x - 24), Math.max(16, y - 10));
          }
          const rgb = selection && sampleSkin?.(selection);
          setReading(rgb ? { rgb, ...skinReading(rgb) } : null);
          if (rgb) {
            const [x, y] = vectorPoint(toChroma(rgb));
            ctx.strokeStyle = "#14221b";
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = "#fff";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(x, y, 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x - 11, y);
            ctx.lineTo(x + 11, y);
            ctx.moveTo(x, y - 11);
            ctx.lineTo(x, y + 11);
            ctx.stroke();
            ctx.font = "12px monospace";
            ctx.textAlign = "left";
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#14221b";
            ctx.strokeText("PATCH", x + 14, y - 10);
            ctx.fillStyle = "#fff";
            ctx.fillText("PATCH", x + 14, y - 10);
          }
        } else {
          const plot = densityPlot(ctx, w, h),
            colors = [
              [232, 126, 130],
              [140, 203, 165],
              [128, 159, 240],
            ];
          for (let p = 0; p < d.length; p += 4) {
            const x = (p / 4) % 160;
            if (type === "RGB parade")
              for (let k = 0; k < 3; k++)
                plot.point(
                  ((k + x / 160) * w) / 3,
                  (1 - d[p + k] / 255) * (h - 3),
                  colors[k],
                );
            else {
              const y = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
              plot.point(
                (x / 160) * w,
                (1 - y / 255) * (h - 3),
                [185, 231, 206],
              );
            }
          }
          plot.flush();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      } catch {
        /* Preview may not have its first decoded frame yet. */
      }
    };
    draw();
    const id = setInterval(draw, 350);
    return () => clearInterval(id);
  }, [canvasRef, type, skinLine, selection, sampleSkin]);
  return (
    <section className="scopes-panel">
      <div className="panel-heading">
        <div>
          <span className="panel-dot" />
          Video scopes
        </div>
        <select
          aria-label="Scope type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          {["RGB parade", "Histogram", "Waveform", "Vectorscope"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      <div
        className={`scope-wrap ${type === "Vectorscope" ? "vector-wrap" : ""}`}
      >
        <div
          className="scope-scale"
          aria-hidden="true"
          style={type === "Vectorscope" ? { visibility: "hidden" } : undefined}
        >
          <span>1023</span>
          <span>768</span>
          <span>512</span>
          <span>256</span>
          <span>0</span>
        </div>
        <canvas ref={ref} aria-label={`${type} of the displayed preview`} />
      </div>
      <div className="scope-legend">
        {type === "RGB parade" ? (
          <>
            <span className="red">RED</span>
            <span className="green">GREEN</span>
            <span className="blue">BLUE</span>
          </>
        ) : (
          <>
            <span>{type === "Vectorscope" ? "CHROMA" : "0"}</span>
            <span>
              {type === "Vectorscope"
                ? "REC.709 Cb / Cr"
                : "DISPLAY-REFERRED RGB"}
            </span>
            <span>{type === "Vectorscope" ? "FULL RANGE" : "1023"}</span>
          </>
        )}
      </div>
      {type === "Vectorscope" && (
        <div className="skin-tools">
          <label className="skin-line-toggle">
            <input
              type="checkbox"
              checked={skinLine}
              onChange={(e) => setSkinLine(e.target.checked)}
            />{" "}
            Skin tone reference line
          </label>
          <div className="skin-tool-buttons">
            <button onClick={onSample} disabled={selecting}>
              {selection ? "Reselect skin area" : "Sample skin area"}
            </button>
            <button onClick={onClear} disabled={!selection}>
              Clear sample
            </button>
          </div>
          <p>
            {selecting
              ? "Drag a box on the preview. Keyboard: arrows move, Shift+arrows resize, Enter accepts, Escape cancels."
              : "Drag a small box over a cheek or forehead."}
          </p>
          <div
            className="skin-reading"
            role="status"
            aria-live="off"
            aria-label="Skin sample reading"
          >
            {selection ? (
              reading ? (
                <>
                  <i
                    style={{
                      background: `rgb(${reading.rgb.map((v) => Math.round(v * 255)).join(",")})`,
                    }}
                  />
                  <span>
                    {reading.reliable
                      ? `Hue offset ${Math.abs(reading.delta).toFixed(1)}° ${reading.delta < 0 ? "clockwise" : "counterclockwise"} from reference`
                      : "Low chroma — hue is unreliable"}
                    <small>
                      Graded patch · RGB{" "}
                      {reading.rgb.map((v) => Math.round(v * 255)).join(" / ")}
                    </small>
                  </span>
                </>
              ) : (
                "Waiting for a decoded frame…"
              )
            ) : (
              "No patch selected"
            )}
          </div>
          <details>
            <summary>How to read this guide</summary>
            <p>
              Avoid lips, hair, deep shadows and shiny highlights. The dashed
              line is an approximate skin-hue reference, not a perfect-skin
              target, exposure guide or face detector. Complexions, lighting and
              creative intent vary. The white marker averages the graded patch,
              even in Original/Split view; the cloud shows the displayed
              preview. Mixed colours can cancel in the average. The box stays
              fixed during playback: it does not track faces or mask
              adjustments. Move it by reselecting. Sampling never changes your
              LUT.
            </p>
          </details>
        </div>
      )}
    </section>
  );
}
