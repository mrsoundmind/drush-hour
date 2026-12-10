"use client";
import { startTransition, type FormEvent } from "react";

// React 19 clears a form after every action submit, even when the server returns an error, which would
// throw away what an editor typed. With JavaScript on, submit through the action without that reset.
// The form's action prop stays as the no-JavaScript fallback.
export function submitWithoutReset(dispatch: (formData: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(formData));
  };
}
