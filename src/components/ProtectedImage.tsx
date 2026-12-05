import { useEffect, useRef, useState } from 'react';

interface ProtectedImageProps {
  src: string;
  fallbackSrc?: string;
  alt?: string;
  className?: string;
  watermark?: string;
  watermarkOpacity?: number;
}

export default function ProtectedImage({
  src,
  fallbackSrc,
  alt = 'Protected visual',
  className = '',
  watermark = 'Dr sami ali',
  watermarkOpacity = 0.2,
}: ProtectedImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const renderCanvas = () => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!container || !canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.max(1, Math.round(width * dpr));
    const targetH = Math.max(1, Math.round(height * dpr));

    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, targetW, targetH);

    // Object-cover math
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = targetW / targetH;
    let drawW = targetW;
    let drawH = targetH;
    let offsetX = 0;
    let offsetY = 0;

    if (imgRatio > boxRatio) {
      drawH = targetH;
      drawW = drawH * imgRatio;
      offsetX = (targetW - drawW) / 2;
    } else {
      drawW = targetW;
      drawH = drawW / imgRatio;
      offsetY = (targetH - drawH) / 2;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    // Bake watermark directly into rendered canvas pixels
    if (watermark) {
      ctx.save();
      const baseSize = Math.min(targetW, targetH);
      const fontSize = Math.max(12 * dpr, Math.round(baseSize * 0.045));
      ctx.font = `700 ${fontSize}px "Alexandria", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(targetW / 2, targetH / 2);
      ctx.rotate(-Math.PI / 6);

      const stepX = fontSize * 8.5;
      const stepY = fontSize * 4.5;
      const diag = Math.hypot(targetW, targetH);

      for (let y = -diag; y <= diag; y += stepY) {
        for (let x = -diag; x <= diag; x += stepX) {
          ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(0.65, watermarkOpacity * 0.95)})`;
          ctx.fillText(watermark, x + 1, y + 1);
          ctx.fillStyle = `rgba(255, 255, 255, ${watermarkOpacity})`;
          ctx.fillText(watermark, x, y);
        }
      }
      ctx.restore();
    }
  };

  // Lock canvas extraction APIs once
  useEffect(() => {
    const canvas = canvasRef.current as (HTMLCanvasElement & { __locked?: boolean }) | null;
    if (!canvas || canvas.__locked) return;
    canvas.__locked = true;
    try {
      Object.defineProperty(canvas, 'toDataURL', {
        value: () => '',
        configurable: false,
        writable: false,
      });
      Object.defineProperty(canvas, 'toBlob', {
        value: () => {},
        configurable: false,
        writable: false,
      });
    } catch {
      // Ignore if environment forbids redefining canvas methods
    }
  }, []);

  // Load image into memory without exposing an <img> node in the DOM
  useEffect(() => {
    let active = true;
    setLoaded(false);
    setFailed(false);

    const loadSource = (sourceUrl: string, allowFallback: boolean) => {
      if (!sourceUrl) {
        if (allowFallback && fallbackSrc) {
          loadSource(fallbackSrc, false);
        } else {
          setFailed(true);
        }
        return;
      }

      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (!active) return;
        imgRef.current = img;
        setLoaded(true);
        requestAnimationFrame(renderCanvas);
      };
      img.onerror = () => {
        if (!active) return;
        if (allowFallback && fallbackSrc && fallbackSrc !== sourceUrl) {
          loadSource(fallbackSrc, false);
        } else {
          setFailed(true);
        }
      };
      img.src = sourceUrl;
    };

    loadSource(src, true);

    return () => {
      active = false;
    };
  }, [src, fallbackSrc]);

  // Re-render canvas on container resize or watermark change
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      requestAnimationFrame(renderCanvas);
    });
    observer.observe(container);

    if (loaded) {
      requestAnimationFrame(renderCanvas);
    }

    return () => observer.disconnect();
  }, [loaded, watermark, watermarkOpacity]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={alt}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={`relative w-full h-full overflow-hidden select-none ${className}`}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
    >
      {!loaded && !failed && (
        <div className="absolute inset-0 bg-card/60 animate-pulse" />
      )}

      <canvas
        ref={canvasRef}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className="block w-full h-full pointer-events-none select-none"
      />

      {/* Transparent interaction guard preventing long-press save / image drag across desktop, iOS & Android */}
      <div
        aria-hidden="true"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        className="absolute inset-0 z-10 select-none bg-transparent"
        style={{
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
          touchAction: 'pan-y',
        }}
      />
    </div>
  );
}
