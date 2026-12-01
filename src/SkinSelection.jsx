import React, { useEffect, useRef, useState } from "react";
import { imageBounds, selectionBox } from "./skinTone.js";

export default function SkinSelection({
  canvasRef,
  selection,
  selecting,
  onChange,
  onFinish,
  onCancel,
}) {
  const ref = useRef(),
    drag = useRef();
  const [bounds, setBounds] = useState(null);
  useEffect(() => {
    const canvas = canvasRef.current,
      overlay = ref.current;
    const update = () => {
      if (!canvas?.width || !overlay) return;
      const r = overlay.getBoundingClientRect(),
        b = imageBounds(
          canvas.getBoundingClientRect(),
          canvas.width,
          canvas.height,
        );
      setBounds({ ...b, left: b.left - r.left, top: b.top - r.top });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    const timer = setInterval(update, 500);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, [canvasRef]);
  useEffect(() => {
    if (selecting)
      ref.current
        ?.querySelector(".skin-image-area")
        ?.focus({ preventScroll: true });
  }, [selecting, bounds?.width]);
  const point = (e) => {
    const r = ref.current.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(1, (e.clientX - r.left - bounds.left) / bounds.width),
      ),
      y: Math.max(
        0,
        Math.min(1, (e.clientY - r.top - bounds.top) / bounds.height),
      ),
    };
  };
  const move = (dx, dy) => {
    const s = selection || { x: 0.4, y: 0.4, width: 0.2, height: 0.2 };
    onChange({
      ...s,
      x: Math.max(0, Math.min(1 - s.width, s.x + dx)),
      y: Math.max(0, Math.min(1 - s.height, s.y + dy)),
    });
  };
  return (
    <div ref={ref} className={`skin-overlay ${selecting ? "selecting" : ""}`}>
      {bounds && (
        <div
          className="skin-image-area"
          style={{
            left: bounds.left,
            top: bounds.top,
            width: bounds.width,
            height: bounds.height,
          }}
          role={selecting ? "region" : undefined}
          aria-label={selecting ? "Select skin patch on preview" : undefined}
          tabIndex={selecting ? 0 : undefined}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onCancel();
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              onFinish();
              return;
            }
            const offsets = {
              ArrowLeft: [-0.01, 0],
              ArrowRight: [0.01, 0],
              ArrowUp: [0, -0.01],
              ArrowDown: [0, 0.01],
            };
            if (offsets[e.key]) {
              e.preventDefault();
              e.stopPropagation();
              if (e.shiftKey) {
                const [dx, dy] = offsets[e.key];
                onChange({
                  ...selection,
                  width: Math.max(
                    0.01,
                    Math.min(1 - selection.x, selection.width + dx),
                  ),
                  height: Math.max(
                    0.01,
                    Math.min(1 - selection.y, selection.height + dy),
                  ),
                });
              } else move(...offsets[e.key]);
            }
          }}
          onPointerDown={(e) => {
            if (!selecting || e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.focus({ preventScroll: true });
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { start: point(e), previous: selection };
          }}
          onPointerMove={(e) => {
            if (drag.current)
              onChange(selectionBox(drag.current.start, point(e)));
          }}
          onPointerUp={(e) => {
            if (!drag.current) return;
            const box = selectionBox(drag.current.start, point(e));
            const previous = drag.current.previous;
            drag.current = null;
            if (
              box.width * bounds.width < 6 ||
              box.height * bounds.height < 6
            ) {
              onChange(previous);
              return;
            }
            onChange(box);
            onFinish();
          }}
          onPointerCancel={() => {
            if (drag.current) onChange(drag.current.previous);
            drag.current = null;
          }}
        >
          {selection && (
            <div
              className="skin-selection-box"
              style={{
                left: `${selection.x * 100}%`,
                top: `${selection.y * 100}%`,
                width: `${selection.width * 100}%`,
                height: `${selection.height * 100}%`,
              }}
            >
              <span>SKIN SAMPLE</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
