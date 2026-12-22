import { pageMetadata } from "@/lib/seo";
import { ForgotPasswordForm } from "./forgot-password-form";

export const generateMetadata = () =>
  pageMetadata({
    title: "Reset your password",
    description: "Get an email with a link to choose a new password for your account.",
    path: "/forgot-password",
    index: false,
  });

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
