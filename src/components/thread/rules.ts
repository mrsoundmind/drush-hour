// Shared by the thread (Report this reply), the Desk (Remove under rule N) and /community-rules. No server code here.

// The community rules a removal cites. Rule 2 is the boards' wording; the rest are drafts, to be confirmed by the owner.
// `text` is the short form quoted in removal notices ("Rule 2: Be hard on ideas and easy on people.").
export const RULES: { n: number; text: string; more: string }[] = [
  {
    n: 1,
    text: "Stay on topic: Drupal and the work around it.",
    more: "Drupal, its projects and people, and what surrounds them: hosting, accessibility, the web platform, running an agency or a project. Take other subjects elsewhere.",
  },
  {
    n: 2,
    text: "Be hard on ideas and easy on people.",
    more: "Argue with what someone said, not with who they are. No personal attacks, insults, slurs or harassment, and no piling on.",
  },
  {
    n: 3,
    text: "Back up what you claim.",
    more: "Link a source for facts, figures and quotes: an issue, a commit, a release note, a talk. Say so when something is your opinion or your own experience.",
  },
  {
    n: 4,
    text: "Say who you work for when it matters.",
    more: "If your employer, a client or a project you are paid for has a stake in the subject, say so in your reply.",
  },
  {
    n: 5,
    text: "No spam or self-promotion.",
    more: "No selling, affiliate links or repeated links to your own work. Paid promotion belongs in the sponsored slot, which is marked as such.",
  },
  {
    n: 6,
    text: "Keep private information private.",
    more: "Do not post anyone's home address, private contact details, private messages or other personal information, and do not try to find out who someone is.",
  },
];

// What a member can report a reply for. The phrase is stored, so the Desk can say "reported a reply as a personal attack".
export const REPORT_REASONS = [
  { value: "attack", label: "A personal attack", phrase: "a personal attack" },
  { value: "spam", label: "Spam or advertising", phrase: "spam or advertising" },
  { value: "misleading", label: "False or misleading", phrase: "false or misleading" },
  { value: "private", label: "Private information", phrase: "private information" },
  { value: "illegal", label: "Illegal content", phrase: "illegal content" },
  { value: "other", label: "Something else", phrase: "something else" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["value"];
