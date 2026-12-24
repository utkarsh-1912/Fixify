/** One JSON line per server error. Pass only fixed facts in `details`, never request content or keys. */
export function logError(route, error, details = {}) {
  console.error(
    JSON.stringify({
      level: 'error',
      time: new Date().toISOString(),
      route,
      error: error?.name || 'Error',
      message: String(error?.message ?? error).slice(0, 300),
      at: error?.stack?.split('\n')[1]?.trim(),
      ...details,
    })
  );
}
