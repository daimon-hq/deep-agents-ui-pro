const SUPPORTED_RUN_STREAM_MODES = new Set([
  "values",
  "messages",
  "messages-tuple",
  "tasks",
  "checkpoints",
  "updates",
  "events",
  "debug",
  "custom",
]);

const warnedModes = new Set<string>();

function warnDroppedMode(mode: string) {
  if (warnedModes.has(mode)) return;
  warnedModes.add(mode);
  console.warn(
    `[langgraph] Dropping unsupported streamMode "${mode}" before request.`
  );
}

function sanitizeStreamModeValue(
  streamMode: string | string[] | undefined
): string | string[] | undefined {
  if (streamMode == null) return undefined;

  if (Array.isArray(streamMode)) {
    const sanitized = streamMode.filter((mode) => {
      const supported = SUPPORTED_RUN_STREAM_MODES.has(mode);
      if (!supported) warnDroppedMode(mode);
      return supported;
    });

    return sanitized.length > 0 ? sanitized : undefined;
  }

  if (SUPPORTED_RUN_STREAM_MODES.has(streamMode)) {
    return streamMode;
  }

  warnDroppedMode(streamMode);
  return undefined;
}

export function sanitizeRunStreamOptions<T>(options: T): T {
  if (
    options == null ||
    typeof options !== "object" ||
    !("streamMode" in options) ||
    options.streamMode == null
  ) {
    return options;
  }

  const typedOptions = options as { streamMode?: string | string[] };
  const streamMode = sanitizeStreamModeValue(typedOptions.streamMode);
  if (streamMode === typedOptions.streamMode) {
    return options;
  }

  if (streamMode == null) {
    const { streamMode: _streamMode, ...rest } = typedOptions;
    return rest as T;
  }

  return {
    ...typedOptions,
    streamMode,
  } as T;
}
