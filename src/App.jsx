import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Aperture,
  ArrowUpRight,
  ArrowLeftRight,
  AudioLines,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Columns2,
  Download,
  Expand,
  Film,
  FolderOpen,
  Grid2X2,
  HardDrive,
  Image as ImageIcon,
  Layers2,
  LoaderCircle,
  Maximize2,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { defaultGrade, PRESETS, clamp } from "./engine.js";
import SkinSelection from "./SkinSelection.jsx";
import { averagePatch } from "./skinTone.js";
import { createRenderer } from "./renderer.js";
import {
  Slider,
  Wheel,
  Curves,
  Scopes,
  IconButton,
  HSLMixer,
  WHEEL_LABELS,
} from "./components.jsx";
import { defaultHSL, normalizeHSL } from "./hsl.js";
const STILL = `${import.meta.env.BASE_URL}media/alpine.jpg`;
function getSaved() {
  try {
    return JSON.parse(localStorage.getItem("chromatic-project"));
  } catch {
    return null;
  }
}
function useGrade(initial) {
  const [grade, setGrade] = useState(initial);
  const store = useRef({ entries: [initial], index: 0, key: "", time: 0 });
  const change = useCallback((next, key = "") => {
    const s = store.current,
      value = typeof next === "function" ? next(s.entries[s.index]) : next;
    const now = Date.now();
    if (key && key === s.key && now - s.time < 600 && s.index > 0) {
      s.entries = s.entries.slice(0, s.index + 1);
      s.entries[s.index] = value;
    } else {
      s.entries = s.entries.slice(0, s.index + 1);
      s.entries.push(value);
      if (s.entries.length > 100) s.entries.shift();
      s.index = s.entries.length - 1;
    }
    s.key = key;
    s.time = now;
    setGrade(value);
  }, []);
  const undo = useCallback(() => {
    const s = store.current;
    if (s.index > 0) {
      s.index--;
      s.key = "";
      setGrade(s.entries[s.index]);
    }
  }, []);
  const redo = useCallback(() => {
    const s = store.current;
    if (s.index < s.entries.length - 1) {
      s.index++;
      s.key = "";
      setGrade(s.entries[s.index]);
    }
  }, []);
  return {
    grade,
    change,
    undo,
    redo,
    canUndo: store.current.index > 0,
    canRedo: store.current.index < store.current.entries.length - 1,
  };
}
function makeLUT(grade, size, name) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./lut.worker.js", import.meta.url), {
      type: "module",
    });
    const timeout = setTimeout(() => {
      w.terminate();
      reject(
        new Error(
          "LUT generation took too long. Try a smaller resolution or close other browser tabs.",
        ),
      );
    }, 30000);
    w.onmessage = ({ data }) => {
      clearTimeout(timeout);
      w.terminate();
      data.error ? reject(new Error(data.error)) : resolve(data);
    };
    w.onerror = () => {
      clearTimeout(timeout);
      w.terminate();
      reject(new Error("LUT generation failed. Please try again."));
    };
    w.postMessage({ grade, size, name, id: 1 });
  });
}
function timecode(t, fps = 24) {
  const s = Math.max(0, Number.isFinite(t) ? t : 0);
  return [
    Math.floor(s / 3600),
    Math.floor(s / 60) % 60,
    Math.floor(s) % 60,
    Math.floor((s % 1) * fps),
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export default function App() {
  const saved = useRef(getSaved());
  const { grade, change, undo, redo, canUndo, canRedo } = useGrade(
    saved.current?.grade?.curves
      ? {
          ...defaultGrade(),
          ...saved.current.grade,
          hsl: normalizeHSL(saved.current.grade.hsl),
        }
      : defaultGrade(),
  );
  const [project, setProject] = useState(
    saved.current?.project || "Alpine Study",
  );
  const [activeLook, setActiveLook] = useState("original"),
    [category, setCategory] = useState("Primary"),
    [tool, setTool] = useState("wheels");
  const [skinSelection, setSkinSelection] = useState(null);
  const [skinSelecting, setSkinSelecting] = useState(false);
  const previousSkinSelection = useRef(null);
  const [hslChannel, setHSLChannel] = useState("red");
  const [scope, setScope] = useState("RGB parade"),
    [mobile, setMobile] = useState("grade");
  const [source, setSource] = useState(null),
    [meta, setMeta] = useState(null),
    [loaded, setLoaded] = useState(false),
    [loading, setLoading] = useState(false),
    [thumbnail, setThumbnail] = useState("");
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [muted, setMuted] = useState(true),
    [compare, setCompare] = useState(0),
    [isGPU, setIsGPU] = useState(true);
  const [updating, setUpdating] = useState(true),
    [tested, setTested] = useState(null),
    [testBusy, setTestBusy] = useState(false);
  const [exportOpen, setExportOpen] = useState(false),
    [exportName, setExportName] = useState("Alpine Study"),
    [size, setSize] = useState(33),
    [exportBusy, setExportBusy] = useState(false);
  const [help, setHelp] = useState(false),
    [toast, setToast] = useState(null),
    [dragging, setDragging] = useState(false),
    [error, setError] = useState("");
  const canvasRef = useRef(),
    videoRef = useRef(),
    mediaRef = useRef(),
    renderer = useRef(),
    frameRef = useRef(),
    workerRef = useRef(),
    requestId = useRef(0),
    blobRef = useRef(),
    fileRef = useRef(),
    stageRef = useRef(),
    adjustmentScrollRef = useRef(),
    previewLUT = useRef();
  const modeRef = useRef(compare),
    loadedRef = useRef(loaded),
    testedRef = useRef(tested);
  modeRef.current = compare;
  loadedRef.current = loaded;
  testedRef.current = tested;
  useEffect(() => {
    adjustmentScrollRef.current?.scrollTo({ top: 0 });
    if (window.matchMedia("(max-width: 900px)").matches)
      window.scrollTo({ top: 0 });
  }, [category, mobile]);
  const skinScratch = useRef();
  const sampleSkin = useCallback((box) => {
    const media = mediaRef.current,
      lut = testedRef.current || previewLUT.current;
    const w = media?.videoWidth || media?.naturalWidth,
      h = media?.videoHeight || media?.naturalHeight;
    if (
      !media ||
      !lut ||
      !w ||
      !h ||
      !box?.width ||
      !box?.height ||
      media.seeking
    )
      return null;
    const scratch =
      skinScratch.current ||
      (skinScratch.current = document.createElement("canvas"));
    scratch.width = 48;
    scratch.height = 48;
    const ctx = scratch.getContext("2d", { willReadFrequently: true });
    try {
      ctx.drawImage(
        media,
        box.x * w,
        box.y * h,
        box.width * w,
        box.height * h,
        0,
        0,
        48,
        48,
      );
      return averagePatch(ctx.getImageData(0, 0, 48, 48).data, lut);
    } catch {
      return null;
    }
  }, []);
  const beginSkinSample = () => {
    videoRef.current?.pause();
    previousSkinSelection.current = skinSelection;
    setSkinSelection(
      skinSelection || { x: 0.45, y: 0.4, width: 0.1, height: 0.12 },
    );
    setSkinSelecting(true);
    setCompare(0);
    window.scrollTo({ top: 0 });
  };
  const cancelSkinSample = () => {
    setSkinSelection(previousSkinSelection.current);
    setSkinSelecting(false);
  };
  const notify = useCallback((text) => setToast({ text, key: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    try {
      localStorage.setItem(
        "chromatic-project",
        JSON.stringify({ project, grade }),
      );
    } catch {}
  }, [grade, project]);
  useEffect(() => {
    try {
      renderer.current = createRenderer(canvasRef.current);
      setIsGPU(renderer.current.gpu);
    } catch (e) {
      setError(
        "The preview could not start. Please reload or try a browser with WebGL 2 support.",
      );
    }
    const image = new window.Image();
    image.src = STILL;
    image.onload = () => {
      if (!blobRef.current) {
        mediaRef.current = image;
        setLoaded(true);
        setMeta({
          width: image.naturalWidth,
          height: image.naturalHeight,
          duration: 0,
        });
      }
    };
    const draw = (now) => {
      const fps = renderer.current?.gpu ? 30 : 10;
      if (
        loadedRef.current &&
        mediaRef.current &&
        now - (frameRef.current || 0) > 1000 / fps
      ) {
        try {
          renderer.current?.draw(mediaRef.current, modeRef.current);
        } catch {
          /* A seeking video can briefly lack a decoded frame. */
        }
        frameRef.current = now;
      }
      raf = requestAnimationFrame(draw);
    };
    let raf = requestAnimationFrame(draw);
    const contextLost = (e) => {
      e.preventDefault();
      setError(
        "The graphics context was interrupted. Reload to restore the preview. Your grade is saved in this browser.",
      );
    };
    const c = canvasRef.current;
    c.addEventListener("webglcontextlost", contextLost);
    return () => {
      cancelAnimationFrame(raf);
      renderer.current?.dispose();
      c.removeEventListener("webglcontextlost", contextLost);
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    };
  }, []);
  useEffect(() => {
    const worker = new Worker(new URL("./lut.worker.js", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;
    worker.onmessage = ({ data }) => {
      if (data.id !== requestId.current) return;
      if (data.error) {
        setError(data.error);
        setUpdating(false);
        return;
      }
      previewLUT.current = data;
      if (!testedRef.current) renderer.current?.setLUT(data.data, data.size);
      setUpdating(false);
    };
    worker.onerror = () => {
      setError(
        "The colour engine could not start. Please reload the application.",
      );
      setUpdating(false);
    };
    return () => worker.terminate();
  }, []);
  useEffect(() => {
    setUpdating(true);
    setTested(null);
    testedRef.current = null;
    const id = ++requestId.current;
    const t = setTimeout(
      () => workerRef.current?.postMessage({ grade, size: 33, id }),
      25,
    );
    return () => clearTimeout(t);
  }, [grade]);
  useEffect(() => {
    if (tested) renderer.current?.setLUT(tested.data, tested.size);
    else if (previewLUT.current)
      renderer.current?.setLUT(
        previewLUT.current.data,
        previewLUT.current.size,
      );
  }, [tested]);
  useEffect(() => {
    if (!exportOpen && !help) return;
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const modal = document.querySelector('[role="dialog"]');
    const first = modal?.querySelector("button,input,select");
    first?.focus();
    const handle = (e) => {
      if (e.key === "Escape") {
        if (!exportBusy && !testBusy) {
          setExportOpen(false);
          setHelp(false);
        }
      }
      if (e.key === "Tab") {
        const els = Array.from(
          modal?.querySelectorAll("button:not(:disabled),input,select") || [],
        );
        if (!els.length) return;
        if (e.shiftKey && document.activeElement === els[0]) {
          e.preventDefault();
          els.at(-1).focus();
        } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
          e.preventDefault();
          els[0].focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [exportOpen, help, exportBusy, testBusy]);
  const adjust = (key, value) => {
    setActiveLook("custom");
    change((g) => ({ ...g, [key]: value }), key);
  };
  const togglePlay = useCallback(async () => {
    const v = videoRef.current;
    if (!source) {
      notify("Import a video to use playback. The demo is a still image.");
      return;
    }
    try {
      if (v.paused) await v.play();
      else v.pause();
    } catch {
      setError(
        "Playback was blocked or the codec is unsupported. Try an H.264 MP4 video.",
      );
    }
  }, [source, notify]);
  useEffect(() => {
    const handle = (e) => {
      if (
        e.defaultPrevented ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) ||
        e.target.isContentEditable ||
        exportOpen ||
        help
      )
        return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "\\") setCompare((c) => (c === 1 ? 0 : 1));
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        stepFrame(e.key === "ArrowLeft" ? -1 : 1);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [undo, redo, togglePlay, exportOpen, help, source, meta]);
  const importFile = useCallback((file) => {
    if (!file) return;
    if (
      !file.type.startsWith("video/") &&
      !/\.(mp4|mov|m4v|webm|ogv|mkv)$/i.test(file.name)
    ) {
      setError("Please choose a video file such as MP4, MOV, or WebM.");
      return;
    }
    videoRef.current?.pause();
    setSkinSelection(null);
    setSkinSelecting(false);
    setPlaying(false);
    setTime(0);
    setLoaded(false);
    setLoading(true);
    setError("");
    setThumbnail("");
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    const url = URL.createObjectURL(file);
    blobRef.current = url;
    setSource({ name: file.name, url, bytes: file.size });
    setMobile("grade");
  }, []);
  const onVideoLoaded = async () => {
    const v = videoRef.current,
      currentURL = source?.url;
    // Some valid WebM recordings omit duration metadata. Seeking to the end lets the browser discover it.
    if (v.duration === Infinity) {
      await new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          v.removeEventListener("seeked", done);
          resolve();
        };
        const timer = setTimeout(done, 2500);
        v.addEventListener("seeked", done, { once: true });
        v.currentTime = 1e10;
      });
      if (blobRef.current !== currentURL) return;
      if (Number.isFinite(v.duration))
        await new Promise((resolve) => {
          const done = () => {
            clearTimeout(timer);
            v.removeEventListener("seeked", done);
            resolve();
          };
          const timer = setTimeout(done, 1500);
          v.addEventListener("seeked", done, { once: true });
          v.currentTime = 0;
        });
    }
    if (blobRef.current !== currentURL) return;
    if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration <= 0) {
      setError(
        "This video cannot be decoded or has no seekable duration. Try an H.264 MP4 file.",
      );
      setLoading(false);
      return;
    }
    mediaRef.current = v;
    setMeta({
      width: v.videoWidth,
      height: v.videoHeight,
      duration: v.duration,
    });
    setLoaded(true);
    setLoading(false);
    try {
      const c = document.createElement("canvas");
      c.width = 320;
      c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      setThumbnail(c.toDataURL("image/jpeg", 0.7));
    } catch {}
    notify("Footage ready. Your video stays on this device.");
  };
  const openSample = () => {
    videoRef.current?.pause();
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    blobRef.current = null;
    setSource(null);
    setTime(0);
    setPlaying(false);
    setLoading(false);
    setError("");
    const i = new window.Image();
    i.src = STILL;
    i.onload = () => {
      mediaRef.current = i;
      setMeta({ width: i.naturalWidth, height: i.naturalHeight, duration: 0 });
      setLoaded(true);
    };
  };
  const stepFrame = (direction) => {
    if (!source || !meta) return;
    const v = videoRef.current;
    v.pause();
    v.currentTime = clamp(v.currentTime + direction / 24, 0, meta.duration);
    setTime(v.currentTime);
  };
  const seek = (value) => {
    if (!source || !meta) return;
    videoRef.current.currentTime = clamp(value, 0, meta.duration);
    setTime(value);
  };
  const applyPreset = (p) => {
    change({ ...defaultGrade(), ...p.values });
    setActiveLook(p.id);
    notify(`${p.name} applied`);
  };
  const reset = () => {
    change(defaultGrade());
    setActiveLook("original");
    notify("All adjustments reset. You can undo this change.");
  };
  const openExport = () => {
    setExportName(project);
    setExportOpen(true);
  };
  const exportLUT = async (test = false) => {
    test ? setTestBusy(true) : setExportBusy(true);
    try {
      const result = await makeLUT(
        grade,
        size,
        test ? undefined : exportName || "Untitled grade",
      );
      if (test) {
        setTested(result);
        setCompare(0);
        setExportOpen(false);
        notify(
          `Testing the exact ${size} × ${size} × ${size} export LUT on your footage.`,
        );
      } else {
        const blob = new Blob([result.text], {
            type: "text/plain;charset=utf-8",
          }),
          url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download =
          (exportName
            .trim()
            .replace(/[^a-zA-Z0-9 _-]/g, "")
            .replace(/\s+/g, "_") || "Untitled_grade") + `.cube`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        notify(`${size}³ LUT exported. Ready for your next project.`);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setExportBusy(false);
      setTestBusy(false);
    }
  };
  const groups = {
    Primary: [
      ["exposure", "Exposure", -3, 3, 0.01, " EV", 0],
      ["contrast", "Contrast", 0.5, 1.5, 0.01, "", 1],
      ["saturation", "Saturation", 0, 2, 0.01, "", 1],
      ["temperature", "Temperature", -100, 100, 1, "", 0],
      ["tint", "Tint", -100, 100, 1, "", 0],
    ],
    Tonal: [
      ["brightness", "Brightness", -50, 50, 1, "", 0],
      ["highlights", "Highlights", -100, 100, 1, "", 0],
      ["shadows", "Shadows", -100, 100, 1, "", 0],
      ["whites", "Whites", -100, 100, 1, "", 0],
      ["blacks", "Blacks", -100, 100, 1, "", 0],
      ["gamma", "Gamma", 0.5, 1.5, 0.01, "", 1],
      ["lift", "Lift", -0.2, 0.2, 0.001, "", 0],
      ["gain", "Gain", 0.5, 1.5, 0.01, "", 1],
      ["offset", "Offset", -0.2, 0.2, 0.001, "", 0],
    ],
    RGB: [
      ["red", "Red channel", 0, 2, 0.01, "", 1],
      ["green", "Green channel", 0, 2, 0.01, "", 1],
      ["blue", "Blue channel", 0, 2, 0.01, "", 1],
      ["hue", "Hue rotation", -180, 180, 1, "°", 0],
      ["vibrance", "Vibrance", -100, 100, 1, "", 0],
      ["luminance", "Luminance", -50, 50, 1, "", 0],
    ],
  };
  const changeHSL = (channel, key, value) => {
    setActiveLook("custom");
    change(
      (g) => ({
        ...g,
        hsl: { ...g.hsl, [channel]: { ...g.hsl[channel], [key]: value } },
      }),
      `hsl-${channel}-${key}`,
    );
  };
  const changed =
    Object.keys(grade).filter(
      (k) => typeof grade[k] === "number" && grade[k] !== defaultGrade()[k],
    ).length +
    Object.values(grade.hsl).reduce(
      (count, values) =>
        count + Object.values(values).filter((v) => v !== 0).length,
      0,
    );
  return (
    <div
      className={`app mobile-${mobile}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        importFile(e.dataTransfer.files[0]);
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept="video/*,.mov,.mp4,.m4v,.webm"
        hidden
        onChange={(e) => {
          importFile(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <video
        ref={videoRef}
        src={source?.url}
        playsInline
        muted={muted}
        preload="auto"
        className="source-video"
        aria-hidden="true"
        tabIndex={-1}
        disablePictureInPicture
        onLoadedData={onVideoLoaded}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          if (source) {
            setLoading(false);
            setLoaded(false);
            setError(
              "This file or codec is not supported by your browser. Try MP4 with H.264 video and AAC audio.",
            );
          }
        }}
      />
      <header className="app-header">
        <a
          className="brand"
          href={import.meta.env.BASE_URL}
          aria-label="Chromatic studio home"
        >
          <span className="brand-mark">
            <Layers2 size={23} />
          </span>
          <span>
            chromatic<span className="brand-period">.</span>
            <small>COLOUR STUDIO</small>
          </span>
        </a>
        <div className="project-name">
          <span className="project-divider" />
          <input
            aria-label="Project name"
            maxLength="70"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          />
          <ChevronDown size={13} />
          <span className="project-type">PROJECT</span>
        </div>
        <div className="header-actions">
          <span className="save-status">
            <span />
            Saved on this device
          </span>
          <IconButton
            title="Workflow, shortcuts and colour pipeline"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={18} />
          </IconButton>
          <button className="button accent" onClick={openExport}>
            <Download size={15} />
            <span>Export LUT</span>
            <ArrowUpRight size={14} />
          </button>
        </div>
      </header>
      <div className="workspace-bar">
        <div className="workspace-name">
          <Clapperboard size={15} />
          <span>Colour workspace</span>
          <span className="beta-tag">STUDIO</span>
        </div>
        <div className="workspace-center">
          <span className="status-light" />
          {updating
            ? "Updating grade…"
            : tested
              ? `Export LUT test · ${tested.size}³`
              : isGPU
                ? "Real-time engine"
                : "Compatibility engine"}
          <span className="bar-divider" />
          {isGPU ? "GPU ACCELERATED" : "CPU PREVIEW"}
        </div>
        <div className="history-actions">
          <IconButton
            title="Undo (⌘/Ctrl Z)"
            disabled={!canUndo}
            onClick={undo}
          >
            <Undo2 size={16} />
          </IconButton>
          <IconButton
            title="Redo (⌘/Ctrl Shift Z)"
            disabled={!canRedo}
            onClick={redo}
          >
            <Redo2 size={16} />
          </IconButton>
          <span className="bar-divider" />
          <button className="text-button reset-all" onClick={reset}>
            <RotateCcw size={13} />
            Reset all
          </button>
        </div>
      </div>
      <main className="studio-grid">
        <aside className="media-panel">
          <div className="panel-heading">
            <div>
              Media pool <span className="count">{source ? "02" : "01"}</span>
            </div>
            <IconButton
              title="Import footage"
              onClick={() => fileRef.current.click()}
            >
              <Plus size={16} />
            </IconButton>
          </div>
          <div className="media-content">
            <button
              className="import-zone"
              onClick={() => fileRef.current.click()}
            >
              <div className="upload-symbol">
                <Upload size={19} />
              </div>
              <strong>Import footage</strong>
              <span>or drag & drop your video</span>
              <small>MP4, MOV, WebM</small>
            </button>
            <div className="section-overline">
              CURRENT MEDIA <span>01</span>
            </div>
            <button
              className="media-card selected"
              onClick={() => {
                if (!source) openSample();
              }}
            >
              <div className="media-thumbnail">
                <img
                  src={source ? thumbnail || STILL : STILL}
                  alt={
                    source
                      ? "Your imported footage"
                      : "Alpine lake and mountain sample"
                  }
                />
                <span className="media-type">
                  {source ? <Film size={12} /> : <ImageIcon size={12} />}{" "}
                  {source ? "VIDEO" : "SAMPLE STILL"}
                </span>
                <span className="media-check">
                  <Check size={11} />
                </span>
              </div>
              <strong>
                {source ? source.name : "Dolomites · morning light"}
              </strong>
              <span>
                {meta ? `${meta.width} × ${meta.height}` : "Loading…"}
                <span>
                  {" "}
                  {source
                    ? `${(source.bytes / 1024 / 1024).toFixed(1)} MB`
                    : "DEMO"}
                </span>
              </span>
            </button>
            {source && (
              <button className="text-button sample-link" onClick={openSample}>
                <ImageIcon size={13} />
                Use demo still instead
              </button>
            )}
            <div className="looks-heading">
              <div className="section-overline">CREATIVE LOOKS</div>
              <Sparkles size={12} />
            </div>
            <p className="looks-description">
              A starting point. Not a finish line.
            </p>
            <div className="looks-grid">
              {PRESETS.slice(1).map((p) => (
                <button
                  className={`look-card ${activeLook === p.id ? "active" : ""}`}
                  key={p.id}
                  onClick={() => applyPreset(p)}
                  title={p.subtitle}
                >
                  <div className={`look-image ${p.id}`}>
                    <img src={STILL} alt="" />
                    {activeLook === p.id && (
                      <span>
                        <Check size={11} />
                      </span>
                    )}
                  </div>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <button
              className="clean-slate"
              onClick={() => applyPreset(PRESETS[0])}
            >
              <RotateCcw size={12} />
              Start with a clean slate
            </button>
          </div>
          <div className="privacy-note">
            <ShieldCheck size={17} />
            <div>
              Your footage. Your device.
              <span>Files never leave your browser.</span>
            </div>
          </div>
        </aside>
        <section className="viewer-panel">
          <div className="viewer-heading">
            <div>
              <span className="clip-number">01</span>
              <span>{source ? source.name : "Dolomites · morning light"}</span>
              <span className="viewer-format">
                {source ? "SOURCE" : "SAMPLE"}
              </span>
            </div>
            <div>
              <span className="preview-resolution">
                {meta ? `${meta.width} × ${meta.height}` : "—"}
              </span>
              <button
                className="text-button fit-button"
                onClick={() => {
                  stageRef.current
                    ?.requestFullscreen?.()
                    .catch(() =>
                      notify(
                        "Fullscreen is not available. Use landscape for a larger view.",
                      ),
                    );
                }}
              >
                Fit <ChevronDown size={12} />
              </button>
            </div>
          </div>
          <div className="viewer-stage" ref={stageRef}>
            <div className="preview-canvas-wrap">
              <canvas
                ref={canvasRef}
                aria-label="Colour graded footage preview"
              />
              <SkinSelection
                canvasRef={canvasRef}
                selection={skinSelection}
                selecting={skinSelecting}
                onChange={setSkinSelection}
                onFinish={() => setSkinSelecting(false)}
                onCancel={cancelSkinSample}
              />
              {skinSelecting && (
                <div className="skin-selection-toolbar">
                  <span>Drag over cheek or forehead · arrows move box</span>
                  <button onClick={() => setSkinSelecting(false)}>
                    Use patch
                  </button>
                  <button onClick={cancelSkinSample}>Cancel sample</button>
                </div>
              )}
              <div className="viewer-badges">
                <span
                  className={compare === 1 ? "original-badge" : "grade-badge"}
                >
                  <span />
                  {compare === 1
                    ? "ORIGINAL"
                    : tested
                      ? `${tested.size}³ LUT TEST`
                      : "GRADED"}
                </span>
                {!source && <span className="sample-badge">SAMPLE STILL</span>}
              </div>
              {compare === 2 && (
                <>
                  <div className="compare-line">
                    <span>
                      <ArrowLeftRight size={14} />
                    </span>
                  </div>
                  <div className="compare-captions">
                    <span>ORIGINAL</span>
                    <span>GRADED</span>
                  </div>
                </>
              )}
              {loading && (
                <div className="loading-overlay">
                  <LoaderCircle size={25} className="spin" />
                  <span>Decoding your footage…</span>
                  <small>Everything stays on your device</small>
                </div>
              )}
              {!loaded && !loading && !error && (
                <div className="loading-overlay">
                  <LoaderCircle className="spin" />
                </div>
              )}
            </div>
          </div>
          <div className="transport">
            <div className="seek-row">
              <span>{timecode(time)}</span>
              <input
                type="range"
                aria-label="Video timeline"
                min="0"
                max={meta?.duration || 1}
                step="0.001"
                value={time}
                disabled={!source || !loaded}
                onChange={(e) => seek(+e.target.value)}
                style={{
                  "--fill": `${meta?.duration ? (time / meta.duration) * 100 : 0}%`,
                }}
              />
              <span>{timecode(meta?.duration)}</span>
            </div>
            <div className="transport-controls">
              <div className="viewer-meta">
                <span className="tiny-dot" />
                {source ? "SOURCE RGB" : "DISPLAY RGB"}
                <span className="bar-divider" />
                {source ? "24 FPS STEP" : "STILL IMAGE"}
              </div>
              <div className="play-controls">
                <IconButton
                  title="Previous frame (←, approximate 24 fps)"
                  onClick={() => stepFrame(-1)}
                  disabled={!source || !loaded}
                >
                  <ChevronLeft size={18} />
                </IconButton>
                <button
                  className="play-button"
                  title={
                    source
                      ? playing
                        ? "Pause (Space)"
                        : "Play (Space)"
                      : "Import a video to play"
                  }
                  aria-label={playing ? "Pause video" : "Play video"}
                  onClick={togglePlay}
                  disabled={!!source && !loaded}
                >
                  {playing ? (
                    <Pause size={16} fill="currentColor" />
                  ) : (
                    <Play size={16} fill="currentColor" />
                  )}
                </button>
                <IconButton
                  title="Next frame (→, approximate 24 fps)"
                  onClick={() => stepFrame(1)}
                  disabled={!source || !loaded}
                >
                  <ChevronRight size={18} />
                </IconButton>
              </div>
              <div className="player-options">
                <IconButton
                  title={muted ? "Unmute" : "Mute"}
                  onClick={() => setMuted(!muted)}
                  disabled={!source}
                >
                  {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </IconButton>
                <IconButton
                  title="Fullscreen preview"
                  onClick={() => {
                    if (stageRef.current?.requestFullscreen)
                      stageRef.current
                        .requestFullscreen()
                        .catch(() =>
                          notify(
                            "Fullscreen unavailable. Rotate your device for a larger preview.",
                          ),
                        );
                    else notify("Rotate your device for a larger preview.");
                  }}
                >
                  <Expand size={16} />
                </IconButton>
              </div>
            </div>
          </div>
          <div className="viewer-footer">
            <div className="compare-controls">
              <button
                className={compare === 0 ? "active" : ""}
                onClick={() => setCompare(0)}
              >
                <SlidersHorizontal size={12} />
                Graded
              </button>
              <button
                className={compare === 1 ? "active" : ""}
                onClick={() => setCompare(1)}
              >
                Original
              </button>
              <button
                className={compare === 2 ? "active" : ""}
                onClick={() => setCompare(2)}
              >
                <Columns2 size={13} />
                Split
              </button>
            </div>
            {tested ? (
              <button
                className="text-button mint"
                onClick={() => setTested(null)}
              >
                <X size={12} />
                Exit LUT test
              </button>
            ) : (
              <span className="compare-hint">
                Press <kbd>\</kbd> to bypass grade
              </span>
            )}
          </div>
        </section>
        <aside className="adjustments-panel">
          <div className="panel-heading">
            <div>
              <SlidersHorizontal size={14} />
              Adjustments
            </div>
            <span className="count">{String(changed).padStart(2, "0")}</span>
          </div>
          <div className="adjust-tabs">
            {[...Object.keys(groups), "HSL"].map((c) => (
              <button
                key={c}
                className={category === c ? "active" : ""}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="adjustment-scroll" ref={adjustmentScrollRef}>
            <div className="adjust-section-title">
              <span>
                {category === "Primary"
                  ? "PRIMARY BALANCE"
                  : category === "Tonal"
                    ? "LIGHT & TONAL RANGE"
                    : category === "HSL"
                      ? "COLOUR MIXER"
                      : "RGB & GLOBAL COLOUR"}
              </span>
              <IconButton
                title={`Reset ${category} adjustments`}
                onClick={() => {
                  change((g) => ({
                    ...g,
                    ...(category === "HSL"
                      ? { hsl: defaultHSL() }
                      : Object.fromEntries(
                          groups[category].map(([k, , , , , , n]) => [k, n]),
                        )),
                  }));
                  setActiveLook("custom");
                }}
              >
                <RotateCcw size={12} />
              </IconButton>
            </div>
            {category === "HSL" ? (
              <HSLMixer
                value={grade.hsl}
                selected={hslChannel}
                onSelect={setHSLChannel}
                onChange={changeHSL}
                onResetSelected={() => {
                  setActiveLook("custom");
                  change((g) => ({
                    ...g,
                    hsl: { ...g.hsl, [hslChannel]: defaultHSL()[hslChannel] },
                  }));
                }}
              />
            ) : (
              groups[category].map(
                ([key, label, min, max, step, unit, neutral]) => (
                  <React.Fragment key={key}>
                    {category === "Primary" && key === "temperature" && (
                      <div className="control-divider">
                        <span>WHITE BALANCE</span>
                      </div>
                    )}
                    <Slider
                      label={
                        WHEEL_LABELS[key]
                          ? `${label} / ${WHEEL_LABELS[key].area}`
                          : label
                      }
                      ariaLabel={label}
                      value={grade[key]}
                      min={min}
                      max={max}
                      step={step}
                      unit={unit}
                      neutral={neutral}
                      onChange={(v) => adjust(key, v)}
                      color={
                        key === "temperature"
                          ? "linear-gradient(90deg,#729dd2,#d4bd85)"
                          : key === "tint"
                            ? "linear-gradient(90deg,#90c8a3,#bd8abd)"
                            : undefined
                      }
                    />
                  </React.Fragment>
                ),
              )
            )}
            {category === "Primary" && (
              <>
                <div className="control-divider">
                  <span>TONAL RANGE</span>
                  <button onClick={() => setCategory("Tonal")}>
                    View all <ArrowUpRight size={10} />
                  </button>
                </div>
                {["highlights", "shadows"].map((key) => (
                  <Slider
                    key={key}
                    label={key === "highlights" ? "Highlights" : "Shadows"}
                    value={grade[key]}
                    min={-100}
                    max={100}
                    onChange={(v) => adjust(key, v)}
                  />
                ))}
              </>
            )}
          </div>
          <div className="pipeline-label">
            <span className="tiny-dot" />
            Full-range RGB<span>NON-DESTRUCTIVE</span>
          </div>
        </aside>
        <section className="colour-panel">
          <div className="colour-panel-heading">
            <div className="tool-tabs">
              <button
                className={tool === "wheels" ? "active" : ""}
                onClick={() => setTool("wheels")}
              >
                <Aperture size={15} />
                Colour wheels
              </button>
              <button
                className={tool === "curves" ? "active" : ""}
                onClick={() => setTool("curves")}
              >
                <svg width="15" height="15" viewBox="0 0 16 16">
                  <path
                    d="M2 2v12h12M3 12C10 12 5 4 14 3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                </svg>
                Curves
              </button>
            </div>
            <span className="colour-model">
              {tool === "wheels"
                ? "SHADOWS · MIDTONES · HIGHLIGHTS · ENTIRE IMAGE"
                : "CUSTOM RGB CURVES"}
              <IconButton
                title="Reset colour tool"
                onClick={() =>
                  change((g) =>
                    tool === "wheels"
                      ? {
                          ...g,
                          lift: 0,
                          gamma: 1,
                          gain: 1,
                          offset: 0,
                          wheels: defaultGrade().wheels,
                        }
                      : { ...g, curves: defaultGrade().curves },
                  )
                }
              >
                <RotateCcw size={12} />
              </IconButton>
            </span>
          </div>
          {tool === "wheels" ? (
            <div className="wheels">
              {["lift", "gamma", "gain", "offset"].map((key) => (
                <Wheel
                  key={key}
                  name={key[0].toUpperCase() + key.slice(1)}
                  value={grade.wheels[key]}
                  master={grade[key]}
                  onChange={(v) => {
                    setActiveLook("custom");
                    change(
                      (g) => ({ ...g, wheels: { ...g.wheels, [key]: v } }),
                      "wheel-" + key,
                    );
                  }}
                  onMaster={(v) => adjust(key, v)}
                  onReset={() =>
                    change((g) => ({
                      ...g,
                      [key]: defaultGrade()[key],
                      wheels: { ...g.wheels, [key]: [0, 0] },
                    }))
                  }
                />
              ))}
            </div>
          ) : (
            <Curves
              curves={grade.curves}
              onChange={(channel, points) => {
                setActiveLook("custom");
                change(
                  (g) => ({ ...g, curves: { ...g.curves, [channel]: points } }),
                  "curve-" + channel,
                );
              }}
            />
          )}
        </section>
        <Scopes
          canvasRef={canvasRef}
          type={scope}
          setType={setScope}
          selection={skinSelection}
          selecting={skinSelecting}
          onSample={beginSkinSample}
          onClear={() => {
            setSkinSelection(null);
            setSkinSelecting(false);
          }}
          sampleSkin={sampleSkin}
        />
      </main>
      <footer className="status-bar">
        <div>
          <span className="status-light" />
          <span>All systems ready</span>
          <span className="bar-divider" />
          <span>100% local processing</span>
        </div>
        <span className="status-center">
          A little science. A lot of feeling.
        </span>
        <div>
          <span>3D LUT</span>
          <span className="bar-divider" />
          <span>17³ / 33³ / 65³</span>
          <span className="version">v1.0</span>
        </div>
      </footer>
      <nav className="mobile-nav" aria-label="Workspace panels">
        {[
          ["media", FolderOpen, "Media"],
          ["grade", SlidersHorizontal, "Adjust"],
          ["colour", Aperture, "Colour"],
          ["scopes", AudioLines, "Scopes"],
        ].map(([id, Icon, label]) => (
          <button
            key={id}
            className={mobile === id ? "active" : ""}
            onClick={() => setMobile(id)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
      {toast && (
        <div className="toast" role="status">
          <CheckCheck size={17} />
          <span>{toast.text}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}
      {error && (
        <div className="error-toast" role="alert">
          <CircleHelp size={18} />
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {dragging && (
        <div
          className="drop-overlay"
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(false);
            importFile(e.dataTransfer.files[0]);
          }}
        >
          <Upload size={40} />
          <h2>Bring your footage.</h2>
          <p>Drop a video to start grading. It stays on your device.</p>
        </div>
      )}
      {exportOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !exportBusy && !testBusy)
              setExportOpen(false);
          }}
        >
          <section
            className="export-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-title"
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow mint">TAKE YOUR LOOK WITH YOU</span>
                <h2 id="export-title">Export your colour.</h2>
              </div>
              <IconButton
                title="Close export"
                disabled={exportBusy || testBusy}
                onClick={() => setExportOpen(false)}
              >
                <X size={19} />
              </IconButton>
            </div>
            <div className="export-preview">
              <img
                src={source ? thumbnail || STILL : STILL}
                alt="Source footage thumbnail"
              />
              <div className="cube-symbol">
                <Layers2 size={35} />
              </div>
              <div>
                <strong>One look. Endless possibilities.</strong>
                <span>Industry-standard 3D .cube LUT</span>
              </div>
              <span className="file-badge">.CUBE</span>
            </div>
            <label className="field-label" htmlFor="lut-name">
              LUT NAME
            </label>
            <div className="name-field">
              <input
                id="lut-name"
                value={exportName}
                maxLength="80"
                onChange={(e) => setExportName(e.target.value)}
                placeholder="Untitled grade"
              />
              <span>.cube</span>
            </div>
            <label className="field-label">LUT RESOLUTION</label>
            <div className="resolution-options">
              {[
                [17, "Compact", "Quick looks"],
                [33, "Recommended", "Production ready"],
                [65, "High precision", "Complex grades"],
              ].map(([n, name, desc]) => (
                <button
                  key={n}
                  className={size === n ? "active" : ""}
                  onClick={() => setSize(n)}
                >
                  <span>
                    {n}{" "}
                    <small>
                      × {n} × {n}
                    </small>
                    {size === n && <Check size={13} />}
                  </span>
                  <strong>{name}</strong>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
            <div className="export-details">
              <div>
                <span>Colour domain</span>
                <b>Full-range RGB · 0–1</b>
              </div>
              <div>
                <span>Lattice points</span>
                <b>{(size ** 3).toLocaleString()}</b>
              </div>
              <div>
                <span>Compatibility</span>
                <b>Resolve, Premiere, FCP & more</b>
              </div>
            </div>
            <div className="export-info">
              <ShieldCheck size={17} />
              <p>
                Generated from your actual colour transforms, not a filter
                preset. Use the same input colour space in your editing
                application.{" "}
                <button
                  onClick={() => {
                    setExportOpen(false);
                    setHelp(true);
                  }}
                >
                  Pipeline details <ArrowUpRight size={10} />
                </button>
              </p>
            </div>
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={exportBusy || testBusy || updating}
                onClick={() => exportLUT(true)}
              >
                {testBusy ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <Play size={14} />
                )}
                Test on footage
              </button>
              <button
                className="button accent"
                disabled={exportBusy || testBusy || updating}
                onClick={() => exportLUT(false)}
              >
                {exportBusy ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <Download size={15} />
                )}{" "}
                {exportBusy ? "Generating…" : "Download LUT"}
                <ArrowUpRight size={14} />
              </button>
            </div>
            <div className="export-bottom">
              Your footage is never included in the export.
            </div>
          </section>
        </div>
      )}
      {help && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setHelp(false);
          }}
        >
          <section
            className="help-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-title"
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow mint">A LITTLE SCIENCE</span>
                <h2 id="help-title">Your colour, without limits.</h2>
              </div>
              <IconButton title="Close guide" onClick={() => setHelp(false)}>
                <X size={20} />
              </IconButton>
            </div>
            <h3>The workflow</h3>
            <p>
              Import a browser-decodable video, or explore with the sample
              still. Balance your image, shape it with wheels and curves,
              compare, then export. All controls and looks are non-destructive.
              Project settings are saved in this browser; media is temporary.
            </p>
            <h3>Colour-by-colour HSL</h3>
            <p>
              Open Adjustments → HSL, choose one of eight colour swatches, then
              adjust Hue, Saturation and Lightness from −100 to +100. Reset a
              single colour or the entire mixer. The colour ranges overlap
              smoothly; this is a colour selection, not a face or object mask.
              All HSL changes are included in preview and exported LUTs.
            </p>
            <h3>Reading the colour wheels</h3>
            <p>
              Lift / Shadows / Black levels · Gamma / Midtones / Faces and
              objects · Gain / Highlights / Brightness · Offset / Entire image /
              Overall exposure. These descriptions explain where to start: the
              wheels affect tonal ranges, not automatically detected faces or
              objects. “Overall exposure” describes Offset’s whole-image reach;
              the Exposure slider remains the EV control.
            </p>
            <h3>A consistent colour pipeline</h3>
            <p>
              Chromatic grades display-referred, full-range RGB. Exposure and
              balance → lift / gamma / gain / offset → contrast and tonal
              controls → RGB mix → saturation, vibrance and hue → selective
              colour HSL → luminance → master curve → channel curves → output
              clamp.
            </p>
            <p>
              The GPU preview uses trilinear interpolation of a 33³
              floating-point LUT from the same transform as export. “Test on
              footage” previews the exact selected export lattice. Small
              interpolation differences between lattice sizes and other
              applications are normal.
            </p>
            <h3>Using your LUT in an editor</h3>
            <p>
              Use the same input colour space and full-range RGB. For log or HDR
              footage, first convert to SDR Rec.709 using your editor’s colour
              management, then apply this creative LUT. Browser video decoding
              and display colour management can vary; this is not a calibrated
              HDR or scene-linear mastering system. No spatial, temporal or
              audio effects are baked into a LUT.
            </p>
            <h3>Keyboard shortcuts</h3>
            <div className="shortcuts">
              <span>
                Playback<kbd>Space</kbd>
              </span>
              <span>
                Bypass grade<kbd>\</kbd>
              </span>
              <span>
                Undo<kbd>⌘ / Ctrl Z</kbd>
              </span>
              <span>
                Redo<kbd>⌘ / Ctrl ⇧ Z</kbd>
              </span>
              <span>
                Frame step (approx. 24 fps)<kbd>← →</kbd>
              </span>
              <span>
                Reset a slider / wheel<kbd>Double-click</kbd>
              </span>
            </div>
            <p className="help-note">
              MP4 / H.264 is the safest choice across browsers. MOV is a
              container; ProRes and HEVC availability depends on your device.
              Scopes are sampled monitoring aids, not calibrated instruments. In
              Scopes → Vectorscope, enable the skin tone reference line and
              choose Sample skin area. Playback pauses; drag a small box over a
              cheek or forehead. Arrows move the box, Shift+arrows resize it,
              Enter accepts and Escape cancels. The white patch marker measures
              graded colour even in Original/Split view. The line is a hue
              guide, not a perfect-skin target, exposure meter or face detector.
              The box does not track faces or restrict grading; Clear sample
              removes it. Mobile uses inline, muted playback until you enable
              audio.
            </p>
            <button className="button accent" onClick={() => setHelp(false)}>
              Back to the studio <ArrowUpRight size={15} />
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
