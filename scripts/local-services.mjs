export function localServiceOrigins(desktop) {
  const origins = new Set();
  for (const entries of Object.values(desktop.slots ?? {})) {
    for (const entry of entries) {
      if (entry.mcpApp || !(entry.html || entry.url)) continue;
      for (const value of [entry.url, ...(entry.network?.allowedOrigins ?? [])]) {
        if (!value) continue;
        const url = URL.parse(value);
        if (!url || !["http:", "https:"].includes(url.protocol)) continue;
        const host = url.hostname.replace(/\.$/, "");
        if (host === "localhost" || host.endsWith(".localhost") || host === "[::1]" || /^127(?:\.\d+){3}$/.test(host)) {
          origins.add(url.origin);
        }
      }
    }
  }
  return [...origins].sort();
}

export function warnLocalServices(desktop, id) {
  const origins = localServiceOrigins(desktop);
  if (origins.length) console.warn(`警告：${id} 依赖本机服务（${origins.join("、")}）。安装后将访问使用者自己的电脑。发布前请确认是否需要换成生产地址。`);
}

export function requireLocalServiceConfirmation(manifest, desktop, confirmation) {
  const origins = localServiceOrigins(desktop);
  if (!origins.length) return;
  const expected = { version: manifest.version, origins };
  if (confirmation?.version !== manifest.version || !Array.isArray(confirmation.origins) ||
      JSON.stringify([...confirmation.origins].sort()) !== JSON.stringify(origins)) {
    throw Error(`${manifest.id} 依赖使用者电脑上的服务。请改用生产地址，或在市场收录清单的对应条目明确确认 "confirmLocalServices": ${JSON.stringify(expected)}`);
  }
}
