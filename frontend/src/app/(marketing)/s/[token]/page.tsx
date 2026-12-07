import type { Metadata } from "next";
import { SharedFile } from "@/components/tools/shared-file";

export const metadata: Metadata = {
  title: "Shared file",
  robots: { index: false, follow: false },
};

/** Public page for a share link: file name, size, expiry, password, download. */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-12">
      <SharedFile token={token} />
    </div>
  );
}
