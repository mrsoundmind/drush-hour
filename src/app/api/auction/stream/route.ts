// Server-Sent Events: the open auction, live, for everyone. Public data only (amounts and times), so no sign-in.
// The first event is the current state; after that one event per change. A comment line every 25 seconds keeps
// proxies from closing a quiet connection. The browser reconnects by itself if the connection drops.
import { io } from "next/cache";
import { subscribe } from "@/lib/auction-feed";
import { readPublicAuction, type PublicAuction } from "@/lib/sponsor";

const HEARTBEAT_MS = 25_000;

export async function GET(request: Request) {
  await io();
  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      const send = (auction: PublicAuction) => write(`event: auction\ndata: ${JSON.stringify(auction)}\n\n`);

      // Subscribe before the first read, so a bid placed in between is not missed.
      const unsubscribe = await subscribe(send);
      const heartbeat = setInterval(() => write(": keep-alive\n\n"), HEARTBEAT_MS);
      stop = () => {
        if (!open) return;
        open = false;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed by the client.
        }
      };
      request.signal.addEventListener("abort", stop);

      write("retry: 3000\n\n");
      send(await readPublicAuction());
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform stops compression from buffering the stream; X-Accel-Buffering does the same for nginx.
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
