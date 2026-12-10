"use client";
// Settings, "Edit profile": the headline beside your name and the bio on your profile.
import { useActionState, useState } from "react";
import { saveProfile, type ProfileFormState } from "@/app/(site)/settings/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonSolid } from "@/components/ui";

export function EditProfileForm({ headline, bio, tickRole }: { headline: string; bio: string; tickRole: string | null }) {
  const [state, dispatch, pending] = useActionState<ProfileFormState, FormData>(saveProfile, {});
  const [h, setH] = useState(headline);
  const [b, setB] = useState(bio);
  return (
    <form action={dispatch} onSubmit={submitWithoutReset(dispatch)} className="mt-3 space-y-4" noValidate>
      <div>
        <label htmlFor="profile-headline" className="block text-[15px] font-bold">
          Headline
        </label>
        <p id="profile-headline-hint" className="text-sm text-muted">
          {tickRole
            ? `An editor checked your role, so "${tickRole}" shows beside your name instead of your headline.`
            : "Shown beside your name, for example “Site builder” or “Front-end developer”."}{" "}
          Up to 80 characters.
        </p>
        <input
          id="profile-headline"
          name="headline"
          value={h}
          onChange={(e) => setH(e.target.value)}
          maxLength={80}
          aria-describedby="profile-headline-hint profile-error"
          aria-invalid={state.field === "headline" || undefined}
          className="mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]"
        />
      </div>
      <div>
        <label htmlFor="profile-bio" className="block text-[15px] font-bold">
          Bio
        </label>
        <p id="profile-bio-hint" className="text-sm text-muted">
          What you work on, in a sentence or two. Up to 600 characters. {600 - b.length} left.
        </p>
        <textarea
          id="profile-bio"
          name="bio"
          rows={4}
          value={b}
          onChange={(e) => setB(e.target.value)}
          maxLength={600}
          aria-describedby="profile-bio-hint profile-error"
          aria-invalid={state.field === "bio" || undefined}
          className="mt-1 w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-[15px]"
        />
      </div>
      <p id="profile-error" role="alert" className="text-sm font-semibold text-warn empty:hidden">
        {state.error}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonSolid}>
          {pending ? "Saving…" : "Save profile"}
        </button>
        <span role="status" className="text-sm font-semibold text-accent-deep empty:hidden">
          {!pending && !state.error ? state.saved : ""}
        </span>
      </div>
    </form>
  );
}
