"use client";

/** Decodes single frames on demand, keeping only a handful around the current one. */
import { useEffect, useState } from "react";
import { fitSize, type VideoReader } from "@/lib/video/reader";

const KEEP = 10;

interface Cache {
  images: Map<number, ImageBitmap>;
  queue: Promise<unknown>;
  wanted: number;
}

const caches = new WeakMap<VideoReader, Cache>();

function cacheFor(reader: VideoReader): Cache {
  let cache = caches.get(reader);
  if (!cache) caches.set(reader, (cache = { images: new Map(), queue: Promise.resolve(), wanted: -1 }));
  return cache;
}

async function load(reader: VideoReader, cache: Cache, index: number) {
  // Skip work for frames the user has already scrubbed past.
  if (cache.wanted !== index || cache.images.has(index)) return;
  const { width, height, timestamps } = reader.info;
  const size = fitSize(width, height, 1920);
  const from = Math.max(0, index - 2), to = Math.min(timestamps.length - 1, index + 3);
  const wanted: number[] = [];
  for (let i = from; i <= to; i++) wanted.push(i);
  await reader.forEach(wanted, size.width, size.height, async (i, canvas) => {
    if (!cache.images.has(i)) cache.images.set(i, await createImageBitmap(canvas));
  });
  for (const key of [...cache.images.keys()].sort((a, b) => Math.abs(b - index) - Math.abs(a - index))) {
    if (cache.images.size <= KEEP) break;
    cache.images.get(key)!.close();
    cache.images.delete(key);
  }
}

export function releaseFrames(reader: VideoReader) {
  const cache = caches.get(reader);
  cache?.images.forEach((image) => image.close());
  caches.delete(reader);
}

export function useFrame(reader: VideoReader, index: number) {
  const [state, setState] = useState<{ index: number; image: ImageBitmap | null; error: string | null }>({
    index: -1,
    image: null,
    error: null,
  });

  useEffect(() => {
    let live = true;
    const cache = cacheFor(reader);
    cache.wanted = index;
    cache.queue = cache.queue
      .then(() => load(reader, cache, index))
      .then(
        () => {
          const image = cache.images.get(index);
          if (live && image) setState({ index, image, error: null });
        },
        (error: Error) => {
          if (live) setState({ index, image: null, error: error.message });
        },
      );
    return () => {
      live = false;
    };
  }, [reader, index]);

  // A closed bitmap has zero size: never hand one to the canvas.
  const image = state.image && state.image.width > 0 ? state.image : null;
  return { image, error: state.error, stale: state.index !== index };
}
