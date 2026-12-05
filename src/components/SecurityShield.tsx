import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';

interface SecurityShieldProps {
  disabled?: boolean;
}

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
};

export default function SecurityShield({ disabled = false }: SecurityShieldProps) {
  const [curtainReason, setCurtainReason] = useState<string | null>(null);
  const [isFocusObscured, setIsFocusObscured] = useState(false);
  const timerRef = useRef<number | null>(null);

  const triggerCurtain = (reason: string, durationMs = 3000) => {
    if (disabled) return;
    setCurtainReason(reason);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCurtainReason(null);
      timerRef.current = null;
    }, durationMs);
  };

  const scrubClipboard = () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard
          .writeText('Protected Content — Copying and screenshots are restricted.')
          .catch(() => {});
      }
    } catch {
      // Ignore clipboard permission errors
    }
  };

  useEffect(() => {
    if (disabled) {
      setCurtainReason(null);
      setIsFocusObscured(false);
      return;
    }

    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDragStart = (e: DragEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
    };

    const handleSelectStart = (e: Event) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      scrubClipboard();
      triggerCurtain('Copying content is disabled to protect patient privacy.', 2200);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key?.toLowerCase() || '';
      const code = e.code || '';
      const editable = isEditableElement(e.target);

      // 1. PrintScreen (Windows / Linux)
      if (e.key === 'PrintScreen' || code === 'PrintScreen' || e.keyCode === 44) {
        e.preventDefault();
        e.stopPropagation();
        scrubClipboard();
        triggerCurtain('Screen capture is restricted on this portfolio.', 3500);
        return;
      }

      // 2. Windows Snipping Tool (Win + Shift + S)
      if (e.metaKey && e.shiftKey && key === 's') {
        e.preventDefault();
        e.stopPropagation();
        scrubClipboard();
        triggerCurtain('Screen capture shortcuts are restricted.', 3500);
        return;
      }

      // 3. macOS Screenshot Shortcuts (Cmd + Shift + 3/4/5/6)
      if (
        e.metaKey &&
        e.shiftKey &&
        (['3', '4', '5', '6', '#', '$', '%', '^'].includes(e.key) ||
          ['Digit3', 'Digit4', 'Digit5', 'Digit6'].includes(code))
      ) {
        e.preventDefault();
        e.stopPropagation();
        scrubClipboard();
        triggerCurtain('Screen capture shortcuts are restricted.', 3500);
        return;
      }

      // 4. DevTools Shortcuts
      if (
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c', 'k'].includes(key)) ||
        (e.metaKey && e.altKey && ['i', 'j', 'c', 'u'].includes(key))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      // 5. Save, Print, View Source, Copy, Cut, Select All
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
        triggerCurtain('Downloading and printing are disabled.', 2500);
        return;
      }

      if (!editable && (e.ctrlKey || e.metaKey) && ['c', 'x', 'a'].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44) {
        scrubClipboard();
        triggerCurtain('Screen capture is restricted on this portfolio.', 3500);
      }
    };

    // Detect 3-finger Android screenshot swipe gesture
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches && e.touches.length >= 3) {
        e.preventDefault();
        triggerCurtain('Multi-touch capture gestures are restricted.', 3000);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches && e.touches.length >= 3) {
        e.preventDefault();
        triggerCurtain('Multi-touch capture gestures are restricted.', 3000);
      }
    };

    // Obscure content when window loses focus or app is backgrounded (app switcher / snipping tool / screen recording)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setIsFocusObscured(true);
      } else if (document.visibilityState === 'visible' && document.hasFocus()) {
        setIsFocusObscured(false);
      }
    };

    const handleWindowBlur = () => {
      setIsFocusObscured(true);
    };

    const handleWindowFocus = () => {
      setIsFocusObscured(false);
    };

    const handleBeforePrint = () => {
      triggerCurtain('Printing clinical content is disabled.', 3500);
    };

    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('selectstart', handleSelectStart, true);
    document.addEventListener('copy', handleCopyOrCut, true);
    document.addEventListener('cut', handleCopyOrCut, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    document.addEventListener('touchstart', handleTouchStart, { passive: false, capture: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('beforeprint', handleBeforePrint);

    return () => {
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('selectstart', handleSelectStart, true);
      document.removeEventListener('copy', handleCopyOrCut, true);
      document.removeEventListener('cut', handleCopyOrCut, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      document.removeEventListener('touchstart', handleTouchStart, true);
      document.removeEventListener('touchmove', handleTouchMove, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('beforeprint', handleBeforePrint);
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [disabled]);

  const isVisible = !disabled && (Boolean(curtainReason) || isFocusObscured);
  if (!isVisible) return null;

  return (
    <div
      onClick={() => {
        if (document.visibilityState === 'visible') {
          setIsFocusObscured(false);
        }
      }}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-[#060709]/95 backdrop-blur-3xl p-6 select-none"
    >
      <div className="max-w-md w-full bg-[#111419] border border-gold/30 rounded-[2.5rem] p-10 text-center shadow-2xl">
        <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-gold/10 border border-gold/30 flex items-center justify-center text-gold">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-serif text-white mb-3">Protected Clinical Content</h3>
        <p className="text-sm text-white/50 leading-relaxed">
          {curtainReason || 'Content is hidden while the window is inactive to protect patient privacy and clinical images.'}
        </p>
      </div>
    </div>
  );
}
