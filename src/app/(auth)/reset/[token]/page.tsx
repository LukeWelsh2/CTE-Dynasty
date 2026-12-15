import { ResetForm } from "../../forms";

export const metadata = { title: "Reset Password" };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <ResetForm token={token} />;
}
