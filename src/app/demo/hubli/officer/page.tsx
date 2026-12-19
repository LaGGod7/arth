import { Desk } from "../Desk";

export default async function Officer({ searchParams }: { searchParams: Promise<{ error?: string; reference?: string }> }) {
  const { error, reference } = await searchParams;
  return <Desk officer error={error} reference={reference} />;
}
