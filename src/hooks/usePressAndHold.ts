import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

export interface UsePressAndHoldParams {
  /** Berapa lama harus ditahan sebelum dianggap selesai (milidetik). */
  holdMs: number;
  /** Dipanggil tepat saat durasi tahan tercapai (bukan saat jari dilepas). */
  onHoldComplete: () => void;
  /** Dipanggil saat tombol hanya diketuk singkat (termasuk lewat keyboard). */
  onTap?: () => void;
  /** Dipanggil begitu jari menyentuh tombol, untuk feedback awal. */
  onPressStart?: () => void;
  /** Dipanggil saat tombol dilepas sebelum durasi tahan tercapai. */
  onRelease?: () => void;
  /** Dipanggil berkala selama tombol ditahan, untuk getaran progres. */
  onHoldTick?: () => void;
  /** Selang antar onHoldTick (milidetik). */
  holdTickMs?: number;
  /** Toleransi geser jari sebelum gestur tahan dibatalkan (piksel). */
  moveTolerancePx?: number;
}

export interface PressAndHoldHandlers {
  /** True selama tombol sedang ditahan dan timer masih berjalan. */
  isHolding: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerLeave: (event: ReactPointerEvent<HTMLElement>) => void;
  /** Pasang di onClick agar tap/keyboard tetap bekerja tanpa menembak dua kali. */
  onClick: (event: ReactMouseEvent<HTMLElement>) => void;
}

/**
 * Gestur "tahan untuk picu": selesai tepat saat durasi tercapai, dibatalkan bila
 * jari bergeser terlalu jauh, dan tetap meneruskan tap singkat lewat onClick
 * (sehingga akses keyboard/tombol tetap berfungsi seperti sebelumnya).
 * onRelease hanya dipanggil saat tombol dilepas ketika gestur masih aktif,
 * sehingga pelepasan setelah tahan selesai tidak menembak dua kali.
 *
 * Sengaja tidak memakai state progres per-frame: cincin progres dianimasikan
 * lewat CSS agar tidak memicu re-render 60 fps.
 */
export function usePressAndHold({
  holdMs,
  onHoldComplete,
  onTap,
  onPressStart,
  onRelease,
  onHoldTick,
  holdTickMs = 700,
  moveTolerancePx = 14,
}: UsePressAndHoldParams): PressAndHoldHandlers {
  const [isHolding, setIsHolding] = useState(false);

  const timeoutRef = useRef<number | null>(null);
  const tickRef = useRef<number | null>(null);
  const originRef = useRef({ x: 0, y: 0 });
  const isActiveRef = useRef(false);
  const suppressNextClickRef = useRef(false);

  // Callback disimpan di ref agar handler tidak dipasang ulang setiap render
  // (layar ini ikut ter-render oleh update GPS/telemetri).
  const holdCompleteRef = useRef(onHoldComplete);
  holdCompleteRef.current = onHoldComplete;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const pressStartRef = useRef(onPressStart);
  pressStartRef.current = onPressStart;
  const releaseRef = useRef(onRelease);
  releaseRef.current = onRelease;
  const holdTickRef = useRef(onHoldTick);
  holdTickRef.current = onHoldTick;
  const holdTickMsRef = useRef(holdTickMs);
  holdTickMsRef.current = holdTickMs;
  const holdMsRef = useRef(holdMs);
  holdMsRef.current = holdMs;
  const toleranceRef = useRef(moveTolerancePx);
  toleranceRef.current = moveTolerancePx;

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (tickRef.current !== null) {
      window.clearInterval(tickRef.current);
      tickRef.current = null;
    }
  }, []);

  const stopGesture = useCallback(() => {
    const wasActive = isActiveRef.current;
    isActiveRef.current = false;
    clearTimer();
    setIsHolding(false);
    // Beri tahu pelepasan hanya bila gestur masih aktif saat tombol dilepas;
    // setelah tahan selesai, onHoldComplete sudah menangani akhirannya.
    if (wasActive) {
      releaseRef.current?.();
    }
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      // Hanya tombol kiri mouse; sentuhan selalu lolos.
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      clearTimer();
      isActiveRef.current = true;
      suppressNextClickRef.current = false;
      originRef.current = { x: event.clientX, y: event.clientY };

      setIsHolding(true);
      pressStartRef.current?.();

      // Getaran progres selama ditahan supaya pengguna merasakan hitungannya.
      tickRef.current = window.setInterval(() => {
        holdTickRef.current?.();
      }, holdTickMsRef.current);

      timeoutRef.current = window.setTimeout(() => {
        if (!isActiveRef.current) return;
        isActiveRef.current = false;
        // Klik yang menyusul setelah tahan selesai harus diabaikan.
        suppressNextClickRef.current = true;
        clearTimer();
        setIsHolding(false);
        holdCompleteRef.current();
      }, holdMsRef.current);
    },
    [clearTimer],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (!isActiveRef.current) return;
      const dx = event.clientX - originRef.current.x;
      const dy = event.clientY - originRef.current.y;
      if (Math.hypot(dx, dy) > toleranceRef.current) {
        // Jari bergeser terlalu jauh (mis. dimaksudkan untuk scroll): batalkan.
        stopGesture();
      }
    },
    [stopGesture],
  );

  const onPointerUp = useCallback(
    () => {
      if (!isActiveRef.current) return;
      // Tap singkat ditangani lewat onClick agar keyboard tetap berfungsi.
      stopGesture();
    },
    [stopGesture],
  );

  const onPointerCancel = useCallback(() => {
    stopGesture();
    suppressNextClickRef.current = false;
  }, [stopGesture]);

  const onPointerLeave = useCallback(() => {
    if (!isActiveRef.current) return;
    stopGesture();
  }, [stopGesture]);

  const onClick = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    if (suppressNextClickRef.current) {
      // Klik lanjutan setelah gestur tahan selesai: sudah ditangani onHoldComplete.
      suppressNextClickRef.current = false;
      event.preventDefault();
      return;
    }
    tapRef.current?.();
  }, []);

  return {
    isHolding,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave,
    onClick,
  };
}
