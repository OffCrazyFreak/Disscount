"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export default function useCameraDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const requestIdRef = useRef(0);

  const refreshDevices = useCallback(() => {
    const requestId = ++requestIdRef.current;
    const mediaDevices = navigator.mediaDevices;

    if (!mediaDevices?.enumerateDevices) return;

    void mediaDevices
      .enumerateDevices()
      .then((availableDevices) => {
        if (requestId !== requestIdRef.current) return;

        setDevices(
          availableDevices.filter(
            // Before permission the spec returns blank placeholders, and Radix Select throws on an empty value.
            (device) => device.kind === "videoinput" && device.deviceId,
          ),
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;

    refreshDevices();
    // Some locked-down browsers hand over a mediaDevices without events, and a throw here closes the page.
    mediaDevices?.addEventListener?.("devicechange", refreshDevices);

    return () => {
      requestIdRef.current += 1;
      mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  return { devices, refreshDevices };
}
