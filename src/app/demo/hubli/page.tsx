import { Desk } from "./Desk";

export default async function Applicant({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Desk error={(await searchParams).error} />;
}
