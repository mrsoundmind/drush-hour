"use client";
// Admin, Claude: change a draft's picture (keep it, use the drawn card, or upload one). Used by the held-draft review.
import { ImagePlus } from "lucide-react";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { setPicture } from "@/app/admin/actions";
import { toastFrom, useToast } from "@/components/admin/toast";
import { buttonOutline, buttonSolid } from "@/components/ui";

// The draft whose picture is being changed.
type PictureRow = {
  id: number;
  title: string;
  imageUrl: string | null;
  card: { topic: string; src: string };
};

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Choice = "current" | "card" | "upload";

export function PicturePanel({
  id,
  row,
  onDone,
}: {
  id: string;
  row: PictureRow;
  onDone: () => void;
}) {
  const { show } = useToast();
  const [choice, setChoice] = useState<Choice>("current");
  const [upload, setUpload] = useState<{ url: string; preview: string } | null>(
    null,
  );
  const [alt, setAlt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{
    text: string;
    field?: "file" | "alt";
  } | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const altRef = useRef<HTMLTextAreaElement>(null);
  const errId = `${id}-err`;

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.type && !IMAGE_TYPES.includes(file.type))
      return setError({
        text: "Choose a JPEG, PNG or WebP picture.",
        field: "file",
      });
    if (file.size > 5 * 1024 * 1024)
      return setError({
        text: "The picture is over 5 MB. Choose a smaller one.",
        field: "file",
      });
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/admin/write/image", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        url?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.url)
        setError({
          text: data?.error ?? "The picture could not be added. Try again.",
          field: "file",
        });
      else {
        setUpload({ url: data.url, preview: URL.createObjectURL(file) });
        setChoice("upload");
      }
    } catch {
      setError({
        text: "The picture could not be added. Check your connection and try again.",
        field: "file",
      });
    } finally {
      setBusy(false);
    }
  }

  function use() {
    setError(null);
    if (choice === "upload") {
      if (!upload)
        return setError({ text: "Choose a picture first.", field: "file" });
      if (!alt.trim()) {
        setError({
          text: "Describe the picture. It is read out to people who can't see it.",
          field: "alt",
        });
        altRef.current?.focus();
        return;
      }
    }
    start(async () => {
      const r = await setPicture(row.id, {
        choice,
        imageUrl: upload?.url,
        imageAlt: alt,
      });
      if (!r.ok) return setError({ text: r.error });
      show(toastFrom(r));
      onDone();
    });
  }

  const tile = (c: Choice) =>
    `flex flex-col gap-2 rounded-[14px] border-2 p-2.5 text-left ${choice === c ? "border-accent bg-accent-soft" : "border-line bg-white hover:border-line-strong"}`;

  return (
    <fieldset
      id={id}
      className="mt-4 rounded-[16px] border border-line bg-wash p-4 sm:ml-[176px]"
    >
      <legend className="sr-only">Change the picture for {row.title}</legend>
      <p className="text-[15px] font-bold">Change picture</p>
      <div className="mt-3 grid [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
        <label className={tile("current")}>
          <span className="flex items-center gap-2 text-sm font-bold">
            <input
              type="radio"
              name={`${id}-c`}
              checked={choice === "current"}
              onChange={() => setChoice("current")}
              className="accent-[#4F46E5]"
            />
            Current picture
          </span>
          {row.imageUrl ? (
            <Image
              src={row.imageUrl}
              alt=""
              width={240}
              height={126}
              unoptimized
              className="aspect-[1200/628] w-full rounded-lg border border-line object-cover"
            />
          ) : (
            <span className="flex aspect-[1200/628] w-full items-center justify-center rounded-lg border border-dashed border-line-strong text-xs text-muted">
              None yet
            </span>
          )}
        </label>
        <label className={tile("card")}>
          <span className="flex items-center gap-2 text-sm font-bold">
            <input
              type="radio"
              name={`${id}-c`}
              checked={choice === "card"}
              onChange={() => setChoice("card")}
              className="accent-[#4F46E5]"
            />
            Plain topic card
          </span>
          <Image
            src={row.card.src}
            alt=""
            width={240}
            height={126}
            unoptimized
            className="aspect-[1200/628] w-full rounded-lg border border-line object-cover"
          />
          <span className="text-xs text-muted">{row.card.topic}</span>
        </label>
        <div className={tile("upload")}>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input
              type="radio"
              name={`${id}-c`}
              checked={choice === "upload"}
              onChange={() => setChoice("upload")}
              className="accent-[#4F46E5]"
            />
            Your own picture
          </label>
          {upload ? (
            // A preview of the file just chosen, from this browser; the saved copy is on the server.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={upload.preview}
              alt=""
              className="aspect-[1200/628] w-full rounded-lg border border-line object-cover"
            />
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            aria-describedby={error?.field === "file" ? errId : undefined}
            className={`${buttonOutline} min-h-10`}
          >
            <ImagePlus aria-hidden className="h-4 w-4" />
            {busy
              ? "Adding the picture…"
              : upload
                ? "Choose another"
                : "Choose a picture"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <span className="text-xs text-muted">
            PNG, JPEG or WebP. 1200 × 628 works best.
          </span>
          <label htmlFor={`${id}-alt`} className="text-sm font-bold">
            Describe the picture
          </label>
          <textarea
            ref={altRef}
            id={`${id}-alt`}
            rows={2}
            maxLength={300}
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            onFocus={() => setChoice("upload")}
            aria-invalid={error?.field === "alt" || undefined}
            aria-describedby={error?.field === "alt" ? errId : undefined}
            className="rounded-xl border border-line-strong bg-white px-3 py-2 text-[15px]"
          />
        </div>
      </div>
      <p
        id={errId}
        role="alert"
        className="mt-2 text-sm font-semibold text-red-700 empty:mt-0"
      >
        {error?.text ?? ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || busy}
          onClick={use}
          className={`${buttonSolid} min-h-10`}
        >
          {pending ? "Saving…" : "Use this picture"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className={`${buttonOutline} min-h-10`}
        >
          Cancel
        </button>
      </div>
    </fieldset>
  );
}
