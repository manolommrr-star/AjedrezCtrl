"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import type {
  CameraPermissionState,
  QRValidationResult,
} from "@/core/types/supabase";

export interface UseQRScannerOptions {
  autoStart?: boolean;
  initialFacingMode?: "environment" | "user";
  debounceMs?: number;
  onValidateCode: (rawCode: string) => Promise<QRValidationResult>;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: {
      formats?: string[];
    }) => BarcodeDetectorLike;
  }
}

/**
 * UseQRScanner — Hook personalizado de cámara + lectura QR en tiempo real + fallback manual.
 */
export function useQRScanner({
  autoStart = true,
  initialFacingMode = "environment",
  debounceMs = 1800,
  onValidateCode,
}: UseQRScannerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const isValidatingRef = useRef(false);
  const lastScanRef = useRef<{ value: string; time: number }>({
    value: "",
    time: 0,
  });

  const [permissionState, setPermissionState] =
    useState<CameraPermissionState>("prompt");
  const [facingMode, setFacingMode] = useState<"environment" | "user">(
    initialFacingMode
  );
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<QRValidationResult | null>(null);
  const [scanHistory, setScanHistory] = useState<QRValidationResult[]>([]);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
    setIsScanning(false);
  }, []);

  const handleDecodedValue = useCallback(
    async (raw: string, bypassDebounce = false) => {
      const trimmed = raw.trim();
      if (!trimmed || isValidatingRef.current) return;

      const now = Date.now();
      if (
        !bypassDebounce &&
        lastScanRef.current.value === trimmed &&
        now - lastScanRef.current.time < debounceMs
      ) {
        return;
      }

      lastScanRef.current = { value: trimmed, time: now };
      isValidatingRef.current = true;
      setIsValidating(true);

      try {
        const result = await onValidateCode(trimmed);
        setLastResult(result);
        setScanHistory((prev) => [result, ...prev].slice(0, 8));
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Error inesperado al validar el boleto.";
        const fallbackResult: QRValidationResult = {
          status: "error",
          title: "Error de validación",
          message,
          scannedRaw: trimmed,
          timestamp: new Date().toISOString(),
        };
        setLastResult(fallbackResult);
      } finally {
        isValidatingRef.current = false;
        setIsValidating(false);
      }
    },
    [debounceMs, onValidateCode]
  );

  const scanFrameRef = useRef<() => Promise<void>>(async () => {});

  const scanFrame = useCallback(async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !streamRef.current) return;

    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
      const width = video.videoWidth;
      const height = video.videoHeight;

      if (width > 0 && height > 0) {
        // 1. Try native BarcodeDetector when supported
        if (detectorRef.current) {
          try {
            const barcodes = await detectorRef.current.detect(video);
            const firstValue = barcodes.find((b) => b.rawValue)?.rawValue;
            if (firstValue) {
              await handleDecodedValue(firstValue);
            }
          } catch {
            // Fall through to jsQR
          }
        }

        // 2. Universal jsQR decoding via canvas
        if (canvas && !isValidatingRef.current) {
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, width, height);
            const imageData = ctx.getImageData(0, 0, width, height);
            const decoded = jsQR(
              imageData.data,
              imageData.width,
              imageData.height,
              { inversionAttempts: "dontInvert" }
            );
            if (decoded?.data) {
              await handleDecodedValue(decoded.data);
            }
          }
        }
      }
    }

    if (streamRef.current) {
      rafRef.current = requestAnimationFrame(() => {
        void scanFrameRef.current();
      });
    }
  }, [handleDecodedValue]);

  useEffect(() => {
    scanFrameRef.current = scanFrame;
  }, [scanFrame]);

  const startCamera = useCallback(
    async (overrideFacing?: "environment" | "user") => {
      const targetFacing = overrideFacing ?? facingMode;
      setError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setPermissionState("unsupported");
        setError(
          "Este navegador o contexto no permite acceso a la cámara. Usa el ingreso manual."
        );
        return false;
      }

      stopCamera();

      try {
        // Initialize native BarcodeDetector if available
        if (typeof window !== "undefined" && window.BarcodeDetector) {
          try {
            detectorRef.current = new window.BarcodeDetector({
              formats: ["qr_code"],
            });
          } catch {
            detectorRef.current = null;
          }
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        setPermissionState("granted");
        setIsCameraActive(true);
        setIsScanning(true);

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
        return true;
      } catch (err) {
        const domErr = err as DOMException | undefined;
        if (
          domErr?.name === "NotAllowedError" ||
          domErr?.name === "PermissionDeniedError"
        ) {
          setPermissionState("denied");
          setError(
            "Permiso de cámara denegado. Habilítalo en tu navegador o usa el ingreso manual."
          );
        } else if (domErr?.name === "NotFoundError") {
          setPermissionState("unsupported");
          setError(
            "No se detectó cámara disponible. Usa el ingreso manual de boletos."
          );
        } else {
          setPermissionState("denied");
          setError(
            "No se pudo iniciar la cámara. Verifica permisos o usa el ingreso manual."
          );
        }
        setIsCameraActive(false);
        setIsScanning(false);
        return false;
      }
    },
    [facingMode, scanFrame, stopCamera]
  );

  const toggleFacingMode = useCallback(async () => {
    const next = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    if (isCameraActive) {
      await startCamera(next);
    }
  }, [facingMode, isCameraActive, startCamera]);

  const submitManualCode = useCallback(
    async (manualInput: string) => {
      await handleDecodedValue(manualInput, true);
    },
    [handleDecodedValue]
  );

  const resetResult = useCallback(() => {
    setLastResult(null);
    lastScanRef.current = { value: "", time: 0 };
  }, []);

  useEffect(() => {
    const timerId = autoStart
      ? window.setTimeout(() => {
          void startCamera(initialFacingMode);
        }, 0)
      : null;

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      stopCamera();
    };
    // Only run autoStart on mount/unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  return {
    videoRef,
    canvasRef,
    permissionState,
    facingMode,
    isCameraActive,
    isScanning,
    isValidating,
    error,
    lastResult,
    scanHistory,
    startCamera,
    stopCamera,
    toggleFacingMode,
    submitManualCode,
    resetResult,
  };
}

export const UseQRScanner = useQRScanner;
