import { useEffect, useRef } from "react";

// V2 hero animation: glowing rings with threads drawn through their centre. Runs only while the hero is on screen and
// the tab is visible; with reduced motion it draws one still frame. Purely decorative.
const RINGS: [number, number, string, number][] = [
  [1, 2, "164,80,57", 0.5],
  [0.88, 4, "240,120,47", 0.4],
  [0.74, 8, "251,175,99", 0.3],
  [0.5, 14, "251,175,99", 0.14],
];

function draw(ctx: CanvasRenderingContext2D, W: number, H: number, t: number) {
  ctx.clearRect(0, 0, W, H);
  const mob = W < 700;
  const cx = mob ? W * 0.5 : W * 0.2;
  const cy = mob ? H * 0.97 : H * 0.8;
  const R = mob ? W * 0.6 : Math.min(W * 0.3, H * 0.62);
  ctx.save();
  RINGS.forEach(([scale, width, rgb, alpha], r) => {
    const rad = R * scale * (1 + 0.012 * Math.sin(t * 0.5 + r * 1.3));
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgba(${rgb},${alpha})`;
    ctx.shadowColor = `rgba(${rgb},0.55)`;
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
  const N = mob ? 16 : 26;
  const step = mob ? 8 : 12;
  const grad = ctx.createLinearGradient(W, 0, cx, 0);
  grad.addColorStop(0, "rgba(110,134,166,0.14)");
  grad.addColorStop(0.6, "rgba(170,112,98,0.3)");
  grad.addColorStop(1, "rgba(251,175,99,0.55)");
  ctx.strokeStyle = grad;
  ctx.lineWidth = 1;
  for (let i = 0; i < N; i++) {
    const base = H * (-0.1 + (1.2 * i) / (N - 1));
    ctx.beginPath();
    for (let j = 0, x = W + 20; x >= -20; j++, x -= step) {
      let y = base + Math.sin(x * 0.004 + t * 0.25 + i * 0.23) * H * 0.06 + Math.sin(x * 0.011 - t * 0.18 + i * 0.5) * H * 0.015;
      const d = (x - cx) / (W * 0.25);
      y += (cy - y) * 0.9 * Math.exp(-d * d);
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    let raf = 0;
    let inView = false;
    let t = 7.5;
    let size = { w: 0, h: 0 };

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      size = { w, h };
    };
    const tick = (now: number) => {
      t = (now - start) / 1000;
      draw(ctx, size.w, size.h, t);
      raf = requestAnimationFrame(tick);
    };
    const update = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      fit();
      if (inView && document.visibilityState === "visible" && !reduce.matches) raf = requestAnimationFrame(tick);
      else draw(ctx, size.w, size.h, reduce.matches ? 7.5 : t);
    };

    const io = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1]?.isIntersecting ?? false;
      update();
    });
    io.observe(canvas);
    document.addEventListener("visibilitychange", update);
    reduce.addEventListener("change", update);
    window.addEventListener("resize", update);
    update();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      reduce.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" />;
}
