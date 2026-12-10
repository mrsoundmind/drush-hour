"use client";
// "Ask a question": a dialog over Asks. /asks?ask=1 opens it, so a link elsewhere can too.
// Escape and a click on the backdrop close it.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { createAsk, type AskFormState } from "@/app/(site)/asks/actions";
import { submitWithoutReset } from "@/components/submit-without-reset";
import { buttonOutline, buttonSolid } from "@/components/ui";

type Topic = { slug: string; name: string };

export function AskComposer({ topics, signedIn, startOpen }: { topics: readonly Topic[]; signedIn: boolean; startOpen: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [topic, setTopic] = useState(topics[0]?.slug ?? "");
  const [state, action, pending] = useActionState<AskFormState, FormData>(createAsk, {});

  useEffect(() => {
    if (startOpen && signedIn && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [startOpen, signedIn]);

  const close = () => {
    dialog.current?.close();
    opener.current?.focus();
  };

  if (!signedIn)
    return (
      <Link href="/sign-in?next=%2Fasks%3Fask%3D1" className={buttonSolid}>
        <Plus aria-hidden className="h-4 w-4" />
        Ask a question
      </Link>
    );

  const fieldCls = "mt-1.5 w-full rounded-xl border border-line-strong bg-white px-3 py-2.5 text-[15px] placeholder:text-faint focus:border-accent";
  return (
    <>
      <button ref={opener} type="button" className={buttonSolid} onClick={() => dialog.current?.showModal()}>
        <Plus aria-hidden className="h-4 w-4" />
        Ask a question
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="h-post"
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="m-auto w-[min(600px,calc(100vw-32px))] rounded-2xl border border-line-strong bg-white p-0 text-ink backdrop:bg-ink/40"
      >
        <form action={action} onSubmit={submitWithoutReset(action)} className="px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            <h2 id="h-post" className="text-xl font-extrabold">
              Ask a question
            </h2>
            <button type="button" aria-label="Close" onClick={close} className="grid h-9 w-9 place-items-center rounded-full text-muted hover:bg-wash hover:text-ink">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4">
            <label htmlFor="post-title" className="text-sm font-bold">
              Title
            </label>
            <input
              id="post-title"
              name="title"
              type="text"
              autoFocus
              maxLength={200}
              placeholder="For example: How do I add a field to every content type?"
              aria-invalid={state.field === "title" ? true : undefined}
              aria-describedby={state.field === "title" ? "post-error" : undefined}
              className={fieldCls}
            />
          </div>
          <div className="mt-4">
            <label htmlFor="post-body" className="text-sm font-bold">
              Details <span className="font-medium text-muted">(optional)</span>
            </label>
            <textarea id="post-body" name="body" rows={5} maxLength={5000} placeholder="What you tried, what happened, and your Drupal version." className={fieldCls} />
          </div>
          <div role="group" aria-labelledby="l-topic" className="mt-4">
            <span id="l-topic" className="text-sm font-bold">
              Topic
            </span>
            <input type="hidden" name="topic" value={topic} />
            <div className="mt-1.5 flex flex-wrap gap-2">
              {topics.map((t) => (
                <button
                  key={t.slug}
                  type="button"
                  aria-pressed={topic === t.slug}
                  onClick={() => setTopic(t.slug)}
                  className={`rounded-full border px-3.5 py-1.5 text-[13.5px] font-bold ${
                    topic === t.slug ? "border-accent bg-accent-soft text-accent-deep" : "border-line-strong bg-white text-ink hover:bg-wash"
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <p id="post-error" role="alert" className="mt-3 text-sm font-semibold text-warn empty:hidden">
            {state.error}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <Link href="/search" className="text-sm font-bold text-accent hover:underline">
              Search first: it may already be answered
            </Link>
            <div className="flex gap-2">
              <button type="button" onClick={close} className={buttonOutline}>
                Cancel
              </button>
              <button type="submit" disabled={pending} className={buttonSolid}>
                {pending ? "Posting…" : "Post"}
              </button>
            </div>
          </div>
        </form>
      </dialog>
    </>
  );
}
