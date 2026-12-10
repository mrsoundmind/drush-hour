// The live auction feed. One Postgres LISTEN per server process; every open bid panel connected to this process
// gets the new public state as soon as a bid is placed or an editor reviews one.
// Fan-out happens here, so a bid costs one read however many people are watching.
import "server-only";
import { pg } from "@/db";
import { AUCTION_CHANNEL, readPublicAuction, type PublicAuction } from "./sponsor";

type Listener = (auction: PublicAuction) => void;
type Feed = { listeners: Set<Listener>; listening?: Promise<unknown>; read: typeof readPublicAuction };

// Kept on globalThis so a hot reload in development does not open a second LISTEN.
const g = globalThis as unknown as { auctionFeed?: Feed };
const feed: Feed = (g.auctionFeed ??= { listeners: new Set(), read: readPublicAuction });
// After a hot reload, use the newest code to read the auction.
feed.read = readPublicAuction;

async function broadcast() {
  if (!feed.listeners.size) return;
  try {
    const auction = await feed.read();
    for (const listener of feed.listeners) listener(auction);
  } catch (error) {
    console.error("Live auction feed could not read the auction", error);
  }
}

export async function subscribe(listener: Listener): Promise<() => void> {
  feed.listening ??= pg.listen(AUCTION_CHANNEL, () => void broadcast()).catch((error) => {
    // Let the next visitor try again rather than leaving the feed dead.
    feed.listening = undefined;
    throw error;
  });
  await feed.listening;
  feed.listeners.add(listener);
  return () => {
    feed.listeners.delete(listener);
  };
}
