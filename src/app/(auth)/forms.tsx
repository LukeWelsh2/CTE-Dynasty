"use client";
// The sign-in, sign-up, password and join forms (inside the auth layout's lockup). Each title names the screen's job in
// the display role ("Welcome Back" over the Sign In button); buttons and links are Title Case actions. Mono type only
// for the invite code people type.
import Link from "next/link";
import { useActionState } from "react";
import {
  forgotPasswordAction,
  joinLeagueAction,
  loginAction,
  resetPasswordAction,
  signupAction,
  type FormState,
} from "@/lib/auth/actions";
import { Alert } from "@/components/ui/core";
import { SubmitButton } from "@/components/ui/client";

/** the form's title: the display role (28/30 italic caps) */
const TITLE = "t-display-sm text-ink";
/** a link under the button: 44px tall to tap */
const LINK = "link inline-flex min-h-11 items-center";

function Msg({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (state.message) return <Alert tone="success">{state.message}</Alert>;
  return null;
}

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <h1 className={TITLE}>Welcome Back</h1>
      <Msg state={state} />
      <input type="hidden" name="next" value={next ?? "/"} />
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} required className="input" />
      </label>
      <label className="block">
        <span className="label">Password</span>
        <input name="password" type="password" autoComplete="current-password" required className="input" />
      </label>
      <SubmitButton className="w-full" size="lg" pendingText="Signing In…">
        Sign In
      </SubmitButton>
      <div className="flex flex-col items-center text-callout">
        <Link href="/forgot" className={LINK}>
          Forgot Password?
        </Link>
        <p className="flex min-h-11 flex-wrap items-center justify-center gap-x-1 text-center text-muted">
          Have an invite code?
          <Link href="/signup" className={LINK}>
            Create an Account
          </Link>
        </p>
      </div>
    </form>
  );
}

export function SignupForm({ code }: { code?: string }) {
  const [state, action] = useActionState(signupAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <h1 className={TITLE}>Claim Your Team</h1>
        <p className="mt-1 text-callout text-muted">Use the invite code from your commissioner to join CTE Dynasty.</p>
      </div>
      <Msg state={state} />
      <label className="block">
        <span className="label">Invite code</span>
        <input name="code" defaultValue={code} required autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="input font-mono uppercase" />
      </label>
      <label className="block">
        <span className="label">Your name</span>
        <input name="name" required autoComplete="name" autoCapitalize="words" className="input" />
      </label>
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input" />
      </label>
      <label className="block">
        <span className="label">Password</span>
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </label>
      <label className="block">
        <span className="label">Team name (optional)</span>
        <input name="teamName" maxLength={40} autoCapitalize="words" className="input" placeholder="You can change this later" />
      </label>
      <SubmitButton className="w-full" size="lg" pendingText="Joining…">
        Join League
      </SubmitButton>
      <p className="flex min-h-11 flex-wrap items-center justify-center gap-x-1 text-center text-callout text-muted">
        Already have an account?
        {/* with an invite code, signing in continues to "Join a League" with the code filled in */}
        <Link href={code ? `/login?next=${encodeURIComponent(`/join?code=${code}`)}` : "/login"} className={LINK}>
          {code ? "Sign In and Join" : "Sign In"}
        </Link>
      </p>
    </form>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState(forgotPasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <h1 className={TITLE}>Reset Your Password</h1>
      <Msg state={state} />
      <label className="block">
        <span className="label">Email</span>
        <input name="email" type="email" required autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input" />
      </label>
      <SubmitButton className="w-full" size="lg" pendingText="Sending…">
        Send Reset Link
      </SubmitButton>
      <p className="flex justify-center text-callout">
        <Link href="/login" className={LINK}>
          Back to Sign In
        </Link>
      </p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <h1 className={TITLE}>Choose a New Password</h1>
      <Msg state={state} />
      <input type="hidden" name="token" value={token} />
      <label className="block">
        <span className="label">New password</span>
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </label>
      <label className="block">
        <span className="label">Confirm password</span>
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className="input" />
      </label>
      <SubmitButton className="w-full" size="lg" pendingText="Updating…">
        Update Password
      </SubmitButton>
    </form>
  );
}

export function JoinForm({ code }: { code?: string }) {
  const [state, action] = useActionState(joinLeagueAction, undefined);
  return (
    <form action={action} className="space-y-4">
      <div>
        <h1 className={TITLE}>Join a League</h1>
        <p className="mt-1 text-callout text-muted">Enter the invite code from your commissioner to join with the account you&apos;re signed in to.</p>
      </div>
      <Msg state={state} />
      <label className="block">
        <span className="label">Invite code</span>
        <input name="code" defaultValue={code} required autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="input font-mono uppercase" />
      </label>
      <SubmitButton className="w-full" size="lg" pendingText="Joining…">
        Join League
      </SubmitButton>
    </form>
  );
}
