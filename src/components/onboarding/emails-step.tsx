// Step 3 of 3 (Onboarding v2): both emails are opt-in and start unticked (decision 4). The last button saves the
// choices, finishes joining and opens Today, where the tour starts.
import { ArrowRight } from "lucide-react";
import { finishOnboarding } from "@/app/welcome/actions";
import { BackLink, footerRow, joinNames, Panel, primaryButton, screenMain, TextColumn } from "./steps";
import { SubmitButton } from "./submit-button";
import { MailPicture } from "./welcome-pictures";

const choice =
  "flex cursor-pointer items-center gap-4 rounded-[20px] border-2 border-line bg-white px-[22px] py-5 has-[:checked]:border-accent has-[:checked]:bg-[#F5F7FF] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent/40";

function Choice({ id, name, title, line }: { id: string; name: string; title: string; line: string }) {
  return (
    <label htmlFor={id} className={choice}>
      <input id={id} name={name} type="checkbox" className="h-[26px] w-[26px] shrink-0 accent-[#4F46E5]" />
      <span className="flex flex-col gap-0.5">
        <span className="text-[20px] font-extrabold tracking-[-0.01em]">{title}</span>
        <span className="text-[16px] text-muted">{line}</span>
      </span>
    </label>
  );
}

export function EmailsStep({ projects, from, next, backHref }: { projects: string[]; from?: string; next?: string; backHref: string }) {
  return (
    <form action={finishOnboarding} className="flex flex-1 flex-col">
      {from ? <input type="hidden" name="from" value={from} /> : null}
      {next ? <input type="hidden" name="next" value={next} /> : null}

      <main className={screenMain}>
        <TextColumn kicker="Step 3 of 3" title="Get it by email?" line="Pick none, one or both." step={3}>
          <fieldset className="flex max-w-[520px] min-w-0 flex-col gap-3">
            <legend className="sr-only">Emails</legend>
            <Choice id="ob-morning" name="morning" title="Morning edition" line="Every day at 07:00 UTC" />
            <Choice id="ob-weekly" name="weekly" title="Weekly digest" line="Only if you missed a week" />
          </fieldset>
          <p className="text-[16px] font-semibold text-ink">
            {projects.length ? `Security alerts for ${joinNames(projects)} come by email.` : "Follow a project to get its security alerts."}
          </p>
        </TextColumn>
        <Panel sample>
          <MailPicture />
        </Panel>
      </main>

      <div className={footerRow}>
        <BackLink href={backHref} />
        <SubmitButton className={primaryButton} busy="Opening today's edition…">
          Go to today&apos;s edition
          <ArrowRight aria-hidden className="h-[18px] w-[18px]" />
        </SubmitButton>
      </div>
    </form>
  );
}
