import { pageMetadata } from "@/lib/seo";
import { LoginForm } from "./login-form";

export const generateMetadata = () =>
  pageMetadata({
    title: "Sign in",
    description: "Sign in to download your converted files, see your recent conversions and use your favourite tools on any device.",
    path: "/login",
  });

export default function LoginPage() {
  return <LoginForm />;
}
