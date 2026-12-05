import { CLoader } from "@/components/ui/c-loader";

/** Shown while a signed-in page loads (9B.2 smooth loader). */
export default function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center py-24">
      <CLoader />
    </div>
  );
}
