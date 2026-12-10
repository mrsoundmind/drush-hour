// What the tour points at, and the demos it plays inside the bid panel and the menu badge.
// The menu, the bid panel and the name card live in files this area does not own (nav.tsx, live-bid.tsx,
// shell.tsx), so they are found by attributes those files already have. A data-tour attribute wins when present.
// The demos add their own nodes beside the panel's and remove them again: they never change the panel's own
// state, never send a bid, and never touch the real auction or its live stream.

const q = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

export function bidPanel() {
  return q('[data-tour="bid"]') ?? q('section[aria-labelledby="bid-panel-title"]');
}

export function menuLink(href: "/asks" | "/notifications", key: "asks" | "notifications") {
  return q(`[data-tour="${key}"]`) ?? q(`nav[aria-label="Main"] a[href="${href}"]`);
}

export function gearButton() {
  return q<HTMLButtonElement>('[data-tour="gear"]') ?? q<HTMLButtonElement>('button[aria-label="Settings and sign out"]');
}

export function nameCard() {
  return q('[data-tour="name-card"]') ?? gearButton()?.parentElement ?? null;
}

// Opens or closes the gear menu through its own button, so the menu keeps its own state.
export function setGearMenu(open: boolean) {
  const gear = gearButton();
  if (!gear) return;
  const isOpen = gear.getAttribute("aria-expanded") === "true";
  if (isOpen !== open) gear.click();
}

export function tourTargets(step: number): HTMLElement[] {
  const found = (() => {
    switch (step) {
      case 1:
        return [q('[data-tour="tabs"]')];
      case 2:
        return [q('[data-tour="search"]')];
      case 3:
        return [bidPanel()];
      case 4:
        return [menuLink("/asks", "asks")];
      case 5:
        return [menuLink("/notifications", "notifications")];
      case 6:
        return [nameCard(), q("#account-menu")];
      default:
        return [];
    }
  })();
  return found.filter((el): el is HTMLElement => el !== null);
}

export function bidDialogOpen() {
  return document.querySelector("dialog[open]") !== null;
}

// ---------------------------------------------------------------------------
// Step 3: demo bids in the panel. "$16, just now, demo", then the member's "$17, Yours, just now, demo".
// ---------------------------------------------------------------------------

export type BidDemo = { incoming: number; mine: number; showIncoming(): void; placeMine(): void; cleanup(): void };

const dollars = (text: string | null | undefined) => {
  const m = text?.match(/\$(\d+)/);
  return m ? Number(m[1]) : null;
};

// Nodes the demo adds carry data-tour-demo, and nodes it hides carry data-tour-hidden, so the demo can be undone
// in full even if the panel re-renders while it runs.
const MINE = "[data-tour-demo]";

// The panel's high bid and its count, read from what it shows. With no bids, the demo starts from nothing.
export function readAuction(panel: HTMLElement | null) {
  const highBox = panel?.querySelector<HTMLElement>(":scope > div:nth-of-type(2)") ?? null;
  const highP = highBox?.querySelector<HTMLElement>(`:scope > p:not(${MINE})`) ?? null;
  let next = highBox?.nextElementSibling ?? null;
  while (next?.matches(MINE)) next = next.nextElementSibling;
  const countP = next instanceof HTMLElement && next.tagName === "P" ? next : null;
  const none = !countP || /no bids/i.test(countP.textContent ?? "");
  const high = none ? 0 : (dollars(highP?.textContent) ?? 0);
  const count = none ? 0 : Number(countP?.textContent?.match(/of (\d+)/)?.[1] ?? 0);
  return { highP, countP, high, count };
}

export function startBidDemo(panel: HTMLElement | null, reduced: boolean): BidDemo {
  const { high, count } = readAuction(panel);
  const incoming = high + 2;
  const mine = high + 3;
  let rows = 0;
  let top = 0;

  const hide = (el: HTMLElement) => {
    if (el.hasAttribute("data-tour-hidden")) return;
    el.setAttribute("data-tour-hidden", el.style.display);
    el.style.display = "none";
  };
  const mark = <T extends Element>(el: T) => {
    el.setAttribute("data-tour-demo", "");
    return el;
  };
  // Shows the demo's high bid and count in place of the panel's own, finding them afresh each time.
  const showTotals = () => {
    const { highP, countP } = readAuction(panel);
    for (const [el, text] of [
      [highP, `$${top}`],
      [countP, `Highest of ${count + rows} ${count + rows === 1 ? "bid" : "bids"}`],
    ] as const) {
      if (!el) continue;
      const sib = el.nextElementSibling;
      let clone = sib instanceof HTMLElement && sib.matches(MINE) ? sib : null;
      if (!clone) {
        clone = mark(el.cloneNode(false) as HTMLElement);
        el.after(clone);
      }
      clone.style.display = "";
      clone.textContent = text;
      hide(el);
    }
  };

  const list = () => {
    if (!panel) return null;
    let ol = panel.querySelector<HTMLElement>('ol[aria-label="Highest bids"]');
    if (!ol) {
      ol = mark(document.createElement("ol"));
      ol.setAttribute("aria-label", "Demo bids");
      ol.className = "mt-2.5 space-y-1 border-t border-line pt-2.5 text-[13px]";
      const button = panel.querySelector(":scope > button");
      if (button) button.before(ol);
      else panel.append(ol);
    }
    return ol;
  };

  const addRow = (amount: number, when: string) => {
    const ol = list();
    if (!ol) return;
    const li = mark(document.createElement("li"));
    li.className = "flex items-baseline justify-between gap-2";
    Object.assign(li.style, { margin: "0 -6px", padding: "2px 6px", borderRadius: "8px", background: "#EEF2FF" });
    const a = document.createElement("span");
    a.className = "font-bold tabular-nums";
    a.textContent = `$${amount}`;
    const w = document.createElement("span");
    w.className = "truncate text-muted";
    w.textContent = when;
    li.append(a, w);
    ol.prepend(li);
    rows += 1;
    top = amount;
    if (!reduced) li.animate([{ background: "#C7D2FE" }, { background: "#EEF2FF" }], { duration: 900, easing: "ease-out" });
    // The panel shows three rows: the demo rows push the lowest real ones out of sight.
    [...ol.children]
      .filter((el) => !el.matches(MINE))
      .forEach((el, i) => {
        if (i >= 3 - rows) hide(el as HTMLElement);
      });
    // Its high bid and count include the demo rows.
    showTotals();
  };

  return {
    incoming,
    mine,
    showIncoming: () => addRow(incoming, "just now, demo"),
    placeMine: () => {
      addRow(mine, "Yours, just now, demo");
      if (!panel) return;
      const note = mark(document.createElement("p"));
      note.className = "mt-2 text-[13px] font-semibold text-accent-deep";
      note.textContent = "Your demo bid leads. Nothing was sent.";
      const button = panel.querySelector(":scope > button");
      if (button) button.after(note);
      else panel.append(note);
    },
    cleanup: () => {
      document.querySelectorAll(MINE).forEach((el) => el.remove());
      document.querySelectorAll<HTMLElement>("[data-tour-hidden]").forEach((el) => {
        el.style.display = el.getAttribute("data-tour-hidden") ?? "";
        el.removeAttribute("data-tour-hidden");
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Step 5: the Notifications badge goes up by one, with a pop. Leaving the step puts the real count back.
// ---------------------------------------------------------------------------

export function startBadgeDemo(link: HTMLElement | null, reduced: boolean): () => void {
  if (!link) return () => {};
  const real = [...link.children].find((el): el is HTMLElement => el instanceof HTMLElement && el.tagName === "SPAN" && el.classList.contains("bg-accent"));
  const count = Number(real?.firstChild?.textContent?.trim() ?? 0) || 0;
  const demo = document.createElement("span");
  demo.className = "rounded-full bg-accent px-1.5 text-xs font-bold text-white";
  demo.setAttribute("aria-hidden", "true");
  demo.textContent = String(count + 1);
  if (real) {
    real.after(demo);
    real.style.display = "none";
  } else {
    link.append(demo);
  }
  if (!reduced) demo.animate([{ transform: "scale(1)" }, { transform: "scale(1.3)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(0.3, 1.5, 0.5, 1)" });
  return () => {
    demo.remove();
    if (real) real.style.display = "";
  };
}
