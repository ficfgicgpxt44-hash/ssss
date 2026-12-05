import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, Lock } from 'lucide-react';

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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isFocusObscured, setIsFocusObscured] = useState(false);
  const timerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const triggerCurtain = (reason: string, durationMs = 3000) => {
    if (disabled) return;
    setCurtainReason(reason);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCurtainReason(null);
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        document.body.classList.remove('security-obscured');
      }
      timerRef.current = null;
    }, durationMs);
  };

  const triggerToast = (message: string, durationMs = 2200) => {
    if (disabled) return;
    setToastMessage(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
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
    const applySyncObscure = (obscure: boolean) => {
      if (obscure) {
        document.body.classList.add('security-obscured');
      } else {
        document.body.classList.remove('security-obscured');
      }
    };

    if (disabled) {
      applySyncObscure(false);
      setCurtainReason(null);
      setToastMessage(null);
      setIsFocusObscured(false);
      return;
    }

    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableElement(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      triggerToast('Protected Content — Right-click & saving are disabled');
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
        applySyncObscure(true);
        scrubClipboard();
        triggerCurtain('Screen capture is restricted on this portfolio.', 3500);
        return;
      }

      // 2. Windows Snipping Tool (Win + Shift + S)
      if (e.metaKey && e.shiftKey && key === 's') {
        e.preventDefault();
        e.stopPropagation();
        applySyncObscure(true);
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
        applySyncObscure(true);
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
        triggerToast('Developer tools shortcuts are disabled');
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
        triggerToast('Copying content is disabled');
      }
    };

    const codeOrKeyIsPrintScreen = (e: KeyboardEvent) =>
      e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44;

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || codeOrKeyIsPrintScreen(e)) {
        applySyncObscure(true);
        scrubClipboard();
        triggerCurtain('Screen capture is restricted on this portfolio.', 3500);
      }
    };

    // Detect 3-finger Android/iOS screenshot swipe gesture + mobile long-press save attempt
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches && e.touches.length >= 3) {
        e.preventDefault();
        applySyncObscure(true);
        triggerCurtain('Multi-touch screen capture is restricted on mobile.', 3500);
        return;
      }

      if (e.touches && e.touches.length === 1 && !isEditableElement(e.target)) {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[role="img"]')) {
          if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = window.setTimeout(() => {
            triggerToast('تم تعطيل حفظ أو تصوير الصور لحماية الخصوصية');
          }, 420);
        }
      }
    };

    const clearLongPress = () => {
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      clearLongPress();
      if (e.touches && e.touches.length >= 3) {
        e.preventDefault();
        applySyncObscure(true);
        triggerCurtain('Multi-touch screen capture is restricted on mobile.', 3500);
      }
    };

    // Synchronously obscure page content on app-switcher, notification shade, Control Center, or screen lock
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        applySyncObscure(true);
        setIsFocusObscured(true);
      } else if (document.visibilityState === 'visible' && document.hasFocus()) {
        applySyncObscure(false);
        setIsFocusObscured(false);
      }
    };

    const handleWindowBlur = () => {
      applySyncObscure(true);
      setIsFocusObscured(true);
    };

    const handleWindowFocus = () => {
      applySyncObscure(false);
      setIsFocusObscured(false);
    };

    const handlePageHide = () => {
      applySyncObscure(true);
      setIsFocusObscured(true);
    };

    const handleBeforePrint = () => {
      applySyncObscure(true);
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
    document.addEventListener('touchend', clearLongPress, true);
    document.addEventListener('touchcancel', clearLongPress, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('freeze', handlePageHide);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('beforeprint', handleBeforePrint);

    return () => {
      applySyncObscure(false);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('selectstart', handleSelectStart, true);
      document.removeEventListener('copy', handleCopyOrCut, true);
      document.removeEventListener('cut', handleCopyOrCut, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      document.removeEventListener('touchstart', handleTouchStart, true);
      document.removeEventListener('touchmove', handleTouchMove, true);
      document.removeEventListener('touchend', clearLongPress, true);
      document.removeEventListener('touchcancel', clearLongPress, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('freeze', handlePageHide);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('beforeprint', handleBeforePrint);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      clearLongPress();
    };
  }, [disabled]);

  if (disabled) return null;

  const isCurtainVisible = Boolean(curtainReason) || isFocusObscured;

  return (
    <>
      {toastMessage && !isCurtainVisible && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9998] px-5 py-3 rounded-2xl bg-[#111419]/95 border border-gold/40 text-gold text-xs font-bold tracking-wide shadow-2xl flex items-center gap-2.5 backdrop-blur-xl pointer-events-none">
          <Lock className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {isCurtainVisible && (
        <div
          onClick={() => {
            if (document.visibilityState === 'visible') {
              setIsFocusObscured(false);
              setCurtainReason(null);
              document.body.classList.remove('security-obscured');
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
      )}
    </>
  );
}
