import { Desk } from "../Desk";

export default async function Assisted({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return <Desk assisted error={(await searchParams).error} />;
}
