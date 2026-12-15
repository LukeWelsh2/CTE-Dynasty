// Sign-in / sign-up / reset screens in the Press Box lockup: the CTE mark, the tagline as a caps kicker, then the
// wordmark in italic caps after the blue slash, over the form. On phones the form sits on the white page; from sm it
// is one bordered card. No band or other chrome.
import { CteMark } from "@/components/ui/league-mark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen min-h-dvh items-center justify-center bg-surface px-4 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <CteMark size={56} className="mb-4" />
          <p className="t-kicker">Dynasty · Salary Cap · Est. Forever</p>
          <p className="slash mt-1 flex items-center gap-3 t-display-sm text-ink">
            <span className="t-italic-pad">CTE Dynasty</span>
          </p>
        </div>
        <div className="sm:rounded-card sm:bg-panel sm:p-7 sm:shadow-card">{children}</div>
      </div>
    </div>
  );
}
