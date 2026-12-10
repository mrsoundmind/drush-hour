"use client";
// Upload (Admin board): a file or a link becomes a draft. Claude can write the headline and summary.
import { ArrowLeft, Bot, Check, FileUp, Link2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { buttonSolid } from "@/components/ui";

const ACCEPT = ".docx,.md,.markdown,.txt,.html,.htm,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain,text/html";
const MAX = 2 * 1024 * 1024;

export function UploadForm() {
  const router = useRouter();
  const ids = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [claude, setClaude] = useState(true);
  const [error, setError] = useState<{ text: string; link?: string; field?: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [over, setOver] = useState(false);

  function chose(files: FileList | null) {
    const f = files?.[0];
    setError(null);
    setFileName(f ? f.name : "");
    if (f && f.size > MAX) setError({ text: "The file is over 2 MB. Choose a smaller one.", field: "file" });
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    const hasFile = file instanceof File && file.size > 0;
    const link = String(data.get("link") ?? "").trim();
    if (!hasFile && !link) return setError({ text: "Choose a file or paste a link." });
    if (hasFile && file.size > MAX) return setError({ text: "The file is over 2 MB. Choose a smaller one.", field: "file" });
    if (!hasFile) data.delete("file");
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/admin/upload/send", { method: "POST", body: data });
      const out = (await res.json().catch(() => null)) as { ok?: boolean; href?: string; error?: string; link?: string; field?: string } | null;
      if (res.ok && out?.ok && out.href) {
        router.push(out.href);
        return;
      }
      setError({ text: out?.error ?? "The upload did not work. Try again.", link: out?.link, field: out?.field });
    } catch {
      setError({ text: "The upload did not reach Admin. Check your connection and try again." });
    }
    setPending(false);
  }

  const steps = [
    { icon: <FileUp className="h-[18px] w-[18px]" />, text: "1. You add a file or a link", tone: "bg-accent-soft text-accent-deep" },
    { icon: <Bot className="h-[18px] w-[18px]" />, text: "2. Claude writes the headline and summary", tone: "bg-accent-soft text-accent-deep" },
    { icon: <Check className="h-[18px] w-[18px]" />, text: "3. You check it and publish", tone: "bg-green-100 text-green-800" },
  ];

  return (
    <form onSubmit={submit} noValidate aria-labelledby={`${ids}-h`} aria-busy={pending} className="flex flex-col overflow-hidden rounded-[20px] border border-line bg-white">
      <div className="flex items-center gap-2 border-b border-line py-2.5 pr-5 pl-2">
        <Link href="/admin" className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-body hover:bg-wash">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          All articles
        </Link>
        <h2 id={`${ids}-h`} className="ml-1 text-[19px] leading-tight font-extrabold tracking-tight">
          Upload
        </h2>
      </div>

      <div className="flex flex-col gap-5 px-6 pt-[22px] pb-2.5">
        <ol aria-label="How it works" className="m-0 flex list-none flex-col gap-2 p-0 sm:flex-row">
          {steps.map((s) => (
            <li key={s.text} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl bg-wash p-3">
              <span aria-hidden className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${s.tone}`}>
                {s.icon}
              </span>
              <span className="text-sm leading-snug font-semibold">{s.text}</span>
            </li>
          ))}
        </ol>

        <label
          htmlFor={`${ids}-file`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            if (fileRef.current && e.dataTransfer.files.length) {
              fileRef.current.files = e.dataTransfer.files;
              chose(e.dataTransfer.files);
            }
          }}
          className={`flex cursor-pointer flex-col items-center gap-2.5 rounded-[20px] border-2 border-dashed px-5 py-8 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${over ? "border-accent bg-accent-soft" : "border-accent-line bg-[#F5F7FF]"}`}
        >
          <span aria-hidden className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-accent text-white">
            <Upload className="h-7 w-7" />
          </span>
          <span className="text-lg font-extrabold tracking-tight">{fileName ? fileName : "Drop a file here, or choose one"}</span>
          <span className="text-[13px] leading-snug text-muted">Word (.docx), Markdown, plain text or HTML, at most 2 MB</span>
          <input
            ref={fileRef}
            id={`${ids}-file`}
            name="file"
            type="file"
            accept={ACCEPT}
            onChange={(e) => chose(e.target.files)}
            aria-invalid={error?.field === "file" || undefined}
            aria-describedby={error ? `${ids}-err` : undefined}
            className="text-sm"
          />
        </label>

        <div aria-hidden className="flex items-center gap-3 text-[13.5px] font-semibold text-muted">
          <span className="h-px flex-1 bg-line" />
          or
          <span className="h-px flex-1 bg-line" />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-link`} className="text-[12.5px] font-bold tracking-[0.05em] text-muted uppercase">
            Paste a link
          </label>
          <div className="relative flex items-center">
            <Link2 aria-hidden className="pointer-events-none absolute left-3 h-[18px] w-[18px] text-faint" />
            <input
              id={`${ids}-link`}
              name="link"
              type="url"
              inputMode="url"
              maxLength={2000}
              placeholder="https://"
              aria-invalid={error?.field === "link" || undefined}
              aria-describedby={`${ids}-linkhint${error ? ` ${ids}-err` : ""}`}
              className="min-h-11 w-full rounded-xl border border-line-strong bg-white pr-3 pl-[38px] text-[15px] outline-none focus:border-accent aria-[invalid=true]:border-red-600"
            />
          </div>
          <span id={`${ids}-linkhint`} className="text-[13px] leading-snug text-muted">
            We post our own summary with a link to the original, never a copy.
          </span>
        </div>

        <div className="flex items-center gap-3.5 rounded-2xl border border-line bg-wash px-4 py-3.5">
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-deep">
            <Bot className="h-5 w-5" />
          </span>
          <label htmlFor={`${ids}-claude`} className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5">
            <span className="text-[15px] font-bold">Claude writes the headline and summary</span>
            <span className="text-[13px] leading-snug text-muted">It stays a draft until you publish it.</span>
          </label>
          <span className="relative inline-flex shrink-0">
            <input
              id={`${ids}-claude`}
              name="claude"
              type="checkbox"
              role="switch"
              checked={claude}
              onChange={(e) => setClaude(e.target.checked)}
              className="peer absolute inset-0 z-10 m-0 h-8 w-[52px] cursor-pointer opacity-0"
            />
            <span aria-hidden className="flex h-8 w-[52px] items-center rounded-full bg-line-strong p-[3px] peer-checked:justify-end peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
              <span className="h-[26px] w-[26px] rounded-full border border-line-strong bg-white" />
            </span>
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-wash px-6 py-3.5">
        <p id={`${ids}-err`} role="alert" className="mb-1.5 basis-full text-sm font-semibold text-red-700 empty:mb-0 empty:basis-0">
          {error ? (
            <>
              {error.text}{" "}
              {error.link ? (
                <Link href={error.link} className="underline">
                  {error.link === "/admin/claude" ? "Open the Claude tab" : "Sign in"}
                </Link>
              ) : null}
            </>
          ) : null}
        </p>
        <button type="submit" disabled={pending} className={`${buttonSolid} min-h-11 px-[18px]`}>
          {pending ? "Uploading…" : "Upload as a draft"}
        </button>
        <Link href="/admin" className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-body hover:bg-white">
          Cancel
        </Link>
        <span role="status" className="ml-auto text-sm text-muted">
          {pending ? (claude ? "Claude is writing the headline and summary…" : "Uploading…") : ""}
        </span>
      </div>
    </form>
  );
}
