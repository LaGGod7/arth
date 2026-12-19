import { Desk } from "../Desk";

export default async function Officer({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Desk officer error={(await searchParams).error} />;
}
