"use client";
// "Add a photo of a slide. For people at the session. Slides only, no photos of people."
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { ImagePlus } from "lucide-react";
import { removeSlidePhoto, reportSlidePhoto } from "@/app/(site)/live/[event]/actions";
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "./constants";

export function AddSlidePhoto({ eventSlug, sessionId, signedIn, signInHref }: { eventSlug: string; sessionId: number; signedIn: boolean; signInHref: string }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const fileId = useId();
  const altId = useId();
  const helpId = useId();
  const action = `/live/${encodeURIComponent(eventSlug)}/photos`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {signedIn ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => {
              setOpen((v) => !v);
              setStatus({});
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-3.5 text-[13.5px] font-semibold text-body hover:bg-wash"
          >
            <ImagePlus aria-hidden className="h-4 w-4" />
            Add a photo of a slide
          </button>
        ) : (
          <Link href={signInHref} className="text-[13.5px] font-bold text-accent hover:underline">
            Sign in to add a photo of a slide
          </Link>
        )}
        <span className="text-[13px] text-muted">For people at the session. Slides only, no photos of people.</span>
      </div>
      <p aria-live="polite" className="text-sm">
        {status.ok && !open ? <span className="mt-1.5 block text-body">{status.ok}</span> : null}
      </p>
      {open ? (
        <form
          ref={form}
          action={action}
          method="post"
          encType="multipart/form-data"
          className="mt-2.5 space-y-2.5 rounded-xl border border-line-strong px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const file = data.get("photo");
            if (!(file instanceof File) || file.size === 0) return setStatus({ error: "Choose a photo of the slide." });
            if (file.size > PHOTO_MAX_BYTES) return setStatus({ error: "The photo is over 5 MB. Choose a smaller one." });
            setStatus({});
            start(async () => {
              try {
                const res = await fetch(action, { method: "POST", body: data, headers: { accept: "application/json" } });
                const body = (await res.json()) as { ok?: string; error?: string };
                if (!res.ok || body.error) return setStatus({ error: body.error ?? "The photo did not arrive. Try again." });
                setStatus({ ok: body.ok });
                setOpen(false);
                router.refresh();
              } catch {
                setStatus({ error: "The photo did not arrive. Try again." });
              }
            });
          }}
        >
          <input type="hidden" name="sessionId" value={sessionId} />
          <div>
            <label htmlFor={fileId} className="block text-sm font-bold">
              Photo of the slide
            </label>
            <input id={fileId} name="photo" type="file" accept={PHOTO_TYPES} required aria-describedby={helpId} className="mt-1 block w-full text-sm" />
            <p id={helpId} className="mt-0.5 text-[13px] text-muted">
              JPEG, PNG or WebP, up to 5 MB.
            </p>
          </div>
          <div>
            <label htmlFor={altId} className="block text-sm font-bold">
              What the slide says
            </label>
            <input
              id={altId}
              name="alt"
              type="text"
              required
              minLength={3}
              maxLength={300}
              placeholder="For example: WCAG 2.2 criteria Drupal themes miss most"
              className="mt-1 min-h-11 w-full rounded-lg border border-line-strong px-3 text-[15px] placeholder:text-faint"
            />
            <p className="mt-0.5 text-[13px] text-muted">Required. Screen readers read it out.</p>
          </div>
          <p aria-live="polite" className="text-sm font-semibold text-warn">
            {status.error}
          </p>
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className="min-h-10 rounded-full bg-accent px-4 text-sm font-bold text-white hover:bg-accent-deep disabled:opacity-60">
              {pending ? "Adding…" : "Add photo"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-10 rounded-full px-3 text-sm font-bold text-muted hover:bg-wash">
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export type PhotoItem = { id: number; url: string; alt: string; by: string; mine: boolean };

export function SlidePhotoList({ photos, signedIn }: { photos: PhotoItem[]; signedIn: boolean }) {
  const [notice, setNotice] = useState("");
  const [pending, start] = useTransition();
  if (photos.length === 0) return null;
  return (
    <div>
      <ul aria-label="Photos of slides" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p) => (
          <li key={p.id} className="min-w-0">
            <figure>
              <a href={p.url} target="_blank" rel="noopener" className="block overflow-hidden rounded-lg border border-line bg-wash">
                {/* Uploaded files are served as they are; there is nothing for the image optimiser to do. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={p.alt} loading="lazy" className="aspect-[4/3] w-full object-cover" />
              </a>
              <figcaption className="mt-1 text-[12.5px] text-muted">
                Photo by {p.by}
                {signedIn ? (
                  <>
                    {" · "}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        start(async () => {
                          if (p.mine) {
                            const r = await removeSlidePhoto(p.id);
                            setNotice(r.error ?? "Photo removed.");
                          } else {
                            const r = await reportSlidePhoto(p.id);
                            setNotice(r.error ?? r.ok ?? "Reported.");
                          }
                        })
                      }
                      className="font-semibold text-accent-deep hover:underline disabled:opacity-60"
                    >
                      {p.mine ? "Remove" : "Report"}
                      <span className="sr-only"> the photo: {p.alt}</span>
                    </button>
                  </>
                ) : null}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-1 text-sm text-body">
        {notice}
      </p>
    </div>
  );
}
