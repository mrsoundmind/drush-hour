// Three test accounts for trying Drush Hour on this computer (canvas boards S3, approved 9 Dec 2026, and S3a,
// approved 10 Dec 2026): one click signs in through the real email-link flow (the link is read from the dev mailbox
// instead of an inbox). Never in production, and never while email is being sent for real (RESEND_API_KEY), so these
// accounts cannot be opened from anywhere else. They are not sample people: the first two start empty and hold only
// what you do with them; Full demo is made again, already filled in, on every sign-in (lib/demo-fill.ts).
import "server-only";
import { mailProvider } from "@/lib/mail-transport";

// empty: kept between sign-ins. fresh: deleted and made again on every sign-in, so the welcome screens show each
// time. filled: deleted and made again on every sign-in, with follows, replies, notifications and a bid.
export type TestAccountKind = "empty" | "fresh" | "filled";

export type TestAccount = {
  email: string;
  name: string;
  initials: string;
  what: string;
  kind: TestAccountKind;
};

// .test is a reserved domain: no real inbox can ever have these addresses.
export const TEST_ACCOUNTS: TestAccount[] = [
  { email: "test.member@drushhour.test", name: "Test member", initials: "TM", what: "An ordinary member: follow, reply, tag and bid.", kind: "empty" },
  { email: "new.member@drushhour.test", name: "New member (test)", initials: "NM", what: "Starts fresh every time, with the welcome screens.", kind: "fresh" },
  {
    email: "full.demo@drushhour.test",
    name: "Full demo (test)",
    initials: "FD",
    what: "Everything filled in: follows, replies, bids, notifications and the ad spot.",
    kind: "filled",
  },
];

export function demoLoginsEnabled(): boolean {
  return process.env.NODE_ENV !== "production" && mailProvider() === "dev";
}
