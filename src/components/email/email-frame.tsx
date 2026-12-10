"use client";
// Shows a built email as a mail app would: its own document in a sandboxed frame. No scripts run inside it.
// Links open in this tab (base target _top), as they would leave a mail app.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export function EmailFrame({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(900);
  const doc = useMemo(() => html.replace(/<head>/i, '<head><base target="_top">'), [html]);

  const measure = useCallback(() => {
    const d = ref.current?.contentDocument;
    if (d?.documentElement) setHeight(Math.max(200, d.documentElement.scrollHeight));
  }, []);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    // The frame may finish loading before React attaches onLoad.
    if (frame.contentDocument?.readyState === "complete") measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [measure, doc]);

  return (
    <iframe
      ref={ref}
      title={title}
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups allow-top-navigation-by-user-activation"
      onLoad={measure}
      style={{ height }}
      className="block w-full rounded-2xl border border-line bg-[#F3F4F6]"
    />
  );
}
