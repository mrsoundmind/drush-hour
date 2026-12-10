// "Use a test account" below the Admin sign-in (canvas board 0a; development only): one button for the Test editor.
import { adminTestSignIn } from "@/app/admin/auth-actions";
import { TEST_EDITOR } from "@/lib/admin/test-editor";

export function TestEditorLogin({ next }: { next: string }) {
  return (
    <section aria-labelledby="test-h" className="mx-auto mt-6 max-w-[460px] rounded-[20px] border border-dashed border-[#A5B4FC] bg-white px-[22px] py-5">
      <h2 id="test-h" className="text-[17px] font-extrabold">
        Use a test account
      </h2>
      <p className="mt-1.5 text-sm leading-normal text-muted">On this computer only, and never on the live site. It skips the password and the code.</p>
      <form action={adminTestSignIn} className="mt-4 flex items-center gap-3 rounded-2xl border border-line px-3.5 py-3">
        <input type="hidden" name="next" value={next} />
        <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-[13.5px] font-bold text-white">
          {TEST_EDITOR.initials}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-[15px] font-bold">{TEST_EDITOR.name}</span>
          <span className="text-sm leading-snug text-muted">{TEST_EDITOR.what}</span>
        </span>
        <button
          type="submit"
          className="min-h-10 shrink-0 rounded-full border border-line-strong bg-white px-3.5 text-sm font-bold text-ink hover:bg-wash"
        >
          Sign in<span className="sr-only"> as {TEST_EDITOR.name}</span>
        </button>
      </form>
    </section>
  );
}
