// Sign-in (AC-01): an emailed link or GitHub. drupal.org linking waits on the Drupal Association.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins";
import { db, schema } from "@/db";
import { mailProvider, sendMail } from "@/lib/mail-transport";

export const githubEnabled = Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);

async function deliverSignInLink(email: string, url: string) {
  const domain = process.env.EMAIL_FROM_DOMAIN ?? "[domain]";
  await sendMail({
    to: email,
    from: `Drush Hour <sign-in@${domain}>`,
    subject: "Your Drush Hour sign-in link",
    text: `Sign in to Drush Hour with this link. It works once and for 5 minutes:\n\n${url}\n\nIf you did not ask for it, you can ignore this email.`,
    devUrl: url,
  });
  if (mailProvider() === "dev") console.log(`\n[dev mail] Sign-in link for ${email}:\n${url}\n`);
}

// In development the app is also opened at 127.0.0.1, which the browser
// treats as another site. Better Auth trusted only localhost, so signing in and out there was refused as "Invalid
// origin" (bug found 5 Dec 2026, fixed 8 Dec). Trust the 127.0.0.1 twin of BETTER_AUTH_URL, in development only.
// Sign-in links still point at BETTER_AUTH_URL, so signing in finishes at localhost.
const devTwin =
  process.env.NODE_ENV !== "production" && process.env.BETTER_AUTH_URL?.startsWith("http://localhost:")
    ? [process.env.BETTER_AUTH_URL.replace("http://localhost:", "http://127.0.0.1:")]
    : [];

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  trustedOrigins: devTwin,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  user: {
    additionalFields: {
      // Set by staff, never by the member.
      role: { type: "string", defaultValue: "member", input: false },
    },
  },
  socialProviders: githubEnabled
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID!,
          clientSecret: process.env.GITHUB_CLIENT_SECRET!,
        },
      }
    : {},
  plugins: [
    magicLink({
      expiresIn: 60 * 15,
      sendMagicLink: async ({ email, url }) => {
        await deliverSignInLink(email, url);
      },
    }),
    nextCookies(),
  ],
});
