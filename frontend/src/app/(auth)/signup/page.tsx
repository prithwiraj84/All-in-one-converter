import { pageMetadata } from "@/lib/seo";
import { SignupForm } from "./signup-form";

export const generateMetadata = () =>
  pageMetadata({
    title: "Create a free account",
    description: "Create a free account to download converted files, keep your history and favourites, and get higher limits when you need them.",
    path: "/signup",
  });

export default function SignupPage() {
  return <SignupForm />;
}
