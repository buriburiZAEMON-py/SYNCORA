import { ProblemCard } from "@/components/app/problem-card";

/** 10.6 Shown inside the app frame when a group or event doesn't exist or isn't yours. */
export default function AppNotFound() {
  return (
    <ProblemCard
      title="Page not found"
      body="This page doesn't exist, or it belongs to a group you're not in."
    />
  );
}
