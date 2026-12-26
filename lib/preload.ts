export interface PreloadResult {
  total: number;
  loaded: number;
  failed: string[];
}

/**
 * Preloads all image URLs into browser cache & decodes them before Block 1
 * starts so network latency never contaminates reaction time measurements.
 */
export async function preloadImages(
  urls: string[],
  onProgress?: (loaded: number, total: number) => void,
  timeoutMs = 15000
): Promise<PreloadResult> {
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean)));
  const total = uniqueUrls.length;

  if (total === 0) {
    onProgress?.(0, 0);
    return { total: 0, loaded: 0, failed: [] };
  }

  let loaded = 0;
  const failed: string[] = [];

  await Promise.all(
    uniqueUrls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          let settled = false;

          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (!ok) failed.push(url);
            loaded += 1;
            onProgress?.(loaded, total);
            resolve();
          };

          const timer = setTimeout(() => finish(false), timeoutMs);

          img.decoding = "async";
          img.onload = () => {
            if (typeof img.decode === "function") {
              img
                .decode()
                .then(() => finish(true))
                .catch(() => finish(true)); // already loaded even if decode rejects
            } else {
              finish(true);
            }
          };
          img.onerror = () => finish(false);
          img.src = url;
        })
    )
  );

  return { total, loaded, failed };
}
