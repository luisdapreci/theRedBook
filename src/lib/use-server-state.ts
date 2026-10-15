"use client";

import { useState, type Dispatch, type SetStateAction } from "react";

/** Keep optimistic state until a refreshed server snapshot replaces its source. */
export function useServerState<T>(initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [source, setSource] = useState(() => initial);
  const [value, setValue] = useState(() => initial);
  if (source !== initial) {
    setSource(() => initial);
    setValue(() => initial);
    return [initial, setValue];
  }
  return [value, setValue];
}
